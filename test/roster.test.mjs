// รัน: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRows, repairStaff, normStaff, aliasRows, rosterErrors, linkIds, resolveStaff } from '../lib/roster.js';

const EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], r = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const days = p => r(31, i => i % 7 === p ? 'F' : String(4 + (i % 3)));
const P = [['20334085', 'นายสมมติ หนึ่ง', 'Fulfillment Manager', 'เอ', '091-000-0001'], ['20336131', 'นางสาวสมมติ สอง', 'Staff 1 - Picker', 'บี', '819000002'], ['20336112', 'นางสาวสมมติ สาม', 'Temporary-Picker', 'ซี', '063-000-0003']];
const HEAD = ['No.', 'รหัสพนักงาน', 'ชื่อ-นามสกุล (ไทย)', 'ชื่อตำแหน่ง', 'ชื่อเล่น', 'เบอร์โทร'];
const ok = list => P.forEach((p, i) => { assert.deepEqual([list[i].id, list[i].name, list[i].pos, list[i].nick], p.slice(0, 4)); assert.deepEqual(list[i].d, days(i)); });
const body = P.map((p, i) => [String(i + 1), ...p, ...days(i)]);

test('ไฟล์แบบสาขา: หัวต่างจาก Template มีเลขวันที่', () => {
  ok(parseRows([['ตาราง'], [...HEAD, ...r(31, i => String(i + 1))], [...r(6, () => ''), ...r(31, i => EN[(i + 2) % 7])], ...body], '2026-12').list);
});
test('หัวขึ้นบรรทัดใหม่ในช่อง / คอลัมน์ว่างนำหน้า / มีแต่ชื่อวัน', () => {
  const h = HEAD.map(x => x.replace('-', '-\n'));
  ok(parseRows([['', ...h, ...r(31, i => EN[(i + 2) % 7])], ...body.map(b => ['', ...b])], '2026-12').list);
});
test('มีวันของเดือนก่อนนำหน้า', () => {
  const q = parseRows([[...HEAD, ...r(32, i => EN[(i + 1) % 7])], ...body.map(b => [...b.slice(0, 6), 'V', ...b.slice(6)])], '2026-12');
  ok(q.list); assert.equal(q.info.warn.length, 1);
});
test('วันที่เต็ม และเดือนที่เลือกไม่ตรงชื่อวัน', () => {
  ok(parseRows([[...HEAD, ...r(31, i => `12/${i + 1}/26`)], ...body], '2026-12').list);
  assert.match(parseRows([[...HEAD, ...r(31, i => String(i + 1))], [...r(6, () => ''), ...r(31, i => EN[(i + 5) % 7])], ...body], '2026-12').info.warn[0], /เลือกเดือน/);
});
test('วางแถวโดยไม่มีหัวตาราง', () => ok(parseRows(body, '2026-12').list));
test('แถวซ้ำรวมเป็นคนเดียว รหัสซ้ำคนละชื่อต้องหยุด', () => {
  const head = [...HEAD, ...r(31, i => String(i + 1))], again = [...body[0]]; again[7] = '21';
  const q = parseRows([head, ...body, again], '2026-12');
  assert.equal(q.list.length, 3); assert.equal(q.list[0].d[1], '21'); assert.deepEqual(q.info.merged[0].diff, [2]);
  const bad = [...body[1]]; bad[1] = P[0][0];
  assert.match(rosterErrors(parseRows([head, body[0], bad], '2026-12').list)[0], /รหัสซ้ำ/);
});
const broken = (withHead = true) => [...(withHead ? [{ id: 'No.', name: 'รหัสพนักงาน', nick: 'ชื่อ-นามสกุล (ไทย)', pos: 'ชื่อตำแหน่ง', d: ['ชื่อเล่น', 'เบอร์โทร', ...r(29, i => EN[(i + 1) % 7])] }] : []),
  ...P.map((p, i) => ({ id: String(i + 1), name: p[0], nick: p[1], pos: p[2], d: [p[3], p[4], ...days(i).slice(0, 29)] }))];
test('ซ่อมตารางที่บันทึกเลื่อน (แบบในภาพ)', () => {
  for (const h of [true, false]) {
    const q = repairStaff(broken(h), '2026-12'), n = normStaff(broken(h), '2026-12');
    P.forEach((p, i) => { assert.deepEqual([n[i].id, n[i].name, n[i].pos, n[i].nick], p.slice(0, 4)); assert.deepEqual(n[i].d.slice(0, 29), days(i).slice(0, 29)); });
    assert.equal(n.length, 3); assert.deepEqual(q.fix.lost, [30, 31]); assert.equal(q.alias['1'], P[0][0]);
    assert.deepEqual(normStaff(n, '2026-12'), n); assert.equal(repairStaff(n, '2026-12').fix, null);
  }
});
test('เวลาเช็คอินของรหัสเดิมรวมเข้ารหัสจริง', () => {
  assert.deepEqual(aliasRows({ 1: { in: 5 }, 20334085: { out: 9 }, 7: { in: 1 } }, { 1: '20334085' }), { 20334085: { in: 5, out: 9 }, 7: { in: 1 } });
});
test('จับคู่คนไม่มีรหัสกับทะเบียน QR เฉพาะที่แน่ใจ', () => {
  const L = normStaff([{ name: 'ก หนึ่ง', nick: 'นัท', pos: 'Temporary-Picker', d: [] }, { name: 'ข สอง', nick: 'ปู', d: [] }, { id: '20000009', name: 'ค สาม', nick: 'ปู', d: [] }, { name: 'ง สี่', nick: 'แป้ง', pos: 'Loader', d: [] }]);
  const q = linkIds(L, { 20440001: { nick: 'นัท', pos: 'Picker' }, 20440002: { nick: 'ปู' }, 20440003: { nick: 'แป้ง', pos: 'Picker' } });
  assert.deepEqual(q.links, { 'X-นัท': '20440001' });
  assert.deepEqual(linkIds(L, { 1: { nick: 'นัท' }, 2: { nick: 'นัท' } }).links, {});
});
test('รหัสซ้ำที่บันทึกไว้แล้ว: กะต้องเป็นของเจ้าของแถว ไม่ปนกัน', () => {
  const S = [{ id: '20351493', name: 'คนกะดึก', nick: 'ดึก', pos: 'Picker', d: Array(31).fill('21') }, { id: '20351493', name: 'นุช', nick: 'ตุ๊กตา', pos: 'Admin', d: Array(31).fill('5') }];
  for (const L of [S, [...S].reverse()]) {
    const q = resolveStaff(L, '2026-12', { 20351493: { nick: 'ตุ๊กตา' }, 20440001: { nick: 'ดึก' } });
    assert.equal(q.list.find(s => s.nick === 'ตุ๊กตา').id, '20351493'); assert.equal(q.list.find(s => s.id === '20351493').d[21], '5');
    assert.equal(q.list.find(s => s.nick === 'ดึก').id, '20440001'); assert.equal(q.dups.length, 1);
  }
  const u = resolveStaff(S, '2026-12', null).list;
  assert.deepEqual(u.map(s => [s.id, s.nick, s.d[0]]), [['X-ดึก', 'ดึก', '21'], ['20351493', 'ตุ๊กตา', '5']]);
  const same = resolveStaff([{ ...S[0], name: 'นุช' }, S[1]], '2026-12', null);
  assert.deepEqual([same.list.length, same.list[0].d[21]], [1, '5']);
});
