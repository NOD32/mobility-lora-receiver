// ส่วนกลางของทุกหน้า: ล็อกอิน, อ่านข้อมูลจาก Supabase, เวลาไทย, การตัดสินสถานะ
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// ---------- สร้างองค์ประกอบหน้าเว็บ (ข้อความใส่เป็นตัวอักษรล้วนเสมอ ไม่แปลเป็น HTML) ----------
const SVG = 'http://www.w3.org/2000/svg';
export function h(tag, attrs = {}, ...kids) {
  const svg = tag.startsWith('svg:');
  const el = svg ? document.createElementNS(SVG, tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class' && !svg) el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}
export const $ = id => document.getElementById(id);

// ---------- ค่าที่วัดได้ ----------
// d = ทศนิยม, id = เซนเซอร์ที่วัด, guess = หน่วยหรือชนิดยังไม่ยืนยันกับเซนเซอร์จริง
export const MEASURES = {
  temp:  { name: 'อุณหภูมิ', unit: '°C', d: 1, id: 1 },
  rh:    { name: 'ความชื้น', unit: '%RH', d: 1, id: 1 },
  pm25:  { name: 'ฝุ่น PM2.5', unit: 'µg/m³', d: 0, id: 1 },
  pm10:  { name: 'ฝุ่น PM10', unit: 'µg/m³', d: 0, id: 1 },
  noise: { name: 'เสียง', unit: 'dB', d: 1, id: 1 },
  lux:   { name: 'แสง', unit: 'lux', d: 0, id: 1 },
  kpa:   { name: 'ความกดอากาศ', unit: 'kPa', d: 1, id: 1 },
  wind:  { name: 'ความเร็วลม', unit: 'm/s', d: 1, id: 2, guess: true },
  dir:   { name: 'ทิศลม', unit: '°', d: 0, id: 3 },
  rain:  { name: 'ฝนสะสม', unit: 'mm', d: 2, id: 4 },
  gas7:  { name: 'ก๊าซ ID 7', unit: 'ค่าดิบ', d: 0, id: 7, guess: true },
  gas8:  { name: 'ก๊าซ ID 8', unit: 'ค่าดิบ', d: 0, id: 8, guess: true },
  gas9:  { name: 'ก๊าซ ID 9', unit: 'ค่าดิบ', d: 0, id: 9, guess: true },
};
export const SENSORS = [   // เรียงตามบิตของ sensors และลำดับใน ages
  [1, 'อากาศ ฝุ่น เสียง แสง'], [2, 'ความเร็วลม'], [3, 'ทิศลม'], [4, 'ฝน'], [7, 'ก๊าซ'], [8, 'ก๊าซ'], [9, 'ก๊าซ'],
];
export const HEAD_MODE = ['กำลังหาเซนเซอร์', 'ถามเซนเซอร์เอง', 'ฟังบอร์ดเดิมอย่างเดียว'];
const COMPASS = ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'];
export const compass = deg => COMPASS[Math.round(deg / 45) % 8];
export const num = (v, d = 0) => v == null ? '–' : (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function headMessage(msg) {
  if (!msg) return 'ไม่มีข้อความ';
  if (msg === 'OK') return 'อ่านได้ปกติ';
  if (msg === 'No reply') return 'ไม่มีคำตอบจากหัววัด';
  if (msg === 'Reading...') return 'กำลังอ่านครั้งแรก';
  if (msg === 'DTU 9600 OK') return 'DTU อยู่ในโหมดตั้งค่า กดปุ่ม Mode ที่ DTU จนไฟ M1/M0 ดับทั้งคู่';
  if (msg === 'DTU set failed') return 'ตั้งค่า DTU ไม่สำเร็จ บอร์ดจะลองใหม่เอง';
  if (msg.startsWith('Bad data')) return `ได้ข้อมูลแต่อ่านไม่ออก (${msg.slice(9)}) ตรวจ baud rate และสาย A/B`;
  if (msg.startsWith('Exception')) return `หัววัดตอบว่าคำสั่งผิด (${msg})`;
  return msg;
}

// ---------- เวลาไทย (UTC+7) ไม่ขึ้นกับเขตเวลาของเครื่องที่เปิดดู หน่วยเป็นวินาทีตั้งแต่ 1970 ----------
const MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const TZ = 7 * 3600, DAY = 86400;
const two = n => String(n).padStart(2, '0');
const th = t => new Date((t + TZ) * 1000);
export const clock = t => { const d = th(t); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
export const dayMonth = t => { const d = th(t); return `${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`; };
export const fullDay = t => `${dayMonth(t)} ${th(t).getUTCFullYear() + 543}`;
export const isoDay = t => th(t).toISOString().slice(0, 10);
export const midnight = t => Math.floor((t + TZ) / DAY) * DAY - TZ;
export const fromIsoDay = s => Date.parse(s + 'T00:00:00+07:00') / 1000;
export const epoch = v => typeof v === 'number' ? v : Date.parse(v) / 1000;
export const stamp = (t, now) => midnight(t) === midnight(now) ? `${clock(t)} น.` : `${dayMonth(t)} ${clock(t)} น.`;
export function ago(s) {
  if (s < 45) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} นาทีที่แล้ว`;
  if (s < DAY) return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`;
  return `${Math.floor(s / DAY)} วันที่แล้ว`;
}

// ---------- ตัดสินสถานะ ----------
export const SLOT = 300;                         // บอร์ดส่งทุก 5 นาที
const LATE = 3 * SLOT + 60;                      // ขาด 3 รอบ = ออฟไลน์
export const STALE = 60;                         // ค่าอายุเกิน 60 วินาทีตอนบอร์ดเก็บ = หัววัดไม่ตอบ
export function judge(d, now) {
  const last = d.last, seen = Math.max(d.seen || 0, last ? last.saved || last.at : 0);
  const s = { seen, board: 'none', head: 'unknown', sensors: SENSORS.map(() => 'unknown'), fresh: false, lost: [] };
  if (!seen) return { ...s, kind: 'empty' };
  if (now - seen > LATE) return { ...s, board: 'off', kind: 'board' };
  s.board = 'on';
  if (!last || now - last.at > LATE) return { ...s, head: 'wait', kind: 'wait' };
  if (last.age == null || last.age > STALE) return { ...s, head: 'off', kind: 'head' };
  s.fresh = true;
  s.head = 'on';
  if (last.sensors == null) return { ...s, kind: 'nostatus' };
  s.sensors = SENSORS.map((_, i) => last.sensors >> i & 1 ? 'on' : 'off');
  s.lost = SENSORS.filter((_, i) => s.sensors[i] === 'off').map(x => x[0]);
  return { ...s, kind: s.lost.length ? 'sensors' : 'ok' };
}
// ค่าหนึ่งตัว: ปัจจุบัน / ค่าเก่าพร้อมเวลาที่วัดได้ / ไม่มีข้อมูล
export function reading(d, state, key) {
  const last = d.last, was = d.was && d.was[key];
  if (state.fresh && last[key] != null) return { v: last[key], at: last.at, now: true };
  if (was) return { v: was[0], at: was[1], now: false };
  return { v: null, none: key === 'kpa' && state.fresh && last.temp != null };       // หัววัดรุ่นนี้ไม่มีเซนเซอร์
}

// ---------- ล็อกอิน (Supabase Auth) ----------
export const demoName = new URLSearchParams(location.search).get('demo');
export const configured = !!(SUPABASE_URL && SUPABASE_KEY);
const STORE = 'krabi-lora-session';
const load = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
let session = load();
function save(s) {
  session = s;
  try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch { /* โหมดส่วนตัว: จำเฉพาะหน้านี้ */ }
}
export const loggedIn = () => !!session;
export const who = () => session && session.email;

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function request(path, options = {}, bearer) {
  if (demoName != null) throw new Error('โหมดข้อมูลจำลองห้ามติดต่อฐานข้อมูลจริง');
  let r;
  try {
    r = await fetch(SUPABASE_URL + path, {
      ...options, cache: 'no-store', signal: AbortSignal.timeout(25000),
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(bearer && { Authorization: 'Bearer ' + bearer }) },
    });
  } catch { throw new ApiError(0, 'ติดต่อฐานข้อมูลไม่ได้'); }
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ไม่ใช่ JSON */ }
  if (!r.ok) throw new ApiError(r.status, (body && (body.msg || body.message || body.error_description)) || 'HTTP ' + r.status);
  return body;
}
const keep = (s, email) => save({ access: s.access_token, refresh: s.refresh_token, until: Date.now() / 1000 + s.expires_in, email,
  viewer: !!(s.user && s.user.app_metadata && s.user.app_metadata.viewer) });          // ฐานข้อมูลตรวจสิทธิ์เองอีกชั้น ตรงนี้ใช้เลือกข้อความเท่านั้น

export async function login(email, password) {
  const s = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
  keep(s, email);
}
export async function logout() {
  const s = session;
  save(null);
  if (s) await request('/auth/v1/logout?scope=local', { method: 'POST' }, s.access).catch(() => {});
}
let renewing = null;
async function token(force) {
  if (!session) throw new ApiError(401, 'ยังไม่ได้ล็อกอิน');
  if (!force && session.until - Date.now() / 1000 > 60) return session.access;
  const used = session.refresh, other = load();
  if (other && other.refresh !== used) { session = other; return token(); }           // แท็บอื่นต่ออายุให้แล้ว
  renewing ||= request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: used }) })
    .then(s => keep(s, session.email))
    .catch(e => { if (e.status >= 400 && e.status < 500) save(null); throw e.status ? new ApiError(401, 'หมดเวลาล็อกอิน') : e; })
    .finally(() => { renewing = null; });
  await renewing;
  return session.access;
}
async function call(path, options) {
  try { return await request(path, options, await token()); }
  catch (e) { if (e.status !== 401 || !session) throw e; }
  return request(path, options, await token(true));
}
const rpc = (name, args = {}) => call('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(args) });
const iso = t => new Date(t * 1000).toISOString();

// ---------- อ่านข้อมูล ----------
const live = {
  latest: () => rpc('latest'),
  history: (from, to, step, rain) => rpc('history', { p_from: iso(from), p_to: iso(to), p_step: step + ' seconds', p_rain: rain + ' seconds' }),
  rows: async (from, to, limit) => (await call(`/rest/v1/readings?select=*&at=gte.${iso(from)}&at=lt.${iso(to)}&order=at.desc&limit=${limit}`))
    .map(r => ({ ...r, at: epoch(r.at), saved: epoch(r.saved) })),
  csv: (from, to, head) => rpc('log_csv', { p_from: iso(from), p_to: iso(to), p_head: head }),
};
export const api = demoName != null ? (await import('./demo.js')).makeDemo(demoName) : live;

// ช่วงเวลาของกราฟ: ความกว้างช่องและช่วงรวมฝน (วินาที)
export const RANGES = {
  '24h': { name: '24 ชั่วโมง', step: 300, rain: 3600, span: n => { const to = Math.floor(n / 3600) * 3600 + 3600; return [to - DAY, to]; } },
  '7d':  { name: '7 วัน', step: 3600, rain: DAY, span: n => [midnight(n) - 6 * DAY, midnight(n) + DAY] },
  '30d': { name: '30 วัน', step: 3 * 3600, rain: DAY, span: n => [midnight(n) - 29 * DAY, midnight(n) + DAY] },
};

// ---------- กรอบหน้าเว็บที่ใช้ร่วมกัน ----------
export function chrome(page) {
  const q = demoName != null ? '?demo=' + encodeURIComponent(demoName) : '';
  const link = (href, name) => h('a', { href: href + q, 'aria-current': page === href ? 'page' : null }, name);
  $('nav').replaceChildren(link('index.html', 'ภาพรวม'), link('log.html', 'Log'));
  if (demoName != null) $('nav').append(h('a', { href: page }, 'ออกจากข้อมูลจำลอง'));
  else if (loggedIn()) $('nav').append(h('button', { type: 'button', onclick: async () => { await logout(); location.reload(); } }, 'ออกจากระบบ'));
  if (demoName != null) {
    const pick = h('select', { id: 'scene', onchange: e => { location.search = '?demo=' + encodeURIComponent(e.target.value); } },
      api.scenes.map(([k, name]) => h('option', { value: k, selected: k === api.scene }, name)));
    document.body.prepend(h('div', { class: 'demo', role: 'note' }, h('strong', {}, 'ข้อมูลจำลอง ไม่ใช่ค่าจริง'), h('label', { for: 'scene' }, 'สถานการณ์'), pick));
    document.title = 'ข้อมูลจำลอง: ' + document.title;
  }
}

// ลิงก์เชิญ (#invite=...): คนดูตั้งรหัสผ่านเอง ผ่าน Edge Function ชื่อ join
const invite = demoName == null && new URLSearchParams(location.hash.slice(1)).get('invite');
addEventListener('hashchange', () => { if (location.hash.startsWith('#invite=')) location.reload(); });      // เปิดลิงก์เชิญทับหน้าที่เปิดอยู่
const join = body => request('/functions/v1/join', { method: 'POST', body: JSON.stringify({ token: invite, ...body }) });
const leaveInvite = () => { history.replaceState(null, '', location.pathname); location.reload(); };
async function openInvite() {
  const dead = 'ลิงก์นี้ใช้ไปแล้วหรือเกิน 7 วัน ถ้าตั้งรหัสผ่านไว้แล้วให้เข้าสู่ระบบ ถ้ายังไม่ได้ตั้งหรือลืมรหัส ให้ผู้ดูแลส่งลิงก์ใหม่';
  const say = (title, text) => $('gate').replaceChildren(h('h2', {}, title), h('p', {}, text),
    h('p', {}, h('a', { href: location.pathname, onclick: e => { e.preventDefault(); leaveInvite(); } }, 'ไปหน้าเข้าสู่ระบบ')));
  $('gate').replaceChildren(h('h2', {}, 'กำลังเปิดลิงก์เชิญ'));
  let who;
  try { who = await join(); }
  catch (e) {
    if (e.status !== 410) return say('เปิดลิงก์เชิญไม่ได้', trouble(e));
    if (loggedIn() && session.viewer) return leaveInvite();      // ลิงก์ใช้ไปแล้ว แต่เครื่องนี้ล็อกอินอยู่: เข้าหน้าเว็บเลย
    return say('ลิงก์เชิญใช้ไม่ได้แล้ว', dead);
  }
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', value: who.email, readonly: true });
  const password = h('input', { type: 'password', id: 'password', autocomplete: 'new-password', required: true, minlength: 8 });
  const show = h('input', { type: 'checkbox', onchange: () => { password.type = show.checked ? 'text' : 'password'; } });
  const error = h('p', { class: 'error', role: 'alert' }), button = h('button', { class: 'main' }, 'ตั้งรหัสผ่านและดูข้อมูล');
  $('gate').replaceChildren(h('h2', {}, 'ตั้งรหัสผ่านเพื่อดูข้อมูล'),
    h('p', {}, 'คิดรหัสผ่านใหม่แล้วพิมพ์ในหน้านี้ได้เลย ไม่ต้องรออีเมล'),
    h('form', { onsubmit: async e => {
      e.preventDefault();
      button.disabled = true;
      error.textContent = '';
      try { await join({ password: password.value }); await login(who.email, password.value); leaveInvite(); }
      catch (x) {
        button.disabled = false;
        error.textContent = x.status === 410 ? dead : x.status === 422 ? 'รหัสผ่านต้องยาว 8 ตัวขึ้นไป ถ้ายาวมากให้สั้นลง' : trouble(x);
      }
    } }, h('label', { for: 'email' }, 'อีเมล'), email, h('label', { for: 'password' }, 'รหัสผ่านใหม่ (8 ตัวขึ้นไป)'), password,
    h('label', { class: 'check' }, show, 'แสดงรหัสผ่าน'), error, button));
}

// ยังไม่ล็อกอิน: แสดงหน้าล็อกอินแทนเนื้อหา คืน true ถ้าดูข้อมูลได้แล้ว
export function gate(message) {
  const open = demoName != null || (configured && !invite && loggedIn() && session.viewer);
  $('main').hidden = !open;
  $('gate').hidden = open;
  if (open) return true;
  const demo = h('a', { href: '?demo=ok' }, 'ดูตัวอย่างด้วยข้อมูลจำลอง');
  if (!configured) {
    $('gate').replaceChildren(h('h2', {}, 'เว็บยังไม่ได้ต่อกับฐานข้อมูล'),
      h('p', {}, 'ใส่ Supabase URL และ publishable key ในไฟล์ config.js ก่อน หน้านี้จึงจะเปิดให้ล็อกอิน'), h('p', {}, demo));
    return false;
  }
  if (invite) { openInvite(); return false; }
  if (loggedIn()) {
    $('gate').replaceChildren(h('h2', {}, 'บัญชีนี้ยังดูข้อมูลไม่ได้'), h('p', {}, `${who()} ยังไม่ได้รับเชิญ ให้ผู้ดูแลส่งลิงก์เชิญให้ก่อน`), h('p', {}, demo));
    return false;
  }
  const error = h('p', { class: 'error', role: 'alert' }, message || '');
  const email = h('input', { type: 'email', name: 'email', id: 'email', autocomplete: 'username', required: true });
  const password = h('input', { type: 'password', name: 'password', id: 'password', autocomplete: 'current-password', required: true });
  const button = h('button', { class: 'main' }, 'เข้าสู่ระบบ');
  $('gate').replaceChildren(h('h2', {}, 'เข้าสู่ระบบเพื่อดูข้อมูล'),
    h('form', { onsubmit: async e => {
      e.preventDefault();
      button.disabled = true;
      error.textContent = '';
      try { await login(email.value.trim(), password.value); location.reload(); }
      catch (x) {
        button.disabled = false;
        error.textContent = x.status === 400 ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
          : x.status === 429 ? 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่' : trouble(x);
      }
    } }, h('label', { for: 'email' }, 'อีเมล'), email, h('label', { for: 'password' }, 'รหัสผ่าน'), password, error, button),
    h('p', {}, 'ยังไม่มีบัญชีหรือลืมรหัสผ่าน ให้ผู้ดูแลส่งลิงก์เชิญให้'), h('p', {}, demo));
  return false;
}
export const trouble = e => e.status === 0
  ? 'ติดต่อฐานข้อมูลไม่ได้ ตรวจอินเทอร์เน็ตของเครื่องนี้ ถ้าใช้เว็บอื่นได้ปกติ โปรเจค Supabase อาจถูกพักเพราะไม่มีข้อมูลเข้านาน ผู้ดูแลเปิดได้ที่ supabase.com/dashboard'
  : e.status === 540 ? 'โปรเจค Supabase ถูกพักอยู่ ผู้ดูแลเปิดได้ที่ supabase.com/dashboard' : `ฐานข้อมูลตอบว่าผิดพลาด: ${e.message}`;
