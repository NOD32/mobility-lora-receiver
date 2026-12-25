import { h, $, api, MEASURES, SENSORS, SLOT, STALE, num, headMessage, clock, stamp, dayMonth, fullDay, isoDay, fromIsoDay, midnight, DAY, demoName, chrome, gate, trouble, loggedIn } from './app.js';

const PAGE = 288;                                // แสดงครั้งละ 1 วัน
const COLS = ['temp', 'rh', 'pm25', 'pm10', 'noise', 'lux', 'kpa', 'wind', 'dir', 'rain', 'gas7', 'gas8', 'gas9'];
const WEEK = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
let from, to, oldest = null, busy = 0;

function state(r) {
  if (r.age == null || r.age > STALE) return ['bad', 'หัววัดไม่ตอบ'];
  if (r.sensors == null) return ['warn', 'ไม่มีสถานะหัววัด'];
  const lost = SENSORS.filter((_, i) => !(r.sensors >> i & 1)).map(x => x[0]);
  if (lost.length) return ['warn', 'ไม่ตอบ ID ' + lost.join(' ')];
  return r.ok ? ['good', 'ปกติ'] : ['good', 'ปกติ (รอบล่าสุดพลาด)'];
}
const wide = (cls, text) => h('tr', { class: cls }, h('th', { colspan: COLS.length + 5, scope: 'rowgroup' }, h('span', {}, text)));
const gap = (a, b) => {                          // ช่วงที่ไม่มีแถว ระหว่างเวลา a (เก่า) ถึง b (ใหม่) ไม่รวมปลาย
  const n = Math.round((b - a) / SLOT) - 1;
  if (n < 1) return null;
  const x = a + SLOT, y = b - SLOT;
  return wide('gap', `ไม่มีข้อมูล ${midnight(x) === midnight(y) ? '' : dayMonth(x) + ' '}${clock(x)}${n > 1 ? `–${midnight(x) === midnight(y) ? '' : dayMonth(y) + ' '}${clock(y)}` : ''} น. (${n} รอบ)`);
};
function add(rows) {
  const out = [];
  for (const r of rows) {
    const g = oldest == null ? null : gap(r.at, oldest);
    if (g) out.push(g);
    if (oldest == null || midnight(oldest) !== midnight(r.at)) out.push(wide('day', `${WEEK[new Date((r.at + 7 * 3600) * 1000).getUTCDay()]} ${fullDay(r.at)}`));
    const [k, word] = state(r), late = r.saved - r.at > 2 * SLOT;
    out.push(h('tr', {}, h('th', { scope: 'row' }, r.at % 60 ? clock(r.at) + ':' + String(Math.floor(r.at % 60)).padStart(2, '0') : clock(r.at)), h('td', { class: 'st' }, h('span', { class: 'state ' + { good: 'on', warn: 'part', bad: 'off' }[k] }, word), late ? h('small', {}, `ส่งย้อนหลังเมื่อ ${stamp(r.saved, r.at)}`) : null),
      COLS.map(c => h('td', {}, r[c] == null ? h('span', { class: 'dim' }, '–') : num(r[c], MEASURES[c].d))),
      h('td', { class: 'st' }, r.msg === 'OK' ? 'OK' : headMessage(r.msg)), h('td', {}, r.age == null ? '–' : num(r.age)), h('td', {}, r.rssi == null ? '–' : String(r.rssi))));
    oldest = r.at;
  }
  $('rows').append(...out);
}
const inputs = () => { from = fromIsoDay($('from').value); to = fromIsoDay($('to').value) + DAY; };
const say = (text, bad) => { $('status').textContent = text; $('status').className = bad ? 'error' : ''; };

