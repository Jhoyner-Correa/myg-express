const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeVisibleModules } = require('../dist/core/auth/userUiPreferences');

test('normaliza la navegación sin convertirla en una lista de permisos', () => {
  assert.deepEqual(
    normalizeVisibleModules(['admin.panel.ver', 'rrhh.ver', 'rrhh.ver', 'rutas.gestionar', '']),
    ['admin.panel.ver', 'rrhh.ver'],
  );
});

test('una preferencia vacía no concede módulos desconocidos', () => {
  assert.deepEqual(normalizeVisibleModules(null), []);
  assert.deepEqual(normalizeVisibleModules(['permiso.inexistente']), []);
});

test('reconoce Despachos Urbano como modulo visible independiente', () => {
  assert.deepEqual(
    normalizeVisibleModules(['urbano.despachos.ver']),
    ['urbano.despachos.ver'],
  );
});

test('reconoce Impresion como modulo visible independiente', () => {
  assert.deepEqual(normalizeVisibleModules(['impresion.ver']), ['impresion.ver']);
});

test('reconoce J&T Express como modulo visible independiente', () => {
  assert.deepEqual(normalizeVisibleModules(['jnt.ver']), ['jnt.ver']);
});

test('reconoce Conteo Móvil como modulo visible independiente', () => {
  assert.deepEqual(normalizeVisibleModules(['conteo.ver']), ['conteo.ver']);
});

