import { parseVisionResult, type VisionResult } from '../domain/vision.ts';

/** URL is public configuration. Access token is entered at runtime, NEVER embedded in the APK. */
export async function analyzeFoodPhoto(base64: string, accessToken: string, fetcher: typeof fetch = fetch): Promise<VisionResult> {
  const endpoint = process.env.EXPO_PUBLIC_VISION_PROXY_URL?.trim();
  if (!endpoint || !/^https:\/\//.test(endpoint)) throw new Error('Bitte zuerst die HTTPS-Adresse des KI-Proxys konfigurieren.');
  if (!accessToken.trim()) throw new Error('Bitte den privaten Proxy-Zugangscode eingeben.');
  if (!/^[A-Za-z0-9+/=]+$/.test(base64) || base64.length > 4_500_000) {
    throw new Error('Das Foto ist zu groß oder konnte nicht verarbeitet werden.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    const response = await fetcher(`${endpoint.replace(/\/$/, '')}/analyze`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken.trim()}` },
      body: JSON.stringify({ imageBase64: base64, mediaType: 'image/jpeg' }), signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) throw new Error('Proxy-Zugangscode nicht akzeptiert.');
    if (response.status === 429) throw new Error('Zu viele Fotoanfragen. Bitte später erneut versuchen.');
    if (!response.ok) throw new Error('Die Fotoanalyse ist gerade nicht erreichbar.');
    return parseVisionResult(await response.json());
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Die Fotoanalyse hat zu lange gedauert. Bitte erneut versuchen.');
    if (e instanceof TypeError) throw new Error('Keine Internetverbindung zum KI-Dienst.');
    throw e;
  } finally { clearTimeout(timeout); }
}
