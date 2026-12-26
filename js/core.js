/* Бюро находок: правила без экрана. Один источник для игры, генератора дел и тестов.
 * Вещь: { t тип, c цвет, g бирка (star | moon | null), w мокрая }.
 * Примета: { k вид, ... }. Дело: { people: [{ who, n, clues }], items, sol, liar, mod }.
 */
export const TYPES = ['suitcase', 'camera', 'umbrella', 'guitar', 'hat', 'teapot', 'book', 'clock'];
export const COLORS = ['red', 'blue', 'yellow', 'green'];
export const TAGS = ['star', 'moon'];
const TCH = 'SCUGHTBK', CCH = 'rbyg', GCH = 'sm';

/* номер приметы из ТЗ: по нему ступень разрешает приметы; 11 и 12 — приметы 1/3/5 и 6 на каплях */
export const KIND_NO = { color: 1, tag: 2, noColor: 3, has: 4, noTag: 5, count: 6, distinct: 7, notLike: 8, like: 9, xor: 10, wet: 11, countWet: 12 };
/* приметы, которые видно по одной вещи: только они отсекают вещь «поштучно» */
export const SINGLE = new Set(['color', 'tag', 'noColor', 'noTag', 'wet']);

export function encItem(it) { return TCH[TYPES.indexOf(it.t)] + CCH[COLORS.indexOf(it.c)] + (it.g ? GCH[TAGS.indexOf(it.g)] : 'n') + (it.w ? 'w' : ''); }
export function decItem(s) { return { t: TYPES[TCH.indexOf(s[0])], c: COLORS[CCH.indexOf(s[1])], g: s[2] === 'n' ? null : TAGS[GCH.indexOf(s[2])], w: s[3] === 'w' }; }

export function encClue(c) {
  switch (c.k) {
    case 'count': return [c.k, c.v, c.n];
    case 'distinct': return [c.k];
    case 'notLike': case 'like': return [c.k, c.who, c.attr];
    case 'xor': return [c.k, c.a, c.b];
    case 'wet': return [c.k, c.v ? 1 : 0];
    case 'countWet': return [c.k, c.n];
    default: return [c.k, c.v];
  }
}
export function decClue(a) {
  const k = a[0];
  switch (k) {
    case 'count': return { k, v: a[1], n: a[2] };
    case 'distinct': return { k };
    case 'notLike': case 'like': return { k, who: a[1], attr: a[2] };
    case 'xor': return { k, a: a[1], b: a[2] };
    case 'wet': return { k, v: !!a[1] };
    case 'countWet': return { k, n: a[1] };
    default: return { k, v: a[1] };
  }
}
export function encodeCase(cs) {
  const r = { p: cs.people.map(p => [p.who, p.n, p.clues.map(encClue)]), i: cs.items.map(encItem), s: cs.sol, v: Math.round(cs.lvl * 100) / 100, seed: cs.seed };
  if (cs.mod === 'liar') { r.m = 'liar'; r.l = cs.liar; }
  if (cs.intro) r.k = cs.intro;
  return r;
}
export function decodeCase(r) {
  return { people: r.p.map(p => ({ who: p[0], n: p[1], clues: p[2].map(decClue) })), items: r.i.map(decItem), sol: r.s, lvl: r.v, seed: r.seed, mod: r.m || null, liar: r.m === 'liar' ? r.l : -1, intro: r.k || null };
}

/* поштучная проверка: запрещает ли примета эту вещь саму по себе */
export function forbids(cl, it) {
  switch (cl.k) {
    case 'color': return it.c !== cl.v;
    case 'tag': return it.g !== cl.v;
    case 'noColor': return it.c === cl.v;
    case 'noTag': return it.g === cl.v;
    case 'wet': return !!it.w !== cl.v;
  }
  return false;
}
const setOf = (its, f) => { const s = new Set(); for (const i of its) s.add(f(i)); return s; };
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
const attrOf = attr => (attr === 'color' ? i => i.c : i => i.g || 'none');

