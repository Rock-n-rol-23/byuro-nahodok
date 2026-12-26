/* Знаки примет и бирки вещей. Знак читается без текста; текст даёт нажатие на бирку пассажира. */
import { COLOR } from './strings.js?v=523606f';

export const HEX = { red: '#d8432b', blue: '#3f7fe0', yellow: '#f2c230', green: '#3fb27f' };
const INK = '#3b2416', PAPER = '#f7ecd4';
/* кружки на квитанции чуть темнее вещей, чтобы буква читалась: контраст буквы с кружком не ниже 4,5 */
const DOT = { red: '#cc3a22', blue: '#2f6bd0', yellow: '#f2c230', green: '#3fb27f' }, LETTER = { red: '#fff', blue: '#fff', yellow: INK, green: INK };

function star(cx, cy, R, r) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r : R;
    d += (i ? 'L' : 'M') + (cx + q * Math.cos(a)).toFixed(2) + ' ' + (cy + q * Math.sin(a)).toFixed(2);
  }
  return d + 'Z';
}
/* полумесяц: большая дуга и вырез, центр около (20,20) при s = 1 */
const moon = (cx, cy, s) => `M${cx + 3 * s} ${cy - 13 * s}A13.5 13.5 0 1 0 ${cx + 12.5 * s} ${cy + 6 * s}A10.5 10.5 0 0 1 ${cx + 3 * s} ${cy - 13 * s}Z`;
const glyph = (v, cx, cy, s) => `<path d="${v === 'star' ? star(cx, cy + s, 13 * s, 5.6 * s) : moon(cx - 2 * s, cy, s)}" fill="${INK}"/>`;
/* «нет»: одна и та же красная черта со светлой каймой на кружке цвета и на бирке */
const strike = `<path d="M7 33L33 7" stroke="${PAPER}" stroke-width="9.5" stroke-linecap="round"/><path d="M7 33L33 7" stroke="#b93a26" stroke-width="4.4" stroke-linecap="round"/>`;
/* перечёркнутый кружок: черта идёт под буквой, у буквы ободок цвета кружка — «нет» видно, а буква не закрыта */
const dot = (c, cx, cy, r, letter, struck) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${DOT[c]}" stroke="rgba(40,22,10,.55)" stroke-width="1.2"/>` + (struck ? strike : '') +
  (letter ? `<text x="${cx}" y="${cy + 5.2}" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" font-size="14.5" fill="${LETTER[c]}"${struck ? ` stroke="${DOT[c]}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"` : ''}>${COLOR[c].letter}</text>` : '');
const wedge = (c, a) => { const r = 14, x = t => (19 + r * Math.cos(t)).toFixed(2), y = t => (19 + r * Math.sin(t)).toFixed(2); return `<path d="M19 19L${x(a)} ${y(a)}A${r} ${r} 0 0 1 ${x(a + Math.PI / 2)} ${y(a + Math.PI / 2)}Z" fill="${DOT[c]}"/>`; };

/* капля: мокрая вещь */
const drop = (cx, cy, s, fill = '#3f8fe6') => `<path d="M${cx} ${cy - 13 * s}C${cx + 9 * s} ${cy - 2 * s} ${cx + 10 * s} ${cy + 3 * s} ${cx + 10 * s} ${cy + 5 * s}A${10 * s} ${10 * s} 0 0 1 ${cx - 10 * s} ${cy + 5 * s}C${cx - 10 * s} ${cy + 3 * s} ${cx - 9 * s} ${cy - 2 * s} ${cx} ${cy - 13 * s}Z" fill="${fill}" stroke="rgba(20,40,80,.7)" stroke-width="1.2"/><path d="M${cx - 5 * s} ${cy + 5 * s}a${5 * s} ${5 * s} 0 0 0 ${3.4 * s} ${4.6 * s}" stroke="rgba(255,255,255,.8)" stroke-width="${1.6 * s}" fill="none" stroke-linecap="round"/>`;
const badge = inner => `<circle cx="30" cy="30" r="9" fill="${INK}"/>${inner}`;
const NEQ = `<path d="M25.5 27.6h9M25.5 32.4h9M32.6 24.6l-5.2 10.8" stroke="${PAPER}" stroke-width="1.9" stroke-linecap="round" fill="none"/>`;
const EQ = `<path d="M25.5 27.6h9M25.5 32.4h9" stroke="${PAPER}" stroke-width="2.1" stroke-linecap="round" fill="none"/>`;
let uid = 0;

