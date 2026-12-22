// node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { normCode, parseRows } from '../lib/roster.js';
test('SF = วันหยุดพิเศษ ไม่ปนกับ S ลาป่วย', () => {
  assert.deepEqual(['SF', 'sf', ' S F ', 'วันหยุดพิเศษ', 'หยุดพิเศษ', 'S', 'F'].map(normCode), ['SF', 'SF', 'SF', 'SF', 'SF', 'S', 'F']);
  const head = ['รหัส', 'ชื่อ-สกุล', 'ชื่อเล่น', 'ตำแหน่ง', ...Array.from({ length: 31 }, (_, i) => String(i + 1))];
  const { list } = parseRows([head, ['20334085', 'ก หนึ่ง', 'นัท', 'Picker', '5', 'SF', 'S']], '2026-12');
  assert.deepEqual(list[0].d.slice(0, 3), ['5', 'SF', 'S']);
});
