// กราฟ SVG ขนาดเล็ก ทุกกราฟในหน้าใช้แกนเวลาและเส้นชี้ร่วมกัน เลื่อนที่กราฟไหนก็อ่านค่าได้ทุกกราฟ
import { h, clock, dayMonth, midnight, num, compass, DAY, TZ } from './app.js';

const all = new Set();
let cursor = null;                               // เวลาที่กำลังชี้ (วินาที) null = ไม่ได้ชี้
export function point(t) { cursor = t; for (const c of all) c.move(); }
document.addEventListener('pointerdown', e => { if (cursor != null && !e.target.closest('.chart')) point(null); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') point(null); });
let resizeAt = 0;
addEventListener('resize', () => { cancelAnimationFrame(resizeAt); resizeAt = requestAnimationFrame(() => { for (const c of all) c.draw(); }); });

function ticks(lo, hi, count) {                  // ขีดแกนตั้งเป็นเลขกลมๆ
  if (hi - lo < 1e-9) { hi += 1; lo -= lo >= 1 ? 1 : 0; }
  const raw = (hi - lo) / count, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].find(m => m * p >= raw * 0.999) * p;
  const a = Math.floor(lo / s + 1e-9) * s, out = [];
  for (let v = a; v < hi + s * 0.999; v += s) out.push(+v.toFixed(6));
  return out;
}
const short = v => Math.abs(v) >= 10000 ? num(v / 1000) + 'K' : num(v, Number.isInteger(v) ? 0 : 1);
const when = (t, step) => step >= DAY ? dayMonth(t) : `${dayMonth(t)} ${clock(t)}`;

/* spec: { title, unit, tag, d (ทศนิยม), kind: line | dots | bars, zero (แกนเริ่มที่ 0), least (แกนสูงอย่างน้อย), cap (ค่าสูงสุดที่เป็นไปได้), known (ใช้ตัดสินว่าข้อมูลขาด),
   series: [{ name, color, avg, lo, hi }], t0, step, until (เวลาที่ควรมีข้อมูลถึง), note, sim (ข้อมูลจำลอง) } */
export class Chart {
  constructor() {
    this.value = h('span', { class: 'at', 'aria-live': 'off' });
    this.title = h('figcaption');
    this.svg = h('svg:svg', { tabindex: 0, role: 'img' });
    this.table = h('details', { class: 'data' }, h('summary', {}, 'ดูเป็นตาราง'));
    this.note = h('p', { class: 'note', hidden: true });
    this.el = h('figure', { class: 'chart' }, this.title, this.svg, this.note, this.table);
    this.table.addEventListener('toggle', () => this.fill());
    const at = e => { const b = this.svg.getBoundingClientRect(); this.pick((e.clientX - b.left - this.L) / this.W); };
    this.svg.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) at(e); });
    this.svg.addEventListener('pointerdown', at);
    this.svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') point(null); });
    this.svg.addEventListener('keydown', e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d || !this.s) return;
      e.preventDefault();
      const i = cursor == null ? this.n - 1 : Math.floor((cursor - this.s.t0) / this.s.step) + d;
      point(this.s.t0 + (Math.max(0, Math.min(this.n - 1, i)) + 0.5) * this.s.step);
    });
    all.add(this);
  }
  pick(f) {
    if (!this.s) return;
    const i = Math.max(0, Math.min(this.n - 1, Math.floor(f * this.n)));
    point(this.s.t0 + (i + 0.5) * this.s.step);
  }
  set(spec) {
    this.s = spec;
    this.n = spec.series[0].avg.length;
    this.title.replaceChildren(h('span', { class: 'name' }, spec.title, spec.unit ? h('small', {}, spec.unit) : null,
      spec.tag ? h('span', { class: 'tag' }, spec.tag) : null, spec.sim ? h('span', { class: 'tag sim' }, 'ข้อมูลจำลอง') : null), this.value);
    if (spec.series.length > 1)
      this.title.append(h('span', { class: 'legend' }, spec.series.map(s => h('span', { class: s.color }, h('i'), s.name))));
    this.note.hidden = !spec.note;
    this.note.textContent = spec.note || '';
    this.draw();
    this.fill();
  }
  draw() {
    const s = this.s;
    if (!s || !this.el.isConnected) return;
    const w = Math.max(240, this.svg.clientWidth || this.el.clientWidth), H = 148, L = this.L = 38, W = this.W = w - L - 6, T = 8, B = 20, hh = H - T - B;
    const seen = s.series.flatMap(x => [...(x.lo || x.avg), ...(x.hi || x.avg)]).filter(v => v != null);
    this.svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    this.svg.setAttribute('height', H);
    this.svg.replaceChildren();
    this.mark = null;
    this.empty = !seen.length;
    const X = i => L + W * i / this.n, x0 = s.t0, span = this.n * s.step, g = (...k) => this.svg.append(...k);
    // ช่วงที่ไม่มีข้อมูล: แถบเทา เฉพาะเวลาที่ผ่านไปแล้ว
    const past = Math.min(this.n, Math.floor((s.until - x0) / s.step)), none = i => s.known ? s.known[i] == null : s.series.every(q => q.avg[i] == null);   // ลมสงบไม่มีทิศ ไม่นับว่าข้อมูลขาด
    for (let i = 0; i < past; i++) if (none(i)) {
      let j = i; while (j < past && none(j)) j++;
      g(h('svg:rect', { class: 'none', x: X(i).toFixed(1), y: T, width: Math.max(1, X(j) - X(i)).toFixed(1), height: hh }));
      i = j;
    }
    let scale;
    if (s.kind === 'dots') scale = [0, 90, 180, 270, 360];
    else {
      const top = seen.length ? Math.max(...seen) : 1, few = s.least || 1;
      let a = s.zero || !seen.length ? 0 : Math.min(...seen), b = s.zero && seen.length ? Math.max(top, few) : top;
      if (seen.length && !s.zero && b - a < few) {      // ค่าแทบไม่เปลี่ยน: ไม่ขยายแกนจนดูเหมือนแกว่งแรง
        b = Math.max(top, Math.min((a + b + few) / 2, s.cap ?? Infinity)); a = b - few;
      }
      scale = ticks(a, b, 3);
    }
    const lo = scale[0], hi = scale.at(-1), Y = this.Y = v => T + hh * (1 - (v - lo) / (hi - lo));
    for (const v of scale) {
      g(h('svg:line', { class: v === lo ? 'base' : 'grid', x1: L, x2: L + W, y1: Y(v), y2: Y(v) }));
      g(h('svg:text', { class: 'y', x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }, s.kind === 'dots' ? ['เหนือ', 'ออก', 'ใต้', 'ตก', 'เหนือ'][v / 90] : short(v)));
    }
    // ขีดเวลา: 24 ชม. ทุก 3-6 ชั่วโมง นอกนั้นตามวัน
    const every = span <= DAY ? (W > 520 ? 3 : 6) * 3600 : Math.ceil(span / DAY / (W > 520 ? 10 : 6)) * DAY;
    for (let t = midnight(x0); t <= x0 + span; t += every) {
      if (t < x0) continue;
      const x = L + W * (t - x0) / span, day = span > DAY || (t + TZ) % DAY === 0;
      if (span > DAY && t >= x0 + span) break;
      g(h('svg:line', { class: 'tick', x1: x, x2: x, y1: T + hh, y2: T + hh + 4 }));
      g(h('svg:text', { class: 'x', x: Math.min(x + (span > DAY ? 3 : 0), w - 14), y: H - 4, 'text-anchor': span > DAY ? 'start' : x < L + 12 ? 'start' : x > w - 16 ? 'end' : 'middle' },
        day ? (W < 420 && span > 8 * DAY ? dayMonth(t).split(' ')[0] : dayMonth(t)) : clock(t)));
    }
    if (this.empty) {
      g(h('svg:text', { class: 'nodata', x: L + W / 2, y: T + hh / 2 + 4, 'text-anchor': 'middle' }, 'ไม่มีข้อมูลในช่วงนี้'));
    } else if (s.kind === 'bars') {
      const bw = Math.min(24, W / this.n - 2), v = s.series[0].avg, most = Math.max(...v.filter(x => x != null));
      v.forEach((mm, i) => {
        if (!mm) return;
        const x = X(i + 0.5) - bw / 2, y = Y(mm), r = Math.min(4, bw / 2, T + hh - y), b = T + hh;
        g(h('svg:path', { class: 'bar ' + s.series[0].color, d: `M${x} ${b}V${y + r}q0 ${-r} ${r} ${-r}H${x + bw - r}q${r} 0 ${r} ${r}V${b}Z` }));
        if (mm === most) g(h('svg:text', { class: 'top', x: Math.max(L + 12, Math.min(w - 16, x + bw / 2)), y: y - 3 < T + 6 ? y + 13 : y - 3, 'text-anchor': 'middle' }, num(mm, 1)));
      });
    } else for (const q of s.series) {
      const mid = i => X(s.step >= 3600 ? i + 0.5 : i), runs = [];
      q.avg.forEach((v, i) => { if (v == null) return; const last = runs.at(-1); last && last.at(-1) === i - 1 ? last.push(i) : runs.push([i]); });
      for (const run of runs) {
        if (s.kind === 'dots') { for (const i of run) g(h('svg:circle', { class: 'dot ' + q.color, cx: mid(i).toFixed(1), cy: Y(q.avg[i]).toFixed(1), r: 1.8 })); continue; }
        if (q.lo && run.length > 1) g(h('svg:path', { class: 'band ' + q.color,
          d: 'M' + run.map(i => `${mid(i).toFixed(1)} ${Y(q.hi[i]).toFixed(1)}`).join('L') + 'L' + [...run].reverse().map(i => `${mid(i).toFixed(1)} ${Y(q.lo[i]).toFixed(1)}`).join('L') + 'Z' }));
        if (run.length === 1) g(h('svg:circle', { class: 'dot ' + q.color, cx: mid(run[0]), cy: Y(q.avg[run[0]]), r: 2.5 }));
        else g(h('svg:path', { class: 'line ' + q.color, d: 'M' + run.map(i => `${mid(i).toFixed(1)} ${Y(q.avg[i]).toFixed(1)}`).join('L') }));
      }
    }
    this.svg.setAttribute('aria-label', `กราฟ${s.title} ${dayMonth(x0)} ถึง ${dayMonth(x0 + span - 1)} ${this.sum()}`);
    this.move();
  }
  sum() {                                        // สรุปทั้งช่วง แสดงเมื่อไม่ได้ชี้
    const s = this.s, v = s.series[0], vals = a => a.filter(x => x != null);
    if (this.empty) return '';
    if (s.kind === 'bars') return `รวม ${num(vals(v.avg).reduce((a, b) => a + b, 0), 1)} mm`;
    if (s.kind === 'dots') return '';
    return s.series.map(q => (s.series.length > 1 ? q.name + ' ' : '') + `${num(Math.min(...vals(q.lo || q.avg)), s.d)}–${num(Math.max(...vals(q.hi || q.avg)), s.d)}`).join('  ');
  }
  read(i) {                                      // ค่าของช่องที่ i
    const s = this.s;
    return s.series.map(q => {
      const v = q.avg[i], who = s.series.length > 1 ? q.name + ' ' : '';
      if (v == null) return who + (s.known && s.known[i] != null ? 'ลมสงบ' : 'ไม่มีข้อมูล');
      if (s.kind === 'dots') return `${v}° ${compass(v)}`;
      return who + num(v, s.d) + (q.lo && q.hi[i] !== q.lo[i] ? ` (${num(q.lo[i], s.d)}–${num(q.hi[i], s.d)})` : '');
    }).join('  ');
  }
  move() {
    const s = this.s;
    if (!s) return;
    if (this.mark) { this.mark.remove(); this.mark = null; }
    const i = cursor == null ? -1 : Math.floor((cursor - s.t0) / s.step);
    if (i < 0 || i >= this.n) { this.value.replaceChildren(this.sum()); return; }
    this.value.replaceChildren(h('strong', {}, this.read(i)), ' ' + when(s.t0 + i * s.step, s.step));
    const x = this.L + this.W * (i + (s.step >= 3600 ? 0.5 : 0)) / this.n;
    this.mark = h('svg:g', {}, h('svg:line', { class: 'cross', x1: x, x2: x, y1: 8, y2: 128 }),
      s.kind === 'bars' ? null : s.series.filter(q => q.avg[i] != null).map(q => h('svg:circle', { class: 'pin ' + q.color, cx: x, cy: this.Y(q.avg[i]), r: 4 })));
    this.svg.append(this.mark);
  }
  fill() {                                       // ตารางค่าเดียวกับกราฟ สร้างเมื่อเปิดดูเท่านั้น
    const old = this.table.querySelector('.scroll');
    if (old) old.remove();
    const s = this.s;
    if (!this.table.open || !s) return;
    const band = s.series.some(q => q.lo), col = s.series.flatMap(q => [[q.name, i => q.avg[i]], ...(band ? [['ต่ำสุด', i => q.lo[i]], ['สูงสุด', i => q.hi[i]]] : [])]);
    const body = [];
    for (let i = this.n - 1; i >= 0; i--) {
      if (s.t0 + i * s.step > s.until) continue;
      body.push(h('tr', {}, h('th', { scope: 'row' }, when(s.t0 + i * s.step, s.step)), col.map(c => h('td', {}, num(c[1](i), s.d)))));
    }
    this.table.append(h('div', { class: 'scroll', tabindex: 0 }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'เวลา'), col.map(c => h('th', { scope: 'col' }, c[0])))), h('tbody', {}, body))));
  }
}
