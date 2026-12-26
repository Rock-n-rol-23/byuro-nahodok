/* Пассажир на сцене: «кукла» из одного спрайта. Тело и голова — два слоя одной картинки, голова двигается вокруг точки шеи.
 * Движения: дыхание, моргание, редкий наклон головы, кивок «да», покачивание «нет», приход и уход. Разметка — js/rig.js (tools/rig.py).
 * В спокойном режиме остаётся только смена выражения лица.
 */
import { RIG } from './rig.js?v=523606f';
import { CONFIG } from './config.js?v=523606f';
import { el, calm, art } from './ui.js?v=523606f';

const MOODS = ['wait', 'happy', 'angry'];
const pct = v => (v * 100).toFixed(2) + '%';
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const pic = (src, cls) => { const i = el('img', cls); i.src = src; i.alt = ''; i.draggable = false; i.decoding = 'async'; return i; };

export class Actor {
  constructor(who, index) {
    this.who = who; this.m = 'wait'; this.timer = 0; this.away = false; this.blinkAt = performance.now() + 900 + index * 520 + (who.length % 5) * 300;
    const root = this.root = el('div', 'figw'), br = this.br = el('div', 'fbr');
    br.style.animationDelay = `${-(index * 1.3 + (who.length % 5) * 0.45).toFixed(2)}s`;
    br.style.animationDuration = `${(3.9 + (who.length % 4) * 0.35).toFixed(2)}s`;
    this.figs = {}; this.heads = {}; this.lids = [];
    for (const m of MOODS) {
      const r = RIG[who] && RIG[who][m], fig = el('div', 'fig' + (m === 'wait' ? ' on' : '')), src = art(`p-${who}-${m}`);
      if (r) {
        fig.style.setProperty('--neck', pct(r.neck)); fig.style.setProperty('--px', pct(r.px));
        const hw = el('div', 'fhw');
        hw.appendChild(pic(src, 'fh'));
        if (m === 'wait') (r.eyes || []).forEach((e, k) => {
          const lid = el('i', 'lid');
          lid.style.cssText = `left:${pct(e[0])};top:${pct(e[1])};width:${pct(e[2] * 2)};height:${pct(e[3] * 2)};background:${r.lid[k] || r.lid[0]}`;
          hw.appendChild(lid); this.lids.push(lid);
        });
        fig.append(pic(src, 'fb'), hw); this.heads[m] = hw;
      } else fig.appendChild(pic(src, 'fa'));
      this.figs[m] = fig; br.appendChild(fig);
    }
    root.appendChild(br);
  }
  /* выражение лица: быстрая смена кадра; ms — через сколько вернуться к ожиданию */
  mood(m, ms) {
    clearTimeout(this.timer);
    this.m = m;
    for (const k of MOODS) this.figs[k].classList.toggle('on', k === m);
    if (ms) this.timer = setTimeout(() => this.mood('wait'), ms);
  }
  head(frames, ms) {
    const h = this.heads[this.m];
    if (!h || calm() || !h.animate) return;
    h.animate(frames, { duration: ms, easing: 'ease-in-out' });
  }
  /* «да»: два коротких кивка */
  nod() { this.head([{ transform: 'none' }, { transform: 'translateY(2.4%) rotate(2.5deg)', offset: 0.28 }, { transform: 'none', offset: 0.55 }, { transform: 'translateY(1.5%) rotate(1.5deg)', offset: 0.78 }, { transform: 'none' }], 420); }
  /* «нет»: голова из стороны в сторону */
  shake() { this.head([{ transform: 'none' }, { transform: 'translateX(-2.2%) rotate(-3deg)', offset: 0.2 }, { transform: 'translateX(2.2%) rotate(3deg)', offset: 0.5 }, { transform: 'translateX(-1.3%) rotate(-1.8deg)', offset: 0.78 }, { transform: 'none' }], 440); }
  /* слушает: лёгкий наклон головы */
  tilt(dir = 1) { this.head([{ transform: 'none' }, { transform: `rotate(${2.2 * dir}deg)`, offset: 0.35 }, { transform: `rotate(${2.2 * dir}deg)`, offset: 0.7 }, { transform: 'none' }], 1300); }
  blink() {
    if (this.m !== 'wait' || calm() || this.away) return;
    for (const l of this.lids) { l.classList.add('on'); setTimeout(() => l.classList.remove('on'), 115); }
  }
  /* приход: поднимается из-за стойки, покачиваясь на шаге */
  arrive(delay) {
    this.away = false;
    if (calm() || !this.root.animate) return this.root.animate && this.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay, fill: 'backwards' });
    this.root.animate([
      { transform: 'translateY(72%) rotate(-1.4deg)', opacity: 0 }, { opacity: 1, offset: 0.12 },
      { transform: 'translateY(40%) rotate(1.3deg)', offset: 0.36 }, { transform: 'translateY(15%) rotate(-1deg)', offset: 0.66 }, { transform: 'none' }
    ], { duration: CONFIG.arrive, delay, easing: EASE, fill: 'backwards' });
  }
  /* уход: с вещами, вниз за стойку */
  leave(delay = 0) {
    this.away = true;
    if (!this.root.animate) { this.root.style.opacity = 0; return; }
    const frames = calm() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none', opacity: 1 }, { transform: 'translateY(18%) rotate(1.2deg)', opacity: 1, offset: 0.35 }, { transform: 'translateY(42%) rotate(-1.2deg)', opacity: 1, offset: 0.68 }, { transform: 'translateY(78%)', opacity: 0 }];
    this.root.animate(frames, { duration: calm() ? 200 : 620, delay, easing: 'ease-in', fill: 'forwards' });
  }
}

/* жизнь в кадре: моргание по своим часам и редкий наклон головы у одного из пассажиров */
let idle = 0, cast = [];
export function setCast(actors) { cast = actors; }
export function startIdle() {
  if (idle) return;
  let nextTilt = performance.now() + 5200;
  idle = setInterval(() => {
    if (document.hidden || !cast.length) return;
    const now = performance.now();
    for (const a of cast) if (now >= a.blinkAt) { a.blink(); a.blinkAt = now + 2600 + Math.random() * 3600; if (Math.random() < 0.18) a.blinkAt = now + 260; }
    if (now >= nextTilt) { const free = cast.filter(a => a.m === 'wait' && !a.away); if (free.length) free[Math.floor(Math.random() * free.length)].tilt(Math.random() < 0.5 ? 1 : -1); nextTilt = now + 6500 + Math.random() * 4500; }
  }, 130);
}
export function stopIdle() { clearInterval(idle); idle = 0; cast = []; }
