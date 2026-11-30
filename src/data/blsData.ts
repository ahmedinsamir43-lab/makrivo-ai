import type { BlsDataset } from '../domain/bls';

/**
 * Offline-Datensatz aus dem Bundeslebensmittelschlüssel 4.0 (Max Rubner-Institut, CC BY 4.0).
 * Erzeugt mit `node scripts/build-bls.mjs <BLS_4_0_Daten_2025_DE.xlsx>`. Nicht von Hand bearbeiten.
 * Wird erst beim ersten Zugriff geladen, damit der App-Start nicht langsamer wird.
 */
let cached: BlsDataset | null = null;
export function blsDataset(): BlsDataset {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  if (!cached) cached = require('./bls.json') as BlsDataset;
  return cached;
}