/* знак приметы; itemSrc(тип, цвет) — путь к картинке вещи; ctx.face(номер соседа) — { src, head } для портрета в примете о соседе */
export function signEl(c, itemSrc, ctx) {
  const el = document.createElement('span');
  el.className = 'sg sg-' + c.k;
  let body = '';
  switch (c.k) {
    case 'notLike': case 'like': {                         /* портрет соседа в кольце: кольцо из четырёх цветов — речь о цвете, бумажное с ярлыком — о бирках; ≠ или = в углу */
      const f = ctx && ctx.face ? ctx.face(c.who) : null, id = 'sgc' + (++uid);
      let pic = `<circle cx="17" cy="17" r="12.5" fill="#6d5a48"/>`;
      if (f) {
        const [hx, hy, hw, hh] = f.head, k = 29 / (hw * 448), w = 448 * k, h = 640 * k;
        pic = `<clipPath id="${id}"><circle cx="17" cy="17" r="12.5"/></clipPath><circle cx="17" cy="17" r="12.5" fill="#22304f"/><image href="${f.src}" x="${(17 - (hx + hw / 2) * w).toFixed(2)}" y="${(17 - (hy + hh * 0.56) * h).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" clip-path="url(#${id})" preserveAspectRatio="none"/>`;
      }
      const ring = c.attr === 'color'
        ? ['red', 'blue', 'green', 'yellow'].map((col, i) => { const a = -Math.PI / 2 + i * Math.PI / 2, r = 14.6, x = t => (17 + r * Math.cos(t)).toFixed(2), y = t => (17 + r * Math.sin(t)).toFixed(2); return `<path d="M${x(a)} ${y(a)}A${r} ${r} 0 0 1 ${x(a + Math.PI / 2)} ${y(a + Math.PI / 2)}" stroke="${DOT[col]}" stroke-width="4.2" fill="none"/>`; }).join('')
        : `<circle cx="17" cy="17" r="14.6" stroke="${INK}" stroke-width="2" fill="none"/><path d="M2 24h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H2Z" transform="translate(0 0)" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/><path d="${star(7.6, 31.4, 4.6, 2)}" fill="${INK}"/>`;
      body = pic + ring + badge(c.k === 'like' ? EQ : NEQ);
      break;
    }
    case 'xor': {                                          /* две вещи через черту: нужна одна из двух */
      for (const [t, cls] of [[c.a, 'xa'], [c.b, 'xb']]) { const img = document.createElement('img'); img.src = itemSrc(t, 'blue'); img.alt = ''; img.draggable = false; img.className = cls; el.appendChild(img); }
      const sv = document.createElement('i');
      sv.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 34L32 6" stroke="${PAPER}" stroke-width="6" stroke-linecap="round"/><path d="M8 34L32 6" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
      el.appendChild(sv);
      return el;
    }
    case 'wet': body = drop(20, 20, 1.15, c.v ? '#3f8fe6' : '#9fb3c8') + (c.v ? '' : strike); break;
    case 'countWet': body = drop(16, 17, 0.95) + badge(`<text x="30" y="35" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" font-size="14" fill="${PAPER}">${c.n}</text>`); break;
    case 'color': body = dot(c.v, 20, 20, 15, true); break;
    case 'noColor': body = dot(c.v, 20, 20, 15, true, true); break;
    case 'tag': body = glyph(c.v, 20, 20, 1.05); break;
    case 'noTag': body = glyph(c.v, 20, 20, 1.05) + strike; break;
    case 'count':
      body = glyph(c.v, 16, 17, 0.86) + `<circle cx="30" cy="30" r="9" fill="${INK}"/><text x="30" y="35" text-anchor="middle" font-family="Nunito,sans-serif" font-weight="800" font-size="14" fill="${PAPER}">${c.n}</text>`;
      break;
    case 'distinct':                                       /* круг из четырёх цветов и знак «≠»: цвета не повторяются */
      body = wedge('red', -Math.PI / 2) + wedge('blue', 0) + wedge('green', Math.PI / 2) + wedge('yellow', Math.PI) + `<circle cx="19" cy="19" r="14" fill="none" stroke="rgba(40,22,10,.55)" stroke-width="1.2"/>` +
        `<circle cx="30" cy="30" r="9" fill="${INK}"/><path d="M25.5 27.6h9M25.5 32.4h9M32.6 24.6l-5.2 10.8" stroke="${PAPER}" stroke-width="1.9" stroke-linecap="round" fill="none"/>`;
      break;
    case 'has': {
      const img = document.createElement('img');
      img.src = itemSrc(c.v, 'blue'); img.alt = ''; img.draggable = false;
      el.appendChild(img);
      return el;
    }
  }
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">${body}</svg>`;
  return el;
}

/* бирка на вещи: кремовый ярлык со звездой или луной */
export function tagBadge(v) {
  const el = document.createElement('span');
  el.className = 'tg';
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 4h22a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Z" fill="${PAPER}" stroke="rgba(40,22,10,.6)" stroke-width="1.6"/>${glyph(v, 20, 20, 0.92)}</svg>`;
  return el;
}

/* капли поверх мокрой вещи */
export function dropBadge() {
  const el = document.createElement('span');
  el.className = 'wt';
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">${drop(11, 15, 0.62)}${drop(27, 12, 0.5)}${drop(21, 29, 0.72)}</svg>`;
  return el;
}
/* буква цвета на вещи: для тех, кто плохо различает цвета (включается в настройках) */
export function letterBadge(c) {
  const el = document.createElement('span');
  el.className = 'lt';
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">${dot(c, 20, 20, 16, true)}</svg>`;
  return el;
}

/* циферблат: стрелки и красный сектор от минутной стрелки до полуночи */
export function clockSvg() {
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <path class="ck-red" d="" fill="rgba(216,67,43,.78)"/>
    <line class="ck-h" x1="50" y1="50" x2="50" y2="29" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>
    <line class="ck-m" x1="50" y1="50" x2="50" y2="19" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="50" cy="50" r="3.6" fill="${INK}"/></svg>`;
}
export function sectorPath(minutesLeft) {
  if (minutesLeft <= 0) return '';
  const a = (-minutesLeft * 6 - 90) * Math.PI / 180, R = 33;
  return `M50 50L${(50 + R * Math.cos(a)).toFixed(2)} ${(50 + R * Math.sin(a)).toFixed(2)}A${R} ${R} 0 0 1 50 ${50 - R}Z`;
}
