// ข้อมูลจำลองสำหรับทดสอบหน้าเว็บ สร้างในเบราว์เซอร์ทั้งหมด ไม่อ่านและไม่เขียนฐานข้อมูลจริง
// การคำนวณ latest, history, csv ทำแบบเดียวกับฟังก์ชันใน Supabase (ไฟล์ supabase_setup.sql ของโปรเจค)
const DAY = 86400, TZ = 7 * 3600, SLOT = 300;
const midnight = t => Math.floor((t + TZ) / DAY) * DAY - TZ;
const SCENES = [
  ['ok', 'ปกติ'], ['board', 'บอร์ดออฟไลน์'], ['head', 'หัววัดไม่ตอบ'], ['sensors', 'เซนเซอร์หาย 2 ตัว'],
  ['glitch', 'อ่านพลาดรอบล่าสุด'], ['nostatus', 'ไม่ได้สถานะเซนเซอร์'], ['searching', 'หัววัดกำลังหาเซนเซอร์'],
  ['reset', 'หัววัดเพิ่งรีสตาร์ท'], ['backfill', 'เน็ตหลุดแล้วส่งย้อนหลัง'], ['wait', 'บอร์ดเพิ่งกลับมา'], ['empty', 'รอข้อมูลรอบแรก'], ['never', 'บอร์ดยังไม่เคยติดต่อ'],
  ['ask', 'บอร์ดแรกรออนุมัติ'], ['swap', 'เปลี่ยนบอร์ด รออนุมัติ'],
];
const KEYS = ['temp', 'rh', 'kpa', 'noise', 'pm25', 'pm10', 'lux', 'wind', 'dir', 'rain', 'gas7', 'gas8', 'gas9'];
const NONE = Object.fromEntries([...KEYS, 'sensors', 'headUp', 'bus', 'mode', 'headFw', 'ages'].map(k => [k, null]));