/* верна ли примета для полной раздачи; hands[p] — вещи пассажира p */
export function holds(cl, p, hands) {
  const its = hands[p];
  switch (cl.k) {
    case 'has': return its.some(i => i.t === cl.v);
    case 'count': return its.filter(i => i.g === cl.v).length === cl.n;
    case 'distinct': return setOf(its, i => i.c).size === its.length;
    case 'notLike': {
      const f = attrOf(cl.attr), a = setOf(its, f), b = setOf(hands[cl.who], f);
      if (cl.attr === 'tag') { a.delete('none'); b.delete('none'); }
      return [...a].every(x => !b.has(x));
    }
    case 'like': { const f = attrOf(cl.attr); return sameSet(setOf(its, f), setOf(hands[cl.who], f)); }
    case 'xor': return its.some(i => i.t === cl.a) !== its.some(i => i.t === cl.b);
    case 'countWet': return its.filter(i => i.w).length === cl.n;
    default: return !its.some(i => forbids(cl, i));
  }
}
export function handsOf(cs, owner) {
  const hands = cs.people.map(() => []);
  owner.forEach((p, i) => { if (p >= 0) hands[p].push(cs.items[i]); });
  return hands;
}
/* сверка: что скажет каждый пассажир о полной раздаче. Лжец недоволен ровно тогда, когда его слова сбылись */
export function verdict(cs, hands) {
  return cs.people.map((p, pi) => {
    const broken = p.clues.filter(cl => !holds(cl, pi, hands));
    if (cs.mod === 'liar' && cs.liar === pi) return { ok: broken.length > 0, broken: [], liar: true };
    return { ok: broken.length === 0, broken, liar: false };
  });
}
const sumSlots = cs => cs.people.reduce((a, p) => a + p.n, 0);

/* все решения: owner[i] — номер пассажира или -1 для вещи без хозяина; в деле с лжецом перебирается и лжец */
export function solve(cs, opt = {}) {
  const limit = opt.limit || Infinity, P = cs.people.length, N = cs.items.length, extras = N - sumSlots(cs), out = [];
  const liars = cs.mod === 'liar' ? cs.people.map((_, i) => i) : [-1];
  for (const L of liars) {
    const allow = cs.items.map(it => cs.people.map((p, pi) => pi === L || !p.clues.some(c => forbids(c, it))));
    const owner = new Array(N).fill(-1), left = cs.people.map(p => p.n), hands = cs.people.map(() => []);
    let leftX = extras;
    /* групповые приметы пассажира проверяются сразу, как заполнен его последний слот */
    const selfOk = pi => cs.people[pi].clues.every(c => c.who !== undefined || holds(c, pi, hands));
    (function go(i) {
      if (out.length >= limit) return;
      if (i === N) {
        for (let pi = 0; pi < P; pi++) {
          const all = cs.people[pi].clues.every(c => holds(c, pi, hands));
          if (pi === L ? all : !all) return;
        }
        out.push({ owner: owner.slice(), liar: L });
        return;
      }
      const it = cs.items[i];
      if (leftX) { leftX--; owner[i] = -1; go(i + 1); leftX++; }
      for (let p = 0; p < P; p++) {
        if (!left[p] || !allow[i][p]) continue;
        left[p]--; hands[p].push(it); owner[i] = p;
        if (left[p] || p === L || selfOk(p)) go(i + 1);
        hands[p].pop(); left[p]++;
      }
      owner[i] = -1;
    })(0);
  }
  return out;
}

/* сколько раздач проходит поштучную проверку; уровень дела — log2 этого числа */
export function feasibleCount(cs) {
  const P = cs.people.length, N = cs.items.length, extras = N - sumSlots(cs);
  const liars = cs.mod === 'liar' ? cs.people.map((_, i) => i) : [-1];
  let total = 0;
  for (const L of liars) {
    const start = cs.people.reduce((k, p, pi) => k + p.n * 8 ** pi, 0) + extras * 8 ** P;   /* основание 8: до 7 слотов или лишних вещей */
    let states = new Map([[start, 1]]);
    for (const it of cs.items) {
      const next = new Map();
      for (const [key, cnt] of states) {
        for (let p = 0; p <= P; p++) {
          const unit = 8 ** p;
          if (Math.floor(key / unit) % 8 === 0) continue;
          if (p < P && p !== L && cs.people[p].clues.some(c => forbids(c, it))) continue;
          next.set(key - unit, (next.get(key - unit) || 0) + cnt);
        }
      }
      states = next;
    }
    total += states.get(0) || 0;
  }
  return total;
}
export const level = cs => Math.log2(Math.max(1, feasibleCount(cs)));

/* свой ГПСЧ: один seed даёт одно и то же дело на любом устройстве */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* звёзды за дело: 3 — сверка с первого раза без платных подсказок; 2 — одна неудача или одна платная подсказка; 1 — остальное */
export function starsFor(fails, paidHints) {
  if (fails === 0 && paidHints === 0) return 3;
  if (fails + paidHints === 1) return 2;
  return 1;
}

/* номер ночной смены и её дела: считается от даты по местному времени устройства */
export function dayNumber(date, epoch) {
  const a = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()), b = Date.UTC(epoch[0], epoch[1] - 1, epoch[2]);
  return Math.round((a - b) / 86400000);
}
export function dailyIndex(day, perDay, total) { const days = Math.floor(total / perDay); return (((day % days) + days) % days) * perDay; }
export function dayKey(date) { return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate(); }
