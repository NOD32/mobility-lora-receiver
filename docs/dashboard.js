import { h, $, api, MEASURES, SENSORS, HEAD_MODE, RANGES, SLOT, STALE, compass, num, headMessage, clock, stamp, ago, judge, reading, demoName, chrome, gate, trouble, loggedIn } from './app.js';
import { Chart } from './chart.js';

let data = null, loadedAt = 0, failed = '', range = '24h', day = null, shownFor = '';
const now = () => data ? data.now + (performance.now() - loadedAt) / 1000 : Date.now() / 1000;
const put = (el, ...kids) => { const t = h('div', {}, ...kids); if (t.innerHTML !== el.innerHTML) el.replaceChildren(...t.childNodes); };   // วาดใหม่เฉพาะเมื่อเปลี่ยน

// ---------- เส้นทางข้อมูล: เซนเซอร์ -> หัววัด -> บอร์ด -> เว็บ ขาดตรงไหนเห็นตรงนั้น ----------
const ICON = {
  head: ['M7 6h10M6 9.5h12M6 13h12M7 16.5h10', 'M12 16.5V22M9 22h6', 'M9 3h6'],
  board: ['M7 7h10v10H7z', 'M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3'],
  web: ['M3 5h18v14H3z', 'M3 9h18', 'M7 16v-3M11 16v-5M15 16v-2'],
};
const icon = k => h('svg:svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ICON[k].map(d => h('svg:path', { d })));
const WORD = { on: 'ปกติ', off: 'ไม่ตอบ', unknown: 'ไม่ทราบ', wait: 'รอข้อมูล', none: 'ยังไม่เคยติดต่อ' };
const boardWord = s => s.board === 'on' ? 'ออนไลน์' : s.board === 'off' ? 'ออฟไลน์' : data.ask ? 'รออนุมัติ' : WORD.none;
const asking = t => `${data.ask[0]} ขอส่งข้อมูลเมื่อ ${stamp(data.ask[1], t)} (${ago(t - data.ask[1])}) ต้องให้ผู้ดูแลอนุมัติก่อน ข้อมูลจึงจะเข้า`;

function chain(s) {
  const got = s.sensors.filter(x => x === 'on').length, known = s.sensors[0] !== 'unknown';
  const node = (cls, state, art, name, word) => h('li', { class: `node ${cls} ${state}` }, h('span', { class: 'art' }, art), h('b', {}, name), h('span', {}, word));
  const link = (state, name) => h('li', { class: 'link ' + state, 'aria-hidden': 'true' }, h('span', {}, name));
  return [
    node('sensors', !known ? 'unknown' : got === 7 ? 'on' : got ? 'part' : 'off', SENSORS.map(([id], i) => h('i', { class: s.sensors[i] }, String(id))), 'เซนเซอร์', known ? `ตอบ ${got} จาก 7` : 'ไม่ทราบ'),
    link(!known ? 'unknown' : got ? 'on' : 'off', 'สาย'),
    node('', s.head, icon('head'), 'หัววัด', WORD[s.head]),
    link(s.head === 'on' ? 'on' : s.head === 'off' ? 'off' : 'unknown', 'LoRa'),
    node('', s.board === 'none' ? 'unknown' : s.board, icon('board'), 'บอร์ด', boardWord(s)),
    link(s.board === 'on' ? 'on' : s.board === 'off' ? 'off' : 'unknown', 'WiFi'),
    node('', failed ? 'off' : 'on', icon('web'), 'เว็บ', failed ? 'โหลดไม่ได้' : 'ปกติ'),
  ];
}

function verdict(s, t) {                         // [หัวข้อ, เวลา, คำอธิบาย]
  const last = data.last, seen = `${stamp(s.seen, t)} (${ago(t - s.seen)})`;
  const newest = Math.max(0, ...Object.values(data.was || {}).map(x => x[1])), old = newest ? `ค่าที่เห็นเป็นค่าเก่า วัดได้ล่าสุด ${stamp(newest, t)} (${ago(t - newest)})` : 'ยังไม่เคยมีค่าที่วัดได้';
  const fresh = last && `วัดเมื่อ ${stamp(last.at, t)} (${ago(t - last.at)})`;
  const names = SENSORS.filter(x => s.lost.includes(x[0])).map(x => `ID ${x[0]} (${x[1]})`).join(', ');
  switch (s.kind) {
    case 'empty': return data.ask ? ['บอร์ดรออนุมัติ', '', 'บอร์ด ' + asking(t)]
      : ['ยังไม่มีข้อมูล', '', 'ยังไม่มีบอร์ดติดต่อเข้ามา บอร์ดที่ใช้เฟิร์มแวร์ 1.3.1 ขึ้นไปจะขออนุมัติเข้ามาเองเมื่อต่ออินเทอร์เน็ตได้'];
    case 'board': return ['บอร์ดออฟไลน์', old, `บอร์ดติดต่อมาครั้งสุดท้าย ${seen} ตรวจไฟเลี้ยงและ WiFi ของบอร์ด`];
    case 'wait': return [last ? 'บอร์ดกลับมาแล้ว รอข้อมูล' : 'บอร์ดเชื่อมต่อแล้ว รอข้อมูลรอบแรก', newest ? old : '', `บอร์ดติดต่อมาเมื่อ ${seen} จะส่งข้อมูลรอบถัดไปเวลา ${clock(Math.ceil(t / SLOT) * SLOT)} น.`];
    case 'head': return ['หัววัดไม่ตอบ', old, `บอร์ดออนไลน์อยู่ แต่${headMessage(last.msg)} ตรวจไฟเลี้ยงของหัววัด DTU ทั้งสองตัว และเสาอากาศ`];
    case 'nostatus': return ['อ่านค่าได้ แต่ไม่รู้สถานะเซนเซอร์', fresh, 'รอบล่าสุดหัววัดไม่ส่งข้อมูลสถานะมา รอรอบถัดไป'];
    case 'sensors': return last.mode === 0 ? ['หัววัดกำลังหาเซนเซอร์', fresh, 'หัววัดเพิ่งเริ่มทำงาน ปกติใช้เวลาไม่กี่นาที']
      : [`เซนเซอร์ไม่ตอบ ${s.lost.length} ตัว`, fresh, `${names} ไม่ตอบหัววัด ค่าของตัวอื่นเป็นปัจจุบัน`];
    default: return ['ทำงานปกติ', fresh, !last.ok ? `รอบล่าสุดอ่านหัววัดพลาด ค่าที่เห็นวัดก่อนส่ง ${last.age} วินาที`
      : data.headBoot && t - data.headBoot < 3600 ? `หัววัดเพิ่งรีสตาร์ทเมื่อ ${stamp(data.headBoot, t)}` : ''];
  }
}

// ---------- ค่าล่าสุด ----------
const TAG = () => h('span', { class: 'tag' }, 'ยังไม่ยืนยัน');
function range24(key, d) {
  const s = day && day[key], v = s && s.lo ? [...s.lo, ...s.hi].filter(x => x != null) : [];
  return v.length ? `24 ชม. ${num(Math.min(...v), d)}–${num(Math.max(...v), d)}` : '';
}
const oldNote = (r, t) => r.v == null ? h('p', { class: 'old' }, r.none ? 'หัววัดรุ่นนี้ไม่มีเซนเซอร์' : 'ไม่มีข้อมูล')
  : r.now ? null : h('p', { class: 'old' }, `ค่าเก่า วัดได้ ${stamp(r.at, t)}`);
function cell(key, s, t) {
  const m = MEASURES[key], r = reading(data, s, key);
  return h('div', { class: 'cell' + (r.now ? '' : ' stale') }, h('h3', {}, m.name, m.guess ? TAG() : null),
    h('p', { class: 'big' }, num(r.v, m.d), r.v == null ? null : h('small', {}, m.unit)), oldNote(r, t) || h('p', { class: 'sub' }, range24(key, m.d)));
}
function wind(s, t) {
  const v = reading(data, s, 'wind'), d = reading(data, s, 'dir'), calm = v.now && v.v === 0;
  const dial = h('svg:svg', { class: 'dial', viewBox: '-40 -40 80 80', 'aria-hidden': 'true' }, h('svg:circle', { r: 30 }),
    [0, 90, 180, 270].map(a => h('svg:line', { x1: 0, y1: -30, x2: 0, y2: -25, transform: `rotate(${a})` })), h('svg:text', { y: -33, 'text-anchor': 'middle' }, 'น'),
    d.v == null ? null : h('svg:path', { class: calm ? 'calm' : '', d: 'M0 12L-7 -24L0 -18L7 -24Z', transform: `rotate(${d.v})` }));
  return h('div', { class: 'cell wide' + (v.now || d.now ? '' : ' stale') }, h('h3', {}, 'ลม', TAG()),
    h('div', { class: 'wind' }, dial, h('div', {}, h('p', { class: 'big' + (v.now ? '' : ' dim') }, num(v.v, 1), v.v == null ? null : h('small', {}, 'm/s')),
      h('p', { class: d.now ? '' : 'dim' }, calm ? 'ลมสงบ' : d.v == null ? 'ไม่รู้ทิศ' : `พัดมาจากทิศ${compass(d.v)} ${d.v}°`), oldNote(v, t) || oldNote(d, t) || h('p', { class: 'sub' }, range24('wind', 1)))));
}
function rain(s, t) {
  const r = reading(data, s, 'rain'), until = r.now || r.v == null ? '' : ` ถึง ${stamp(r.at, t)}`;
  return h('div', { class: 'cell wide' + (r.now ? '' : ' stale') }, h('h3', {}, 'ฝนวันนี้' + until),
    h('p', { class: 'big' }, num(data.rainDay, 1), data.rainDay == null ? null : h('small', {}, 'mm')),
    h('p', {}, `1 ชั่วโมงล่าสุด ${data.rain1h == null ? 'ไม่มีข้อมูล' : num(data.rain1h, 1) + ' mm'}`),
    oldNote(r, t) || h('p', { class: 'sub' }, `ตัวนับสะสม ${num(r.v, 2)} mm`));
}
function gas(s, t) {
  const g = ['gas7', 'gas8', 'gas9'].map(k => [MEASURES[k], reading(data, s, k)]), old = g.map(x => x[1]).find(r => !r.now);
  return h('div', { class: 'cell gas' + (g.some(x => x[1].now) ? '' : ' stale') }, h('h3', {}, 'ก๊าซ ค่าดิบ', TAG()),
    h('dl', {}, g.map(([m, r]) => h('div', { class: r.now ? '' : 'dim' }, h('dt', {}, 'ID ' + m.id), h('dd', {}, num(r.v))))), old ? oldNote(old, t) : null);
}

// ---------- อุปกรณ์ ----------
const row = (name, value) => value == null ? null : h('div', {}, h('dt', {}, name), h('dd', {}, value));
const wifi = v => v == null ? 'ไม่ทราบ' : `${v} dBm (${v >= -60 ? 'แรง' : v >= -70 ? 'ดี' : v >= -80 ? 'อ่อน' : 'อ่อนมาก'})`;
function devices(s, t) {
  const l = data.last || {}, live = s.fresh, state = (k, w) => h('span', { class: 'state ' + k }, w);
  return [
    h('section', {}, h('h3', {}, 'บอร์ด ESP32'), h('dl', {},
      row('สถานะ', state(s.board, boardWord(s))),
      row('ติดต่อมาล่าสุด', s.seen ? `${stamp(s.seen, t)} (${ago(t - s.seen)})` : 'ยังไม่เคย'),
      row('เฟิร์มแวร์', l.fw), row('สัญญาณ WiFi', l.at ? wifi(l.rssi) : null))),
    h('section', {}, h('h3', {}, 'หัววัด (Modbus ID 20)'), h('dl', {},
      row('สถานะ', state(s.head, WORD[s.head] === 'ปกติ' ? 'ตอบอยู่' : WORD[s.head])),
      row('ผลรอบล่าสุด', l.at ? headMessage(l.msg) : null), row('อายุค่าตอนส่ง', l.age == null || l.age > STALE ? null : `${l.age} วินาที`),
      live ? [row('เฟิร์มแวร์', l.headFw == null ? null : String(l.headFw)), row('โหมด', l.mode == null ? null : HEAD_MODE[l.mode] || `ไม่รู้จัก (${l.mode})`),
        row('สายเซนเซอร์', l.bus ? `${num(l.bus)} baud` : l.sensors == null ? null : 'ยังไม่รู้ baud')].filter(Boolean) : null,
      row('รีสตาร์ทล่าสุด', data.headBoot ? `${stamp(data.headBoot, t)} (${ago(t - data.headBoot)})` : null))),
    h('section', { class: 'seven' }, h('h3', {}, 'เซนเซอร์ 7 ตัว'), h('table', {}, h('thead', {}, h('tr', {}, ['ID', 'วัด', 'สถานะ', 'ตอบหัววัดล่าสุด'].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, SENSORS.map(([id, what], i) => {
        const k = s.sensors[i], a = l.ages && l.ages[i], at = a == null ? null : l.at - a;
        return h('tr', {}, h('td', {}, String(id)), h('td', {}, what), h('td', {}, state(k, k === 'on' ? 'ตอบอยู่' : WORD[k])),
          h('td', {}, !l.at ? '–' : at != null ? (k === 'on' ? `${a} วินาทีก่อนส่ง` : stamp(at, t)) : k === 'off' ? 'ยังไม่เคยตอบ' : 'ไม่ทราบ'));
      })))),
  ];
}

// ---------- กราฟ ----------
const charts = {};
const PLAN = [
  ['temp', { d: 1, least: 2 }], ['rh', { d: 1, least: 4, cap: 100 }], ['pm', { title: 'ฝุ่น', unit: 'µg/m³', d: 0, zero: true, least: 10, keys: ['pm25', 'pm10'] }],
  ['rain', { kind: 'bars', unit: 'mm', d: 1, zero: true, least: 2 }], ['wind', { d: 1, zero: true, least: 2 }], ['dir', { kind: 'dots', unit: '' }],
  ['noise', { d: 1, least: 4 }], ['lux', { d: 0, zero: true, least: 100 }], ['kpa', { d: 1, least: 0.6 }], ['gas7', { d: 0, zero: true, least: 5 }], ['gas8', { d: 0, zero: true, least: 5 }], ['gas9', { d: 0, zero: true, least: 5 }],
];
function draw(hist, r, t) {
  const until = Math.min(t - SLOT - 60, hist.t0 + 1e9), coarse = r.step > SLOT;
  for (const [key, p] of PLAN) {
    const m = MEASURES[key] || {}, c = charts[key] ||= (() => { const x = new Chart(); $('charts').append(x.el); return x; })();
    if (key === 'rain') {
      const lost = hist.rainLost;
      c.set({ ...p, title: r.rain < 86400 ? 'ฝนรายชั่วโมง' : 'ฝนรายวัน', t0: hist.t0, step: hist.rain.step, until, sim: demoName != null, series: [{ name: 'ฝน', color: 'c1', avg: hist.rain.mm }],
        note: lost ? `มีฝนเพิ่มอีก ${num(lost, 1)} mm ช่วงที่ข้อมูลขาด ไม่รู้ว่าตกเมื่อไร จึงไม่อยู่ในกราฟ` : '' });
      continue;
    }
    const series = (p.keys || [key]).map((k, i) => ({ name: MEASURES[k].name.replace('ฝุ่น ', ''), color: 'c' + (i + 1), avg: hist[k].avg, lo: coarse ? hist[k].lo : null, hi: coarse ? hist[k].hi : null }));
    c.el.hidden = key === 'kpa' && series[0].avg.every(v => v == null);                // หัววัดรุ่นนี้ไม่มีเซนเซอร์ความกดอากาศ
    c.el.classList.toggle('third', key.startsWith('gas'));
    c.el.classList.toggle('full', key === 'kpa');
    c.set({ title: m.name, unit: m.unit, known: key === 'dir' ? hist.wind.avg : null, tag: m.guess ? 'ยังไม่ยืนยัน' : '', ...p, t0: hist.t0, step: hist.step, until, series, sim: demoName != null });
  }
  $('how').textContent = coarse ? `เส้นคือค่าเฉลี่ยทุก ${r.step / 3600} ชั่วโมง แถบจางคือค่าต่ำสุดถึงสูงสุด ทิศลมเฉลี่ยแบบเวกเตอร์ เสียงเฉลี่ยแบบพลังงาน แถบเทาคือไม่มีข้อมูล`
    : 'ค่าทุก 5 นาที แถบเทาคือไม่มีข้อมูล';
}
async function past(force) {                     // โหลดกราฟเมื่อเปลี่ยนช่วง มีข้อมูลใหม่ หรือขึ้นชั่วโมงใหม่
  const t = now(), key = `${range} ${data.last && data.last.at} ${Math.floor(t / 3600)}`;
  if (key === shownFor && !force) return;
  shownFor = key;
  const r = RANGES[range], [from, to] = r.span(t), box = $('charts');
  box.setAttribute('aria-busy', 'true');
  try {
    const hist = await api.history(from, to, r.step, r.rain);
    if (range === '24h') day = hist;
    else { const d = RANGES['24h'], [a, b] = d.span(t); day = await api.history(a, b, d.step, d.rain); }
    if (key === shownFor) { draw(hist, r, t); paint(); }
  } catch (e) { shownFor = ''; if (e.status === 401) throw e; failed = trouble(e); paint(); }
  finally { box.removeAttribute('aria-busy'); }
}

// ---------- วาดและโหลดซ้ำ ----------
function paint() {
  if (!data) { put($('verdict'), h('h2', {}, failed ? 'โหลดข้อมูลไม่ได้' : 'กำลังโหลด'), failed ? h('p', {}, failed) : null); return; }
  const t = now(), s = judge(data, t), [title, when, hint] = verdict(s, t);
  $('station').className = 'station ' + ({ ok: 'good', sensors: 'warn', nostatus: 'warn', wait: 'warn' }[s.kind] || 'bad');
  put($('verdict'), h('h2', {}, title), when ? h('p', { class: 'when' }, when) : null, hint ? h('p', {}, hint) : null,
    failed ? h('p', { class: 'fail' }, `เว็บโหลดข้อมูลใหม่ไม่ได้ ข้อมูลที่เห็นโหลดเมื่อ ${stamp(data.now, t)} ${failed}`) : null,
    data.ask && s.kind !== 'empty' ? h('p', { class: 'fail' }, 'บอร์ดใหม่ ' + asking(t)) : null);
  put($('chain'), chain(s));
  put($('values'), cell('temp', s, t), cell('rh', s, t), cell('pm25', s, t), cell('pm10', s, t), wind(s, t), rain(s, t), cell('noise', s, t), cell('lux', s, t), cell('kpa', s, t), gas(s, t));
  put($('devices'), devices(s, t));
}
async function refresh() {
  try {
    const d = await api.latest();
    data = d; loadedAt = performance.now(); failed = '';
    paint();
    await past();
  } catch (e) {
    if (!loggedIn() && demoName == null) { gate('หมดเวลาล็อกอิน เข้าสู่ระบบอีกครั้ง'); chrome('index.html'); return; }
    failed = trouble(e);
    paint();
  }
}

chrome('index.html');
if (gate()) {
  $('ranges').append(...Object.entries(RANGES).map(([k, r]) => h('label', {}, h('input', { type: 'radio', name: 'range', value: k, checked: k === range, onchange: () => { range = k; if (data) past(); } }), h('span', {}, r.name))));
  paint();
  refresh();
  let last = Date.now();
  const again = () => { last = Date.now(); refresh(); };
  setInterval(() => { if (document.hidden) return; if (Date.now() - last > 60000) again(); else paint(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 20000) again(); });
}
