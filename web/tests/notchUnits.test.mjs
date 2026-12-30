import test from 'node:test';
import assert from 'node:assert/strict';

import {
  UNIT_CATEGORIES,
  convertUnitValue,
  formatConvertedNumber,
} from '../src/services/notchUnits.ts';

test('convertUnitValue handles all 9 unit categories accurately', () => {
  assert.equal(UNIT_CATEGORIES.length, 9);

  assert.ok(Math.abs(convertUnitValue('length', 1, 'km', 'm') - 1000) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('length', 1, 'mi', 'km') - 1.609344) < 1e-6);
  assert.ok(Math.abs(convertUnitValue('weight', 1, 'kg', 'lb') - 2.20462262) < 1e-5);
  assert.ok(Math.abs(convertUnitValue('temperature', 0, 'c', 'f') - 32) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('temperature', 100, 'c', 'k') - 373.15) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('temperature', 212, 'f', 'c') - 100) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('volume', 1, 'gal', 'l') - 3.78541) < 1e-4);
  assert.ok(Math.abs(convertUnitValue('speed', 36, 'kmh', 'ms') - 10) < 1e-6);
  assert.ok(Math.abs(convertUnitValue('area', 1, 'ha', 'm2') - 10000) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('data', 1, 'kib', 'b') - 1024) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('time', 2, 'h', 'min') - 120) < 1e-9);
  assert.ok(Math.abs(convertUnitValue('angle', 180, 'deg', 'rad') - Math.PI) < 1e-9);

  assert.equal(convertUnitValue('length', NaN, 'm', 'km'), null);
  assert.equal(formatConvertedNumber(0), '0');
  assert.equal(formatConvertedNumber(12.3456789), '12.345679');
});