async function show(more) {
  const mine = ++busy, t = Date.now() / 1000;
  if (!more) {
    inputs();
    if (!(from < to)) { say('วันเริ่มต้นต้องไม่อยู่หลังวันสิ้นสุด', true); return; }
    for (const b of $('quick').children) b.setAttribute('aria-pressed', String(b.dataset.range === `${$('from').value} ${$('to').value}`));
    oldest = null;
  }
  say('กำลังโหลด');
  $('more').hidden = true;
  $('table').setAttribute('aria-busy', 'true');
  try {
    const rows = await api.rows(from, more ? oldest : to, PAGE + 1);
    if (mine !== busy) return;
    if (!more) {
      $('rows').replaceChildren();
      const end = Math.min(to, Math.floor(t / SLOT) * SLOT);                           // ข้อมูลหยุดเข้ามาก่อนถึงปัจจุบันหรือก่อนจบช่วง
      if (rows.length && end - rows[0].at > 3 * SLOT) $('rows').append(wide('gap', `ไม่มีข้อมูลหลังเวลา ${stamp(rows[0].at, t)}`));
    }
    add(rows.slice(0, PAGE));
    $('more').hidden = rows.length <= PAGE;
    say(rows.length || more ? '' : 'ช่วงที่เลือกไม่มีข้อมูล');
  } catch (e) {
    if (!loggedIn() && demoName == null) { gate('หมดเวลาล็อกอิน เข้าสู่ระบบอีกครั้ง'); chrome('log.html'); return; }
    say(trouble(e), true);
  } finally { $('table').removeAttribute('aria-busy'); }
}

async function download() {
  inputs();
  if (!(from < to)) { say('วันเริ่มต้นต้องไม่อยู่หลังวันสิ้นสุด', true); return; }
  if (to - from > 366 * DAY) { say('ดาวน์โหลดได้ครั้งละไม่เกิน 1 ปี เลือกช่วงให้สั้นลง', true); return; }
  const button = $('csv'), parts = [], step = 31 * DAY, count = Math.ceil((to - from) / step);
  button.disabled = true;
  try {
    for (let i = 0; i < count; i++) {
      say(count > 1 ? `กำลังเตรียมไฟล์ ${i + 1}/${count}` : 'กำลังเตรียมไฟล์');
      parts.push(await api.csv(from + i * step, Math.min(to, from + (i + 1) * step), i === 0));
    }
    const lines = parts.reduce((n, p) => n + p.split('\r\n').length - 1, 0) - 1;
    if (!lines) { say('ช่วงที่เลือกไม่มีข้อมูล ไม่ได้สร้างไฟล์'); return; }
    const a = $('from').value, b = $('to').value, url = URL.createObjectURL(new Blob(parts, { type: 'text/csv;charset=utf-8' }));
    const link = h('a', { href: url, download: `${demoName != null ? 'ข้อมูลจำลอง_' : ''}krabi-air_${a === b ? a : `${a}_${b}`}.csv` });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    say(`ดาวน์โหลดแล้ว ${num(lines)} แถว`);
  } catch (e) { say(trouble(e), true); }
  finally { button.disabled = false; }
}

chrome('log.html');
if (gate()) {
  const today = isoDay(Date.now() / 1000), back = n => isoDay(Date.now() / 1000 - n * DAY);
  const pick = (name, a, b) => h('button', { type: 'button', 'data-range': `${a} ${b}`, onclick: () => { $('from').value = a; $('to').value = b; show(); } }, name);
  $('quick').append(pick('วันนี้', today, today), pick('เมื่อวาน', back(1), back(1)), pick('7 วัน', back(6), today), pick('30 วัน', back(29), today));
  $('from').value = $('to').value = $('from').max = $('to').max = today;
  $('from').onchange = $('to').onchange = () => show();
  $('head').append(h('th', { scope: 'col' }, 'เวลา'), h('th', { scope: 'col', class: 'st' }, 'สถานะ'),
    ...COLS.map(c => { const m = MEASURES[c]; return h('th', { scope: 'col' }, m.name.replace('ฝุ่น ', ''), h('small', {}, m.unit), m.guess ? h('small', {}, 'ยังไม่ยืนยัน') : null); }),
    h('th', { scope: 'col', class: 'st' }, 'ผลการอ่านหัววัด'), h('th', { scope: 'col' }, 'อายุค่า', h('small', {}, 'วินาที')), h('th', { scope: 'col' }, 'WiFi', h('small', {}, 'dBm')));
  $('more').onclick = () => show(true);
  $('csv').onclick = download;
  show();
}