function random(seed) {                          // สุ่มแบบซ้ำเดิมได้
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function makeRows(scene, now) {           // 31 วัน แถวละ 5 นาที เรียงจากเก่าไปใหม่
  const r = random(20), end = Math.floor(now / SLOT) * SLOT, rows = [];
  const n = (a, b, d = 0) => +(a + r() * (b - a)).toFixed(d);
  let rain = 31.4, wet = 0, drift = 0, boot = end - 31.3 * DAY;
  for (let at = end - 31 * DAY; at <= end; at += SLOT) {
    const hour = ((at + TZ) % DAY) / 3600, back = (end - at) / 3600, sun = Math.max(0, Math.sin((hour - 6) / 12 * Math.PI));
    drift = drift * 0.98 + (r() - 0.5) * 0.35;
    if (r() < (hour > 14 && hour < 19 ? 0.012 : 0.0015)) wet = Math.floor(n(4, 20));
    if (wet) { wet--; rain += n(0.1, 2.2, 1); }
    if (Math.abs(back - 122) < 0.01) { rain = 0; boot = at - 40; }                     // 5 วันก่อน หัววัดรีสตาร์ท ตัวนับฝนเริ่มใหม่
    if (scene === 'reset' && Math.abs(back - 0.75) < 0.01) { rain = 0; boot = at - 130; }
    if (back > 9 * 24 + 2 && back < 9 * 24 + 9) continue;                               // 9 วันก่อน ไฟดับ 7 ชั่วโมง
    if ((scene === 'board' || scene === 'swap') && back < 5.2 || scene === 'wait' && back < 7.1 || ['empty', 'never', 'ask'].includes(scene)) continue;
    const row = {
      at, saved: at + 1 + (at / SLOT) % 2, fw: '1.3.1', ok: true, msg: 'OK', age: Math.floor(n(1, 11)), rssi: -58 - Math.floor(n(0, 9)),
      temp: +(25.4 + 6.2 * Math.max(0, Math.sin((hour - 7.5) / 13 * Math.PI)) - (wet ? 1.8 : 0) + drift + n(-0.15, 0.15, 2)).toFixed(1),
      rh: +Math.min(99, 88 - 24 * sun + (wet ? 9 : 0) - drift * 4 + n(-1, 1, 1)).toFixed(1), kpa: null,
      noise: +(41 + 9 * sun + (wet ? 8 : 0) + n(-3, 4, 1) + (r() < 0.03 ? n(8, 22, 1) : 0)).toFixed(1),
      pm25: Math.max(2, Math.round(11 + 5 * Math.cos((hour - 7) / 12 * Math.PI) + drift * 6 + n(-2, 2, 1) - (wet ? 5 : 0))), pm10: 0,
      lux: Math.round(sun ** 1.4 * 98000 * (wet ? 0.18 : n(0.75, 1, 2))), wind: 0, dir: 0, rain: +rain.toFixed(2),
      gas7: Math.floor(n(4, 8)), gas8: Math.floor(n(14, 21)), gas9: Math.floor(n(2, 5)),
      sensors: 127, headUp: Math.floor(at - boot) % 65536, bus: 4800, mode: 1, headFw: 3, ages: [1, 1, 2, 2, 3, 3, 4],
    };
    row.pm10 = row.pm25 + Math.floor(n(6, 16));
    const sea = hour > 10 && hour < 19;                                                // กลางวันลมทะเล กลางคืนลมบก
    row.wind = +Math.max(0, (sea ? 2.4 + 2.2 * sun : 0.7) + n(-0.8, 1.1, 1)).toFixed(1);
    row.dir = ((sea ? 250 : 35) + Math.round(n(-38, 38)) + 360) % 360;
    if (back > 3 * 24 && back < 3 * 24 + 3 || scene === 'head' && back < 2.2)          // หัววัดไม่ตอบ
      Object.assign(row, NONE, { ok: false, msg: 'No reply', age: Math.round(((scene === 'head' && back < 2.2 ? 2.25 : 75.05) - back) * 3600) + 40 });
    if (scene === 'sensors' && back < 0.9) {
      const lost = Math.round((0.9 - back) * 3600) + 70;
      Object.assign(row, { wind: null, dir: null, sensors: 127 & ~6, ages: [1, lost, lost, 2, 3, 3, 4] });
    }
    if (at === end) {
      if (scene === 'glitch') Object.assign(row, { ok: false, msg: 'Bad data 17B', age: 34 });
      if (scene === 'nostatus') Object.assign(row, { sensors: null, headUp: null, bus: null, mode: null, headFw: null, ages: null });
      if (scene === 'searching') Object.assign(row, NONE, { sensors: 0, headUp: 41, bus: null, mode: 0, headFw: 3, ages: [null, null, null, null, null, null, null] });
    }
    if (scene === 'backfill' && back > 0.4 && back < 4.3) Object.assign(row, { rssi: null, saved: end - 1400 });
    rows.push(row);
  }
  return rows;
}

// ฝนของแต่ละช่วงจากผลต่างของค่าสะสม ค่าลดลง = ตัวนับเริ่มใหม่ คืน Map เวลาเริ่มช่วง -> [mm, mm ที่ไม่รู้เวลา]
export function rainBins(rows, from, to, bin) {
  const x = rows.filter(r => r.rain != null && r.at <= to), out = new Map();
  let first = x.length;
  while (first && x[first - 1].at > from) first--;
  for (let i = Math.max(1, first); i < x.length; i++) {
    const a = x[i - 1], b = x[i], mm = b.rain >= a.rain ? b.rain - a.rain : b.rain;
    const slot = t => Math.floor((t - from) / bin), k = slot(b.at - 1e-6);
    const sure = b.at - a.at <= 3600 || a.at >= from && slot(a.at) === k;
    const cell = out.get(k) || [null, 0];
    if (sure) cell[0] = (cell[0] || 0) + Math.round(mm * 100) / 100; else cell[1] += Math.round(mm * 100) / 100;
    out.set(k, cell);
  }
  return out;
}
const total = (bins, i) => { let s = null; for (const c of bins.values()) if (c[i]) s = (s || 0) + c[i]; else if (c[i] === 0 && i === 0) s = s || 0; return s == null ? null : +s.toFixed(2); };

export function latest(rows, now, seen) {
  const last = rows.at(-1) || null, was = {};
  if (last) for (const k of KEYS)
    for (let i = rows.length - 1; i >= 0 && rows[i].at > last.at - 30 * DAY; i--)
      if (rows[i][k] != null) { was[k] = [rows[i][k], rows[i].at]; break; }
  const up = rows.filter(r => r.headUp != null && last && r.at > last.at - DAY);
  let headBoot = null;
  for (let i = 1; i < up.length; i++) {
    const d = (up[i - 1].headUp + up[i].at - up[i - 1].at - up[i].headUp + 131072) % 65536;
    if (Math.min(d, 65536 - d) > 120) headBoot = Math.max(headBoot || 0, up[i].at - up[i].headUp);
  }
  return { now: Math.floor(now), seen, last, was: last ? was : null, headBoot,
    rain1h: total(rainBins(rows, now - 3600, now, 3600), 0), rainDay: total(rainBins(rows, midnight(now), now, DAY), 0) };
}

export function history(rows, from, to, step, rain) {
  const n = Math.round((to - from) / step), cells = Array.from({ length: n }, () => []);
  for (const r of rows) if (r.at >= from && r.at < to) cells[Math.floor((r.at - from) / step)].push(r);
  const out = { t0: from, step }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  for (const k of KEYS.filter(k => k !== 'dir' && k !== 'rain')) {
    const v = cells.map(c => c.map(r => r[k]).filter(x => x != null)), d = { temp: 2, kpa: 2, wind: 2, lux: 0 }[k] ?? 1;
    out[k] = { avg: v.map(a => a.length ? +(k === 'noise' ? 10 * Math.log10(mean(a.map(x => 10 ** (x / 10)))) : mean(a)).toFixed(d) : null),
      lo: v.map(a => a.length ? Math.min(...a) : null), hi: v.map(a => a.length ? Math.max(...a) : null) };
  }
  out.dir = { avg: cells.map(c => {
    const a = c.filter(r => r.wind != null && r.dir != null);
    if (!a.length) return null;
    const e = mean(a.map(r => r.wind * Math.sin(r.dir * Math.PI / 180))), nn = mean(a.map(r => r.wind * Math.cos(r.dir * Math.PI / 180)));
    return Math.hypot(e, nn) >= 0.05 ? (Math.round(Math.atan2(e, nn) * 180 / Math.PI) + 360) % 360 : null;
  }) };
  const bins = rainBins(rows, from, to, rain);
  out.rain = { step: rain, mm: Array.from({ length: Math.round((to - from) / rain) }, (_, i) => { const c = bins.get(i); return c && c[0] != null ? +c[0].toFixed(2) : null; }) };
  out.rainLost = total(bins, 1);
  return out;
}

const HEAD = ['เวลา (UTC+7)', 'สถานะ', 'อุณหภูมิ (°C)', 'ความชื้น (%RH)', 'ความกดอากาศ (kPa)', 'เสียง (dB)', 'PM2.5 (ug/m3)', 'PM10 (ug/m3)', 'แสง (lux)',
  'ความเร็วลม (คาดว่า m/s ยังไม่ยืนยัน)', 'ทิศลม (องศา)', 'ฝนสะสม (mm)', 'ก๊าซ ID 7 (ค่าดิบ ยังไม่ยืนยัน)', 'ก๊าซ ID 8 (ค่าดิบ ยังไม่ยืนยัน)', 'ก๊าซ ID 9 (ค่าดิบ ยังไม่ยืนยัน)',
  'เซนเซอร์ที่ไม่ตอบ (ID)', 'ผลการอ่านหัววัด', 'อายุค่า (วินาที)', 'WiFi (dBm)', 'เฟิร์มแวร์บอร์ด', 'หัววัดทำงานมา (วินาที)', 'baud สายเซนเซอร์', 'โหมดหัววัด', 'เฟิร์มแวร์หัววัด',
  ...[1, 2, 3, 4, 7, 8, 9].map(i => `อายุ ID ${i} (วินาที)`)];
export function csv(rows, from, to, head, mark = '') {
  const v = x => x == null ? '' : String(x), MODE = ['กำลังหาเซนเซอร์', 'ถามเซนเซอร์เอง', 'ฟังบอร์ดเดิม'];
  return (head ? '\uFEFF' + HEAD.join(',') + '\r\n' : '') + rows.filter(r => r.at >= from && r.at < to).map(r => [
    new Date((r.at + TZ) * 1000).toISOString().slice(0, 19).replace('T', ' '),
    mark + (r.age == null || r.age > 60 ? 'หัววัดไม่ตอบ' : r.sensors == null ? 'ไม่มีสถานะหัววัด' : (r.sensors & 127) !== 127 ? 'เซนเซอร์ไม่ครบ' : 'ปกติ'),
    ...['temp', 'rh', 'kpa', 'noise', 'pm25', 'pm10', 'lux', 'wind', 'dir', 'rain', 'gas7', 'gas8', 'gas9'].map(k => v(r[k])),
    r.sensors == null ? '' : [1, 2, 3, 4, 7, 8, 9].filter((_, i) => !(r.sensors >> i & 1)).join(' '),
    '"' + v(r.msg).replaceAll('"', '""') + '"', v(r.age), v(r.rssi), v(r.fw), v(r.headUp), v(r.bus), r.mode == null ? '' : MODE[r.mode] ?? v(r.mode), v(r.headFw),
    ...Array.from({ length: 7 }, (_, i) => v(r.ages && r.ages[i])),
  ].join(',') + '\r\n').join('');
}

export function makeDemo(name) {
  const scene = SCENES.some(s => s[0] === name) ? name : 'ok';
  let made = 0, rows = [];
  const get = () => { const now = Date.now() / 1000, slot = Math.floor(now / SLOT); if (slot !== made) { made = slot; rows = makeRows(scene, now); } return rows; };
  return {
    scenes: SCENES, scene,
    latest: async () => {
      const r = get(), now = Date.now() / 1000;
      const d = latest(r, now, scene === 'never' || scene === 'ask' ? null : scene === 'empty' || scene === 'wait' ? Math.floor(now) - 40 : r.at(-1).saved);
      return scene === 'ask' || scene === 'swap' ? { ...d, ask: ['Mobility-LoRa-00AA', Math.floor(now) - 25] } : d;
    },
    history: async (from, to, step, rain) => history(get(), from, to, step, rain),
    rows: async (from, to, limit) => get().filter(r => r.at >= from && r.at < to).reverse().slice(0, limit),
    csv: async (from, to, head) => csv(get(), from, to, head, 'ข้อมูลจำลอง: '),
  };
}
