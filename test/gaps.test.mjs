import test from 'node:test';
import assert from 'node:assert/strict';
import { rosterGaps } from '../lib/roster.js';
const P = (id, f) => ({ id, name: 'ชื่อ' + id, nick: 'น' + id, d: Array.from({ length: 31 }, (_, i) => f(i + 1)) });
const full = d => d % 7 ? '8' : 'F', from = (a, b = 31) => d => d >= a && d <= b ? full(d) : '';
const G = (list, prev, m = '2027-01', up = '2026-12-25') => { const r = rosterGaps(list, prev, m, m === '2027-01' ? '2026-12' : '2027-01', up); return [r.miss.map(x => [x.who, x.days.length]), r.fresh]; };

test('ครบทุกวัน = ไม่มีอะไรขาด และไม่นับวันที่เกินเดือน', () => {
  assert.deepEqual(G([P('1', full)], [P('1', full)]), [[], []]);
  assert.deepEqual(G([P('1', from(1, 28))], [P('1', full)], '2027-02', '2027-01-25'), [[], []]);
});
test('อัปโหลดเดือนหน้าล่วงหน้า: คนเดิมว่าง = ขาด คนใหม่ว่าง = ครบ', () => {
  assert.deepEqual(G([P('1', from(1, 29)), P('2', from(15))], [P('1', full)]), [[['น1', 2]], ['น2']]);
  // เดือนก่อนมีชื่อแล้วแต่เริ่มงานหลังวันอัปโหลด = ยังเป็นคนใหม่
  assert.deepEqual(G([P('2', from(5))], [P('2', from(28))]), [[], ['น2']]);
});
test('รหัสเปลี่ยนแต่ชื่อเดิม = คนเดิม', () => {
  assert.deepEqual(G([{ ...P('9', from(3)), name: 'ชื่อ1' }], [P('1', full)]), [[['น9', 2]], []]);
});
test('ไม่มีตารางเดือนก่อน: ช่องว่างก่อนวันแรกไม่นับ ช่องว่างหลังนั้นและแถวว่างทั้งแถวนับ', () => {
  assert.deepEqual(G([P('1', from(10)), P('2', from(1, 20)), P('3', () => '')], null), [[['น2', 11], ['น3', 31]], ['น1']]);
});
test('อัปโหลดกลางเดือน: ไม่มีวันทำงานก่อนวันอัปโหลด = ครบ', () => {
  assert.deepEqual(G([P('1', from(20, 25)), P('2', from(10)), P('3', from(1, 25))], [P('9', full)], '2027-01', '2027-01-15'), [[['น3', 6]], ['น1', 'น2']]);
});
