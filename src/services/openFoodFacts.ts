import { normalizeBarcode } from '../domain/barcodes.ts';
import type { Food, NutritionValues } from '../domain/types';

/** API v2 product endpoint, intentionally retained to meet the project contract. */
const ENDPOINT = 'https://world.openfoodfacts.org';
const VERSION = '0.5.0';
const CONTACT = process.env.EXPO_PUBLIC_OFF_CONTACT?.trim() || 'com.makrivo.aitracker';
export const OFF_ATTRIBUTION = 'Produktdaten: Open Food Facts (ODbL)';

export type LookupResult =
  | { kind: 'found'; barcode: string; food: Food }
  | { kind: 'not_found'; barcode: string }
  | { kind: 'incomplete'; barcode: string; message: string }
  | { kind: 'retryable'; barcode: string; message: string }
  | { kind: 'error'; barcode: string; message: string };

export interface SearchHit { barcode: string; name: string; brand: string | null; }
export type SearchResult = { kind: 'ok'; foods: SearchHit[] } | { kind: 'error'; message: string };
export type Fetcher = typeof fetch;

export function offHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'User-Agent': `MakrivoAI/${VERSION} (${CONTACT})`,
  };
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
function num(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}
function nutrient(n: Record<string, unknown>, keys: readonly string[], max: number): number | null {
  for (const key of keys) {
    const value = num(n[key], max);
    if (value !== null) return value;
  }
  return null;
}

/** Reject incomplete or implausible nutrition, don't silently turn missing values into 0. */
export function parseOffProduct(raw: unknown, requestedBarcode: string): Food | null {
  const data = object(raw);
  const product = object(data?.product);
  if (!data || data.status !== 1 || !product) return null;
  const n = object(product.nutriments);
  if (!n) return null;
  const name = text(product.product_name_de) || text(product.product_name) || text(product.generic_name);
  if (!name) return null;
  const energy = nutrient(n, ['energy-kcal_100g'], 1000);
  const kj = nutrient(n, ['energy-kj_100g', 'energy_100g'], 4184);
  const kcal = energy ?? (kj === null ? null : Math.round(kj / 4.184 * 10) / 10);
  const carbs = nutrient(n, ['carbohydrates_100g'], 100);
  const protein = nutrient(n, ['proteins_100g'], 100);
  const fat = nutrient(n, ['fat_100g'], 100);
  if ([kcal, carbs, protein, fat].some(v => v === null)) return null;
  const values: NutritionValues = { kcal: kcal!, carbsG: carbs!, proteinG: protein!, fatG: fat! };
  const tags = Array.isArray(product.allergens_tags)
    ? product.allergens_tags.filter((x): x is string => typeof x === 'string').join(',') : null;
  return {
    id: `off_${requestedBarcode}`, barcode: requestedBarcode,
    name: name.slice(0, 120), brand: text(product.brands)?.slice(0, 100) ?? null,
    nutritionPer100g: values,
    ingredientsText: text(product.ingredients_text_de) || text(product.ingredients_text),
    allergensTags: tags, source: 'off',
  };
}

async function getJson(url: string, fetcher: Fetcher, timeoutMs = 9000): Promise<{ status: number; json: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, { headers: offHeaders(), signal: controller.signal });
    return { status: response.status, json: response.ok ? await response.json() : null };
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupBarcode(code: string, fetcher: Fetcher = fetch): Promise<LookupResult> {
  const barcode = normalizeBarcode(code);
  if (!barcode) return { kind: 'error', barcode: code, message: 'Bitte einen gültigen EAN-/UPC-Barcode eingeben.' };
  try {
    const url = `${ENDPOINT}/api/v2/product/${barcode}.json?fields=code,status,product_name,product_name_de,generic_name,brands,ingredients_text,ingredients_text_de,allergens_tags,nutriments`;
    const response = await getJson(url, fetcher);
    if (response.status === 404 || object(response.json)?.status === 0) return { kind: 'not_found', barcode };
    if (response.status === 429 || response.status >= 500) return { kind: 'retryable', barcode, message: 'Open Food Facts ist vorübergehend nicht erreichbar. Der Barcode kann offline vorgemerkt werden.' };
    if (response.status < 200 || response.status >= 300) return { kind: 'error', barcode, message: `Produktanfrage fehlgeschlagen (HTTP ${response.status}).` };
    const food = parseOffProduct(response.json, barcode);
    if (!food) return { kind: 'incomplete', barcode, message: 'Das Produkt hat keine vollständigen, plausiblen Nährwerte pro 100 g.' };
    return { kind: 'found', barcode, food };
  } catch {
    return { kind: 'retryable', barcode, message: 'Keine Verbindung oder Zeitüberschreitung. Du kannst den Barcode speichern und später erneut abrufen.' };
  }
}

/** Deliberately submit-only, NOT search-as-you-type (OFF limit: 10 searches/min/IP). */
export async function searchOffProducts(query: string, fetcher: Fetcher = fetch): Promise<SearchResult> {
  const value = query.trim();
  if (value.length < 3 || value.length > 80) return { kind: 'error', message: 'Bitte 3 bis 80 Zeichen als Suchbegriff eingeben.' };
  const querystring = `search_terms=${encodeURIComponent(value)}&search_simple=1&action=process&json=1&page_size=15&fields=code,product_name,product_name_de,brands`;
  try {
    const response = await getJson(`${ENDPOINT}/cgi/search.pl?${querystring}`, fetcher, 12000);
    if (response.status === 429) return { kind: 'error', message: 'Zu viele Suchanfragen. Bitte etwas später erneut versuchen.' };
    if (response.status < 200 || response.status >= 300) return { kind: 'error', message: 'Open Food Facts ist momentan nicht erreichbar.' };
    const products = object(response.json)?.products;
    const foods: SearchHit[] = [];
    const seen = new Set<string>();
    for (const item of Array.isArray(products) ? products : []) {
      const p = object(item);
      const barcode = normalizeBarcode(text(p?.code) || '');
      const name = text(p?.product_name_de) || text(p?.product_name);
      if (!barcode || !name || seen.has(barcode)) continue;
      seen.add(barcode);
      foods.push({ barcode, name: name.slice(0, 120), brand: text(p?.brands)?.slice(0, 100) ?? null });
    }
    return { kind: 'ok', foods };
  } catch {
    return { kind: 'error', message: 'Keine Internetverbindung. Deine lokal gespeicherten Lebensmittel sind weiterhin verfügbar.' };
  }
}
