import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDigit, hasValidCheckDigit, normalizeBarcode, expandUpce } from '../src/domain/barcodes.ts';
test('EAN-13 gültig und Prüfziffer defekt', () => {
 assert.equal(normalizeBarcode('4006381333931'), '4006381333931');
 assert.equal(normalizeBarcode('4006381333932'), null);
});
test('EAN-8 und UPC-A', () => {
 assert.equal(normalizeBarcode('96385074'), '96385074');
 assert.equal(normalizeBarcode('036000291452'), '036000291452');
});
test('Nicht unterstützte Länge, Buchstaben und Leerzeichen im Code', () => {
 assert.equal(normalizeBarcode('123'), null);
 assert.equal(normalizeBarcode('abc12345678'), null);
 assert.equal(normalizeBarcode('   4006381333931  '), '4006381333931');
});
test('UPC-E auf UPC-A expandieren', () => {
 assert.equal(expandUpce('042526'), '004252000061');
 assert.equal(normalizeBarcode('042526', 'upc_e'), '004252000061');
 assert.equal(expandUpce('00425262'), null);
});
test('Prüfziffern berechnen', () => {
 assert.equal(checkDigit('400638133393'), 1);
 assert.equal(hasValidCheckDigit('4006381333931'), true);
});
