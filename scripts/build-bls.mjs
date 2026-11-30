#!/usr/bin/env node
/**
 * Wandelt die offizielle BLS-4.0-Excel-Datei des Max Rubner-Instituts in den kompakten
 * App-Datensatz src/data/bls.json um. Keine Fremdpakete: .xlsx ist ein ZIP mit XML.
 *
 * Quelle:  https://www.blsdb.de/download  (BLS_4_0_2025_DE.zip → BLS_4_0_Daten_2025_DE.xlsx)
 * Lizenz:  CC BY 4.0 – Herausgeber: Max Rubner-Institut. Änderung: Auszug von 7 Nährwerten, gerundet.
 *
 * Aufruf:  node scripts/build-bls.mjs <Pfad/zu/BLS_4_0_Daten_2025_DE.xlsx>
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const input = process.argv[2];
if (!input) { console.error('Aufruf: node scripts/build-bls.mjs <BLS_4_0_Daten_2025_DE.xlsx>'); process.exit(1); }
const output = resolve(dirname(fileURLToPath(import.meta.url)), '../src/data/bls.json');

/** Minimaler ZIP-Leser über das zentrale Verzeichnis (nur „stored“ und „deflate“). */
function readZip(buffer) {
  let eocd = buffer.length - 22;
  while (eocd >= 0 && buffer.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('Keine gültige .xlsx/.zip-Datei.');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Beschädigtes ZIP-Verzeichnis.');
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    files.set(name, () => {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const raw = buffer.subarray(start, start + size);
      if (method === 0) return raw.toString('utf8');
      if (method === 8) return inflateRawSync(raw).toString('utf8');
      throw new Error(`Nicht unterstützte Kompression ${method} in ${name}`);
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const columnIndex = ref => [...ref.replace(/\d+$/, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

const zip = readZip(readFileSync(input));
const read = name => { const f = zip.get(name); if (!f) throw new Error(`${name} fehlt in der Datei.`); return f(); };

const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
  .map(m => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));

const sheet = read('xl/worksheets/sheet1.xml');
const rows = [];
for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
  const cells = [];
  for (const c of row[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const [, ref, attrs, body = ''] = c;
    const type = /t="(\w+)"/.exec(attrs)?.[1];
    let value = null;
    if (type === 's') value = shared[Number(/<v>([^<]*)<\/v>/.exec(body)?.[1])];
    else if (type === 'inlineStr') value = decode(/<t[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1] ?? '');
    else { const v = /<v>([^<]*)<\/v>/.exec(body)?.[1]; value = v === undefined ? null : decode(v); }
    cells[columnIndex(ref)] = value;
  }
  rows.push(cells);
}

const header = rows.shift().map(h => (h ?? '').trim());
const find = (code) => {
  const index = header.findIndex(h => h.startsWith(`${code} `) && h.includes('/100g]'));
  if (index < 0) throw new Error(`Spalte ${code} nicht gefunden – hat sich das BLS-Format geändert?`);
  return index;
};
const col = {
  code: header.indexOf('BLS Code'), name: header.indexOf('Lebensmittelbezeichnung'),
  kcal: find('ENERCC'), protein: find('PROT625'), carbs: find('CHO'), fat: find('FAT'),
  fiber: find('FIBT'), sugar: find('SUGAR'), salt: find('NACL'),
};
if (col.code < 0 || col.name < 0) throw new Error('Spalten „BLS Code“/„Lebensmittelbezeichnung“ fehlen.');

const num = (value, digits = 1) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

const foods = [];
let skipped = 0;
for (const r of rows) {
  const code = (r[col.code] ?? '').trim();
  const name = (r[col.name] ?? '').trim();
  const kcal = num(r[col.kcal], 0), protein = num(r[col.protein]), carbs = num(r[col.carbs]), fat = num(r[col.fat]);
  // Pflichtwerte für die App: Name, kcal und die drei Makros. Unvollständige Datensätze werden ausgelassen.
  if (!code || !name || kcal === null || protein === null || carbs === null || fat === null || kcal > 950) { skipped++; continue; }
  foods.push([code, name, kcal, protein, carbs, fat, num(r[col.fiber]), num(r[col.sugar]), num(r[col.salt], 2)]);
}
foods.sort((a, b) => a[1].localeCompare(b[1], 'de'));

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify({
  source: 'Bundeslebensmittelschlüssel (BLS) 4.0',
  publisher: 'Max Rubner-Institut',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
  doi: '10.25826/Data20251217-134202-0',
  changes: 'Auszug: Energie, Protein, Kohlenhydrate (verfügbar), Fett, Ballaststoffe, Zucker und Salz je 100 g, gerundet.',
  columns: ['code', 'name', 'kcal', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sugarG', 'saltG'],
  foods,
}));
console.log(`BLS: ${foods.length} Lebensmittel geschrieben, ${skipped} unvollständige übersprungen → ${output}`);
