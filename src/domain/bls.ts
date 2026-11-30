import type { Food } from './types';

/** Zeile aus src/data/bls.json: [code, name, kcal, proteinG, carbsG, fatG, fiberG, sugarG, saltG] je 100 g. */
export type BlsRow = readonly [string, string, number, number, number, number, number | null, number | null, number | null];

export interface BlsDataset {
  source: string; publisher: string; license: string; licenseUrl: string; doi: string; changes: string;
  foods: readonly BlsRow[];
}

export interface BlsFood {
  code: string; name: string;
  kcal: number; proteinG: number; carbsG: number; fatG: number;
  fiberG: number | null; sugarG: number | null; saltG: number | null;
}

export const BLS_ATTRIBUTION = 'Nährwerte: Max Rubner-Institut, Bundeslebensmittelschlüssel (BLS) 4.0, CC BY 4.0 (Auszug, gerundet)';

export function blsFromRow(row: BlsRow): BlsFood {
  const [code, name, kcal, proteinG, carbsG, fatG, fiberG, sugarG, saltG] = row;
  return { code, name, kcal, proteinG, carbsG, fatG, fiberG, sugarG, saltG };
}

/** Kleinschreibung, Umlaute/ß vereinheitlicht, Satzzeichen zu Leerzeichen: „Hähnchen“ findet auch „haehnchen“. */
export function normalizeSearch(text: string): string {
  return text.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Alltagswörter → Begriff, unter dem der BLS das Grundlebensmittel führt.
 * Nur für einzelne Suchwörter; die Originalanfrage wird zusätzlich immer gesucht.
 */
const EVERYDAY_TERMS: Record<string, string> = {
  ei: 'huehnerei', eier: 'huehnerei', nudeln: 'teigwaren', pasta: 'teigwaren',
  brot: 'mischbrot', broetchen: 'weizenbroetchen', semmel: 'weizenbroetchen', quark: 'speisequark', magerquark: 'speisequark magerstufe',
};

/** tails[i] = Wörter ab Position i ohne Leerzeichen; tailSet für Wortgrenzen-Prüfungen in O(1). */
interface IndexedRow { row: BlsRow; text: string; words: string[]; tails: string[]; tailSet: Set<string> }
const indexCache = new WeakMap<readonly BlsRow[], IndexedRow[]>();

function indexed(rows: readonly BlsRow[]): IndexedRow[] {
  let index = indexCache.get(rows);
  if (!index) {
    index = rows.map(row => {
      const text = normalizeSearch(row[1]);
      const words = text.split(' ');
      const tails = words.map((_, i) => words.slice(i).join(''));
      return { row, text, words, tails, tailSet: new Set([...tails, '']) };
    });
    indexCache.set(rows, index);
  }
  return index;
}

/** Rang eines Eintrags für die Suchwörter (kleiner = besser) oder null, wenn ein Wort fehlt. */
function rank(item: IndexedRow, terms: readonly string[]): number | null {
  let score = 0;
  for (const [i, term] of terms.entries()) {
    // Wortgrenzen ignorierend vergleichen: „haferflocken“ passt auch auf „Hafer Flocken“.
    const { tails, tailSet } = item;
    if (!item.text.includes(term) && !tails[0].includes(term)) return null;
    if (i === 0 && tails[0].startsWith(term)) score -= 1000;
    const aligned = tails.filter(t => t.startsWith(term));
    if (aligned.length) score -= 100;
    // Ganze Wörter (auch über Leerzeichen hinweg, „hafer flocken“) zählen mehr als Wortanfänge.
    if (aligned.some(t => tailSet.has(t.slice(term.length)))) score -= 50;
  }
  if (/\broh\b/.test(item.text)) score -= 30;
  return score + item.text.length + item.words.length * 4;
}

/**
 * Offline-Suche im BLS. Alle Suchwörter müssen vorkommen (Wortanfang oder Teilwort).
 * Rangfolge: Name beginnt mit dem ersten Suchwort → Treffer am Wortanfang → kurze, schlichte Namen zuerst
 * (damit „Apfel roh“ vor „Apfelstrudel mit Vanillesoße“ steht).
 */
export function searchBls(rows: readonly BlsRow[], query: string, limit = 20): BlsFood[] {
  const terms = normalizeSearch(query).split(' ').filter(Boolean);
  if (!terms.length || terms.join('').length < 2) return [];
  const variants = [terms];
  if (terms.length === 1 && EVERYDAY_TERMS[terms[0]]) variants.unshift(EVERYDAY_TERMS[terms[0]].split(' '));
  const best = new Map<BlsRow, number>();
  for (const item of indexed(rows)) {
    for (const [v, variant] of variants.entries()) {
      const score = rank(item, variant);
      // Treffer über das Alltagswort leicht bevorzugen, damit „Ei“ zuerst „Hühnerei roh“ zeigt.
      if (score !== null) best.set(item.row, Math.min(best.get(item.row) ?? Infinity, score - (variants.length > 1 && v === 0 ? 200 : 0)));
    }
  }
  return [...best.entries()]
    .sort((a, b) => a[1] - b[1] || a[0][1].localeCompare(b[0][1], 'de'))
    .slice(0, limit).map(([row]) => blsFromRow(row));
}

/** Übernahme in die lokale Lebensmittel-Tabelle. Stabile ID, damit erneutes Auswählen keinen Doppeleintrag erzeugt. */
export function blsToFood(food: BlsFood): Food {
  return {
    id: `bls_${food.code}`, barcode: null, name: food.name, brand: 'BLS 4.0',
    nutritionPer100g: { kcal: food.kcal, carbsG: food.carbsG, proteinG: food.proteinG, fatG: food.fatG },
    ingredientsText: null, allergensTags: null, source: 'bls',
  };
}
