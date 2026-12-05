/** Cloudflare Worker, no SDK dependency; the Anthropic key is a Cloudflare secret. */
import { parseVisionResult } from '../../src/domain/vision.ts';

export interface Env {
  ANTHROPIC_API_KEY: string;
  CLIENT_ACCESS_TOKEN: string;
  ANTHROPIC_MODEL?: string;
}

export const DEFAULT_MODEL = 'claude-opus-5-5';

export const VISION_JSON_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'], properties: {
    items: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['name', 'geschaetzteMenge_g', 'kcal', 'kohlenhydrate_g', 'eiweiss_g', 'fett_g', 'konfidenz'],
      properties: {
        name: { type: 'string' }, geschaetzteMenge_g: { type: 'number' }, kcal: { type: 'number' },
        kohlenhydrate_g: { type: 'number' }, eiweiss_g: { type: 'number' },
        fett_g: { type: 'number' }, konfidenz: { type: 'number' },
      },
    } },
  },
} as const;
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
/** Small constant-timeish compare for equal-length tokens. Don't use a blank or shared client token. */
function equalTokens(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let delta = 0;
  for (let i = 0; i < a.length; i++) delta |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return delta === 0;
}

export async function handleRequest(request: Request, env: Env, apiFetch: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== '/analyze') return json({ error: 'Not found' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.ANTHROPIC_API_KEY || !env.CLIENT_ACCESS_TOKEN) return json({ error: 'Server not configured' }, 503);
  if (!equalTokens(request.headers.get('Authorization')?.replace(/^Bearer /i, '') ?? '', env.CLIENT_ACCESS_TOKEN)) {
    return json({ error: 'Unauthorized' }, 401);
  }
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json({ error: 'Expected JSON' }, 415);
  const sizeHeader = Number(request.headers.get('content-length'));
  if (sizeHeader > 4_800_000) return json({ error: 'Image too large' }, 413);
  let input: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 4_800_000) return json({ error: 'Image too large' }, 413);
    input = JSON.parse(raw);
  } catch { return json({ error: 'Invalid JSON' }, 400); }
  const obj = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : null;
  const encoded = obj?.imageBase64;
  if (obj?.mediaType !== 'image/jpeg' || typeof encoded !== 'string' || encoded.length > 4_500_000 ||
      encoded.length < 100 || !encoded.startsWith('/9j/') || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    return json({ error: 'Invalid JPEG image' }, 400);
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 27000);
    let result: Response;
    try {
      result = await apiFetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01',
          'anthropic-beta': 'server-side-fallback-2026-07-01' },
        body: JSON.stringify({
          model: env.ANTHROPIC_MODEL || DEFAULT_MODEL,
          // Das Nachdenken zählt bei Opus 5.5 zu max_tokens, daher großzügig; niedriger Aufwand hält Antwortzeit und Kosten klein.
          max_tokens: 16000,
          // Lehnt das Modell ab, übernimmt serverseitig automatisch ein Ersatzmodell.
          fallbacks: 'default',
          system: 'Analysiere sichtbare Lebensmittel und geschätzte verzehrfertige Portionsmengen. Antworte auf Deutsch. Schätze Nährwerte für die geschätzte Portion (NICHT pro 100 g). Wende keine medizinischen Diagnosen an. Unsicherheit ist normal: nutze niedrige konfidenz wenn Menge, Öl, Zutaten oder Speise unklar sind. Keine erfundenen identifizierten Lebensmittel: falls nichts erkennbar, items leeres Array. Maximum 12 items.',
          messages: [{ role: 'user', content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: encoded } },
            { type: 'text', text: 'Liste die sichtbaren Lebensmittel getrennt auf. Antworte nur im verlangten JSON-Format. kcal/Kohlenhydrate/Eiweiß/Fett beziehen sich jeweils auf geschaetzteMenge_g.' },
          ] }],
          output_config: { effort: 'low', format: { type: 'json_schema', schema: VISION_JSON_SCHEMA } },
        }),
      });
    } finally { clearTimeout(timeout); }
    if (!result.ok) return json({ error: result.status === 429 ? 'Provider rate limited' : 'Upstream unavailable' }, result.status === 429 ? 429 : 502);
    const answer = await result.json() as { content?: Array<{ type?: string; text?: string }>; stop_reason?: string };
    if (answer.stop_reason !== 'end_turn') return json({ error: 'Incomplete analysis' }, 502);
    // Nach einem Modellwechsel zählt der letzte Textblock (die Antwort des Ersatzmodells).
    const text = answer.content?.filter(x => x.type === 'text').pop()?.text;
    if (!text) return json({ error: 'Empty AI answer' }, 502);
    return json(parseVisionResult(JSON.parse(text)), 200);
  } catch { return json({ error: 'AI analysis failed' }, 502); }
}

export default { fetch: (request: Request, env: Env) => handleRequest(request, env) };
