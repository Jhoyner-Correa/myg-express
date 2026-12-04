const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeScannedPayload,
  classifyScanMethod,
  normalizeConteoRoomCode,
  generateConteoRoomCode,
  normalizeConteoMode,
  buildConteoSummary,
} = require('../dist/modules/logistica/domain/conteoDomain');

test('normalizeScannedPayload extrae códigos de texto, JSON y URLs', () => {
  assert.equal(normalizeScannedPayload('  JPE000041146033 \n'), 'JPE000041146033');
  assert.equal(normalizeScannedPayload('{"guia":"WYB-998877","otro":1}'), 'WYB-998877');
  assert.equal(normalizeScannedPayload('https://track.example.com/pkg?code=ABC12345'), 'ABC12345');
  assert.equal(normalizeScannedPayload('https://track.example.com/seguimiento/PK-7788'), 'PK-7788');
  assert.equal(normalizeScannedPayload('   '), '');
});

test('classifyScanMethod distingue Barras, QR Respaldo y Manual', () => {
  assert.deepEqual(classifyScanMethod('CODE_128'), { metodo: 'BARRAS', formato: 'CODE_128' });
  assert.deepEqual(classifyScanMethod('QR_CODE'), { metodo: 'QR_RESPALDO', formato: 'QR_CODE' });
  assert.deepEqual(classifyScanMethod('DATA_MATRIX'), { metodo: 'QR_RESPALDO', formato: 'DATA_MATRIX' });
  assert.deepEqual(classifyScanMethod('MANUAL'), { metodo: 'MANUAL', formato: 'MANUAL' });
  assert.deepEqual(classifyScanMethod('TEXT', 'MANUAL'), { metodo: 'MANUAL', formato: 'MANUAL' });
});

test('generateConteoRoomCode y normalizeConteoRoomCode producen códigos CNT válidos', () => {
  const generated = generateConteoRoomCode();
  assert.match(generated, /^CNT-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  assert.equal(normalizeConteoRoomCode(' cnt-ab34 '), 'CNT-AB34');
  assert.equal(normalizeConteoMode('unico'), 'unico');
  assert.equal(normalizeConteoMode('cualquiera'), 'acumular');
});

test('buildConteoSummary calcula totales y porcentaje de respaldo QR', () => {
  const summary = buildConteoSummary([
    { metodo: 'BARRAS', cantidad: 7 },
    { metodo: 'QR_RESPALDO', cantidad: 2 },
    { metodo: 'MANUAL', cantidad: 1 },
  ]);

  assert.deepEqual(summary, {
    total_unidades: 10,
    codigos_unicos: 3,
    total_barras: 7,
    total_qr: 2,
    total_manual: 1,
    porcentaje_qr: 20,
  });
});
