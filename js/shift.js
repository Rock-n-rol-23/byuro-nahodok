/* «Бюро находок» — экран смены. Смена — пять дел подряд и три минуты до полуночи.
 * Дела 1–3 учат: пассажир сразу возвращает чужую вещь, минуты не тратятся. Дальше — сверка по кнопке «Закрыть окошко»:
 * пассажиры проверяют своё по очереди, недовольный называет нарушенную примету, неудачная сверка стоит минуту.
 */
import { decodeCase, decItem, encItem, forbids, verdict, starsFor, SINGLE, dailyIndex } from './core.js?v=523606f';
import { layout, cssVars } from './layout.js?v=523606f';
import { CONFIG, DEBUG, clock } from './config.js?v=523606f';
import { SAVE, save } from './storage.js?v=523606f';
import { platform } from './platform.js?v=523606f';
import { T, WHO, INTRO, clueText, itemName, itemLabel } from './strings.js?v=523606f';
import { SHIFTS, LINES, EVIDENCE, outcome } from './story.js?v=523606f';
import { signEl, tagBadge, dropBadge, letterBadge, clockSvg, sectorPath } from './signs.js?v=523606f';
import { play, unlock } from './audio.js?v=523606f';
import { RIG } from './rig.js?v=523606f';
import { Actor, setCast, startIdle, stopIdle } from './actors.js?v=523606f';
import * as M from './meta.js?v=523606f';
import { $, el, wait, esc, ask, openVeil, closeVeil, veilOpen, toast, calm, itemSrc, art, starStr, starsRow, preload, settingsSheet } from './ui.js?v=523606f';

const S = {
  active: false, kind: null, shift: null, cases: [], nums: [], ci: 0, cs: null, owner: new Map(), people: [], items: new Map(), cells: [],
  sel: null, busy: true, closed: false, fails: 0, caseFails: 0, caseChecks: 0, paid: 0, hints: 0, checksUsed: 0, bonus: 0, pins: [], minuteUsed: false,
  stars: [], log: [], left: [], first: true, tutorial: false, pick: null, shape: { P: 3, slots: 2, clues: 2, cap: 9 }, max: null, L: null, epoch: 0, coach: '', t0: 0
};
let DATA = null, daily = null, onExit = () => {};
const track = (e, p) => platform.track(e, p);
const sum = a => a.reduce((x, y) => x + y, 0);
const caseId = () => (S.kind === 'night' ? `n${S.shift.n}.${S.ci + 1}` : String(S.nums[S.ci]));
const runKey = kind => (kind === 'night' ? 'nrun' : 'run');
const lostNow = () => S.fails + (S.minuteUsed ? 1 : 0);          /* «ещё минута» возвращает одну из трёх: потеряно на одну больше, чем показывают часы */
/* время дела считается по часам страницы и не идёт, пока игра на паузе: реклама, скрытая вкладка */
const tick = () => performance.now();
const secs = () => Math.round(((heldAt || tick()) - S.t0) / 1000);
let heldAt = 0;
export function holdTime(on) {
  if (on) { if (!heldAt) heldAt = tick(); return; }
  if (heldAt) { S.t0 += tick() - heldAt; heldAt = 0; }
}
/* ролик за награду: true — досмотрен; «не досмотрен» говорим только если показ был */
async function watch(point) { const r = await platform.showRewarded(point); if (r === false) toast(T.adFailed); return r === true; }
const handsNow = () => S.people.map(q => q.hand.map(x => x.it));

export const dailyReady = () => !!daily;
export async function loadDaily() {
  if (!daily) { const r = await fetch('data/cases-daily.json?v=523606f'); if (!r.ok) throw new Error('cases-daily ' + r.status); daily = await r.json(); }
  return daily;
}

/* ───── раскладка ───── */
export function relayout() {
  const app = $('app'), box = getComputedStyle(app), px = k => parseFloat(box[k]) || 0;
  /* вырез экрана и полоса «домой»: поля приходят из env(safe-area-inset-*) и вычитаются до расчёта */
  const W = innerWidth - px('paddingLeft') - px('paddingRight'), H = innerHeight - px('paddingTop') - px('paddingBottom'), L = S.L = layout(W, H, S.shape);
  for (const [k, v] of Object.entries(cssVars(L))) app.style.setProperty(k, v);
  /* арт перрона 9:16 «покрывает» сцену; слои неба, поезда и перрона лежат в его координатах */
  const aw = Math.max(L.left, L.scene * 0.5625), ah = aw / 0.5625;
  app.style.setProperty('--art-w', aw + 'px'); app.style.setProperty('--art-h', ah + 'px');
  app.style.setProperty('--art-x', (L.left - aw) / 2 + 'px'); app.style.setProperty('--art-y', (L.scene - ah) * 0.45 + 'px');
  app.toggleAttribute('data-wide', L.wide);
  app.toggleAttribute('data-short', L.fh < 520);
  app.toggleAttribute('data-framed', W > L.fw + 40 && H > L.fh + 40);
  if (!S.active) return L;
  ensureCells(Math.max(L.cols * L.rows, 1 + Math.max(-1, ...[...S.items.values()].map(i => i.cell))), true);
  placeSay(); placeNote(); fitStatus();
  return L;
}
/* ячеек не меньше n; лишние пустые с конца убирает только раскладка (trim) */
function ensureCells(n, trim) {
  const rack = $('rack');
  while (S.cells.length < n) { const c = el('div', 'cell'); rack.appendChild(c); S.cells.push(c); }
  while (trim && S.cells.length > n && !S.cells[S.cells.length - 1].firstChild) S.cells.pop().remove();
}

/* перелёт вещи в новое место: старое и новое положение измеряются, движение одно; в слот вещь садится с лёгким отскоком */
function fly(node, parent, bounce) {
  const a = node.getBoundingClientRect(), focused = document.activeElement === node;
  node.style.transform = '';
  if (node.parentNode !== parent) { parent.appendChild(node); if (focused) node.focus({ preventScroll: true }); }
  const b = node.getBoundingClientRect();
  if (!a.width || !b.width || calm() || !node.animate) return;
  const dx = a.left - b.left, dy = a.top - b.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(a.width - b.width) < 1) return;
  node.classList.add('fly');
  const an = node.animate([{ transform: `translate(${dx}px,${dy}px) scale(${a.width / b.width})` }, { transform: 'none' }], { duration: 250, easing: bounce ? 'cubic-bezier(.3,1.35,.5,1)' : 'cubic-bezier(.2,.8,.2,1)' });
  an.onfinish = an.oncancel = () => node.classList.remove('fly');
}

/* ───── вещи ───── */
function makeItem(it) {
  const code = encItem(it), b = el('button', 'it'), w = el('span', 'iw'), img = el('img');
  b.type = 'button'; b.dataset.code = code;
  b.setAttribute('aria-label', itemLabel(it));
  img.src = itemSrc(it.t, it.c); img.alt = ''; img.draggable = false;
  w.appendChild(img);
  if (it.w) w.appendChild(dropBadge());
  if (it.g) w.appendChild(tagBadge(it.g));
  w.appendChild(letterBadge(it.c));
  b.appendChild(w);
  return { code, it, el: b, at: 'shelf', cell: -1, holder: -1, pinned: false };
}
function select(item) { deselect(); S.sel = item; item.el.classList.add('sel'); $('app').classList.add('holding'); play('take'); }
function deselect() { if (S.sel) S.sel.el.classList.remove('sel'); S.sel = null; $('app').classList.remove('holding'); }
function detach(item) { const p = S.people[item.holder]; if (p) p.hand.splice(p.hand.indexOf(item), 1); item.at = 'shelf'; item.holder = -1; }
function home(item) { if (item.at === 'hand') detach(item); fly(item.el, S.cells[item.cell]); }
function place(item, p) {
  item.at = 'hand'; item.holder = p.i; p.hand.push(item);
  fly(item.el, p.slotEls.find(s => !s.firstChild), true);
  play('put');
}

/* ───── пассажиры ───── */
function renderCase() {
  const people = $('people'), counter = $('counter');
  people.textContent = ''; counter.textContent = '';
  const face = i => { const who = S.cs.people[i].who, r = RIG[who] && RIG[who].wait; return r ? { src: art(`p-${who}-wait`), head: r.head } : null; };
  S.people = S.cs.people.map((p, i) => {
    const col = el('div', 'pcol'), actor = new Actor(p.who, i);
    col.dataset.p = i; col.appendChild(actor.root); people.appendChild(col);
    const cc = el('div', 'ccol in'), ticket = el('button', 'ticket'), slots = el('div', 'slots'), slotEls = [];
    cc.dataset.p = i; ticket.type = 'button';
    ticket.setAttribute('aria-label', `${WHO[p.who].name}. ${p.clues.map(c => clueText(c, p.n, S.cs.people)).join(' ')}`);
    const signs = p.clues.map(c => { const s = signEl(c, itemSrc, { face }); ticket.appendChild(s); return s; });
    for (let k = 0; k < p.n; k++) { const s = el('div', 'slot'); slots.appendChild(s); slotEls.push(s); }
    cc.append(ticket, slots); counter.appendChild(cc);
    return { i, who: p.who, n: p.n, clues: p.clues, hand: [], done: false, col, cc, actor, signs, slotEls, said: 0 };
  });
  setCast(S.people.map(p => p.actor));
}
let sayTimer = 0;
function say(p, text, ms) {
  const b = $('say');
  clearTimeout(sayTimer);
  b.innerHTML = `<b>${WHO[p.who].name}</b>${esc(text)}`;
  b.dataset.p = p.i; b.classList.add('on');
  placeSay();
  sayTimer = setTimeout(() => b.classList.remove('on'), Math.min(CONFIG.speechMax, ms || 1500 + text.length * 38));   /* текст на экране не дольше трёх секунд */
}
function placeSay() {
  const b = $('say'), p = S.people[+b.dataset.p];
  if (!b.classList.contains('on') || !p) return;
  const sc = $('scene').getBoundingClientRect(), c = p.col.getBoundingClientRect();
  /* реплика не закрывает лиц: её верх не выше самого низкого подбородка. Не помещается — шире, потом в одну строку с именем и мельче */
  let chin = 0;
  for (const q of S.people) { const r = RIG[q.who] && RIG[q.who].wait, h = q.actor.root.offsetHeight; if (r && h) chin = Math.max(chin, sc.height - h + (r.face[1] + r.face[3]) * h); }
  const room = sc.height - 7 - 9 - chin;
  b.style.maxWidth = ''; b.style.fontSize = ''; b.classList.remove('tight');
  if (b.offsetHeight > room) b.style.maxWidth = sc.width - 12 + 'px';
  if (b.offsetHeight > room) b.classList.add('tight');
  for (let k = 0.94; b.offsetHeight > room && k >= 0.7; k -= 0.04) b.style.fontSize = `max(11px, calc(var(--font) * ${k.toFixed(2)}))`;
  const w = b.offsetWidth;
  const cx = c.left + c.width / 2 - sc.left, x = Math.max(8, Math.min(sc.width - w - 8, cx - w / 2));
  b.style.left = x + 'px';
  b.style.setProperty('--tail', Math.max(16, Math.min(w - 16, cx - x)) + 'px');
}
const hush = () => { clearTimeout(sayTimer); $('say').classList.remove('on'); };
/* записка «Сегодня кто-то врёт» висит между табличкой смены и часами и не наезжает ни на то, ни на другое */
function placeNote() {
  const n = $('note');
  if (n.hidden) return;
  const sc = $('scene').getBoundingClientRect(), a = $('plate').getBoundingClientRect().right - sc.left, b = $('clock').getBoundingClientRect().left - sc.left;
  n.style.fontSize = '';
  for (let k = 0.8; n.offsetWidth > b - a - 10 && k >= 0.56; k -= 0.04) n.style.fontSize = `max(9.5px, calc(var(--font) * ${k.toFixed(2)}))`;
  n.style.left = Math.round((a + b) / 2) + 'px';
}
function flag(p, clue) {
  const s = p.signs[p.clues.indexOf(clue)];
  if (!s) return;
  s.classList.remove('flag'); void s.offsetWidth; s.classList.add('flag');
}
/* подсказка первой ступени: примета словами, бесплатно, по нажатию на пассажира или его квитанцию */
function speak(p) {
  if (p.done) return;
  const c = p.clues[p.said++ % p.clues.length];
  flag(p, c); p.actor.tilt(p.i % 2 ? -1 : 1); say(p, clueText(c, p.n, S.cs.people));
  track('hint_used', { step: 1, paid: false });
}

/* ───── ход: отдать вещь ───── */
function give(item, p) {
  deselect();
  const from = item.at === 'hand' ? S.people[item.holder] : null;
  const stay = () => { fly(item.el, item.el.parentNode); refresh(); };       /* вещь остаётся там, где была */
  if (S.busy || !p || p.done || item.at === 'gone' || item.pinned || from === p) return stay();
  if (p.hand.length >= p.n) return stay();
  if (S.tutorial && S.owner.get(item.code) !== p.i) {     /* обучение: чужую вещь пассажир возвращает сразу, минута не тратится */
    const bad = p.clues.find(c => SINGLE.has(c.k) && forbids(c, item.it));
    p.actor.mood('angry', 1100); p.actor.shake(); play('deny');
    if (bad) flag(p, bad);
    say(p, bad ? `${T.notMine} ${clueText(bad, p.n, S.cs.people)}` : T.notMine);
    return stay();
  }
  if (from) detach(item);
  place(item, p);
  refresh();
  if (S.tutorial && S.people.every(q => q.hand.length === q.n)) tutorialDone();
}
async function tutorialDone() {
  S.busy = true; deselect(); hush();
  const ep = S.epoch;
  for (const p of S.people) {
    await wait(Math.round(CONFIG.checkStep * 0.7)); if (ep !== S.epoch) return;
    p.actor.mood('happy'); p.actor.nod(); play('nod');
  }
  success(ep);          /* события check здесь нет: в обучении кнопки «Закрыть окошко» нет, сверок не было */
}

/* ───── сверка: «Закрыть окошко» ───── */
async function check() {
  if (S.busy || S.tutorial || !S.active) return;
  if (S.people.some(p => p.hand.length !== p.n)) return refresh();          /* сверка только когда заполнены все слоты */
  S.busy = true; S.pick = null; S.caseChecks++; deselect(); hush(); refresh();
  const ep = S.epoch, v = verdict(S.cs, handsNow()), bad = v.filter(r => !r.ok).length;
  track('check', { case: caseId(), attempt: S.caseChecks, result: bad ? 'fail' : 'ok', unhappy: bad, seconds: secs() });
  if (bad) { S.fails++; S.caseFails++; }          /* минута списана в момент нажатия: выход из смены или перезагрузка посреди ответов её не вернут */
  saveRun();
  for (const p of S.people) {
    await wait(CONFIG.checkStep); if (ep !== S.epoch) return;
    const r = v[p.i];
    if (r.ok) { p.actor.mood('happy'); p.actor.nod(); play('nod'); continue; }
    p.actor.mood('angry'); p.actor.shake(); play('deny');
    if (r.broken.length) { flag(p, r.broken[0]); say(p, `${T.notRight} ${clueText(r.broken[0], p.n, S.cs.people)}`, CONFIG.sayFail + 500); }
    else say(p, T.liarDodge, CONFIG.sayFail + 500);            /* лжец недоволен, но приметы не называет */
    await wait(CONFIG.sayFail); if (ep !== S.epoch) return;
  }
  if (!bad) return success(ep);
  updateClock(true);
  setTimeout(() => play('tick'), 260);
  await wait(Math.round(CONFIG.leave * 0.9)); if (ep !== S.epoch) return;
  if (S.fails >= CONFIG.minutes) return trainGone(ep);
  for (const p of S.people) p.actor.mood('wait');
  S.busy = false; refresh();
}
/* все довольны: штамп «Выдано», пассажиры уходят с вещами */
async function success(ep) {
  S.closed = true;
  for (const p of S.people) {
    p.done = true; p.cc.classList.add('done'); p.cc.appendChild(el('div', 'given', T.given));
    for (const x of p.hand) { x.at = 'gone'; S.items.delete(x.code); }
  }
  play('stamp'); refresh();
  const liar = S.cs.mod === 'liar' && S.cs.liar >= 0 ? S.people[S.cs.liar] : null;
  if (liar) {                                               /* после удачной сверки игра называет лжеца */
    await wait(Math.round(CONFIG.leave * 0.7)); if (ep !== S.epoch) return;
    liar.actor.mood('angry'); liar.actor.shake(); say(liar, T.liarOut(WHO[liar.who].g), 1900);
    liar.cc.appendChild(el('div', 'liar', T.liarMark(WHO[liar.who].g)));
    await wait(CONFIG.sayFail); if (ep !== S.epoch) return;
  } else {
    const p = S.people[(S.ci + S.shift.n) % S.people.length];
    say(p, WHO[p.who].thanks[(S.ci + p.i) % 2], 1500);
    await wait(CONFIG.leave); if (ep !== S.epoch) return;
  }
  S.people.forEach((p, k) => { carry(p, k * 70); p.actor.leave(240 + k * 70); p.cc.classList.add('gone'); p.cc.inert = true; });
  await wait(calm() ? Math.min(260, CONFIG.leave) : Math.round(CONFIG.leave * 1.1)); if (ep !== S.epoch) return;
  hush(); caseDone();
}
/* вещи поднимаются со стойки к хозяину */
function carry(p, delay) {
  for (const x of p.hand) {
    if (calm() || !x.el.animate) continue;
    x.el.style.transformOrigin = '50% 50%';
    x.el.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-Math.round(S.L.slot * 0.8)}px) scale(.84)`, opacity: 1, offset: 0.6 }, { transform: `translateY(${-Math.round(S.L.slot * 1.25)}px) scale(.66)`, opacity: 0 }],
      { duration: 460, delay, easing: 'ease-in', fill: 'forwards' });
  }
}

/* ───── смена и дела ───── */
export async function start(kind, n, resume) {
  const ep = ++S.epoch;
  let cases, nums, shift;
  if (kind === 'night') {
    let d;
    try { d = await loadDaily(); } catch (e) {                       /* пакет ночных смен догружается отдельно: связи может не быть */
      if (ep === S.epoch) { toast(T.loadFail); onExit('left'); }
      return;
    }
    const i0 = dailyIndex(n, d.perDay, d.cases.length);
    if (ep !== S.epoch) return;
    cases = d.cases.slice(i0, i0 + d.perDay).map(decodeCase); nums = cases.map(() => 0); shift = { n, night: true };
  } else {
    shift = SHIFTS[n - 1]; nums = Array.from({ length: shift.to - shift.from + 1 }, (_, k) => shift.from + k); cases = nums.map(k => decodeCase(DATA.cases[k - 1]));
  }
  const saved = resume ? M.runOf(kind) : null, r = saved && saved.n === n ? saved : null;
  Object.assign(S, {
    active: true, kind, shift, cases, nums, fails: r ? r.fails : 0, minuteUsed: r ? !!r.minuteUsed : false, checksUsed: r ? r.checks || 0 : 0, bonus: r ? r.bonus || 0 : 0,
    stars: r ? r.stars.slice() : [], log: r ? r.stars.map((_, k) => outcome(nums[k], cases[k])) : [], left: r ? r.left.slice() : [],      /* журнал восстанавливается из дел, а не из сохранения */
    /* первое ли это прохождение, решается при входе в смену и переживает перезагрузку: от этого зависит, уедут ли лишние вещи на полку */
    first: r && typeof r.first === 'boolean' ? r.first : kind === 'night' ? !M.nightRecorded(n) : M.shiftStatus(shift) !== 'done',
    failSent: !!(r && r.sf)          /* событие о срыве уже ушло: после перезагрузки на «Поезд ушёл» второй раз его не шлём */
  });
  S.max = {
    slots: Math.max(...cases.map(c => Math.max(...c.people.map(p => p.n)))), clues: Math.max(...cases.map(c => Math.max(...c.people.map(p => p.clues.length)))),
    cap: Math.max(9, Math.ceil(Math.max(...cases.map(c => c.items.length)) / 3) * 3)
  };
  hush(); closeVeil();
  $('minus').classList.remove('on'); $('casestamp').classList.remove('on');          /* иначе отыгранная анимация повторится, когда экран смены снова покажут */
  $('app').dataset.view = 'shift';
  const train = $('train');
  train.classList.remove('go'); train.classList.remove('in'); void train.offsetWidth; train.classList.add('in');   /* поезд подходит к перрону */
  updateClock(false);
  startIdle(); platform.gameplay(true);
  if (!r) play('horn');
  if (r && r.ci >= cases.length) {          /* все дела закрыты, а итоги не показаны (перезагрузка на штампе последнего дела): сразу итоги */
    ++S.epoch;
    Object.assign(S, { ci: cases.length - 1, cs: cases[cases.length - 1], people: [], cells: [], busy: true, closed: true, pick: null, tutorial: false, coach: '', pins: [] });
    S.items.clear(); setCast([]); deselect();
    S.shape = { P: S.cs.people.length, slots: S.max.slots, clues: S.max.clues, cap: S.max.cap };
    $('rack').textContent = ''; $('people').textContent = ''; $('counter').textContent = ''; $('note').hidden = true;
    relayout(); updatePlate(); refresh();
    return shiftDone();
  }
  startCase(r ? r.ci : 0, r);
}
export const resume = kind => { const r = M.runOf(kind); return r ? start(kind, r.n, true) : null; };

/* продолжение смены: у кампании и у ночной смены своё. done — дело только что закрыто, продолжать со следующего */
function saveRun(done) {
  if (!S.active) return;
  SAVE[runKey(S.kind)] = {
    kind: S.kind, n: S.shift.n, ci: S.ci + (done ? 1 : 0), fails: S.fails, minuteUsed: S.minuteUsed, checks: S.checksUsed, bonus: S.bonus, stars: S.stars.slice(), left: S.left.slice(),
    cf: done ? 0 : S.caseFails, paid: done ? 0 : S.paid, cc: done ? 0 : S.caseChecks, h: done ? 0 : S.hints, pins: done ? [] : S.pins.slice(), first: S.first,
    on: done || !S.caseOn ? 0 : 1, sf: S.failSent ? 1 : 0          /* on — дело уже показано игроку (case_start отправлен) */
  };
  save();
}
const dropRun = () => { SAVE[runKey(S.kind)] = null; save(); };
async function startCase(ci, r) {
  const ep = ++S.epoch, n = S.nums[ci];
  Object.assign(S, { ci, cs: S.cases[ci], caseFails: r ? r.cf || 0 : 0, paid: r ? r.paid || 0 : 0, caseChecks: r ? r.cc || 0 : 0, hints: r ? r.h || 0 : 0, pins: r ? (r.pins || []).slice() : [], caseOn: !!(r && r.on), busy: true, closed: false, pick: null });
  deselect(); hush();
  S.tutorial = S.kind === 'campaign' && n <= CONFIG.tutorialCases;
  S.owner = new Map(S.cs.items.map((it, i) => [encItem(it), S.cs.sol[i]]));
  saveRun();
  S.shape = { P: S.cs.people.length, slots: S.max.slots, clues: S.max.clues, cap: S.max.cap };
  S.items.clear(); S.cells = []; $('rack').textContent = ''; $('people').textContent = ''; $('counter').textContent = '';
  relayout(); updatePlate();
  $('note').hidden = S.cs.mod !== 'liar'; placeNote();
  S.coach = ''; refresh();
  if (S.kind === 'campaign' && n === CONFIG.checkIntroCase && !SAVE.campaign.intro.check) {      /* перед делом 4 — один экран о сверке */
    await ask(`<h1 id="cardTitle">${T.checkIntroTitle}</h1><p>${T.checkIntro}</p>`, `<button class="cta" data-go="ok">${T.ok}</button>`);
    SAVE.campaign.intro.check = 1; save();
    if (ep !== S.epoch) return;
  }
  renderCase();
  S.cs.items.forEach((it, k) => {
    const item = makeItem(it);
    item.cell = k; ensureCells(k + 1); S.items.set(item.code, item); S.cells[k].appendChild(item.el); item.el.classList.add('new');
  });
  for (const code of S.pins) {            /* вещи, закреплённые подсказкой «Чья вещь», возвращаются хозяевам и после выхода из смены */
    const item = S.items.get(code), o = S.owner.get(code), p = o >= 0 ? S.people[o] : null;
    if (item && p && p.hand.length < p.n) { place(item, p); item.pinned = true; item.el.classList.add('pin'); }
  }
  const extras = S.cs.sol.some(o => o < 0);
  S.coach = S.kind !== 'campaign' ? '' : S.cs.intro && INTRO[S.cs.intro] ? INTRO[S.cs.intro] : S.cs.mod === 'liar' && n === 41 ? INTRO.liar
    : n === 1 ? T.coachPick : n === 2 ? T.coachTicket : n === 3 ? T.coachBack : n === CONFIG.checkIntroCase ? T.coachClose : extras && n === 6 ? T.coachExtra : '';
  refresh();
  S.t0 = tick(); heldAt = platform.paused || document.hidden ? S.t0 : 0;          /* дело сменилось, пока вкладка скрыта или идёт реклама: время дела стоит */
  if (!S.caseOn) {          /* продолжение дела — не новое дело; а вот дело, до которого дошли после перезагрузки на штампе, — новое */
    track('case_start', { case: caseId(), step: S.kind === 'night' ? 'night' : n <= CONFIG.shiftCases ? 'tutorial' : 'chapter' + S.shift.chapter, level: S.cs.lvl });
    S.caseOn = true; saveRun();
  }
  if (S.cases[ci + 1]) preload(S.cases[ci + 1].people.flatMap(p => ['wait', 'happy', 'angry'].map(m => `p-${p.who}-${m}`)));
  S.people.forEach((p, k) => p.actor.arrive(k * CONFIG.arriveGap));          /* пассажиры подходят по очереди */
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const p of S.people) p.cc.classList.remove('in'); }));
  await wait(CONFIG.arrive + CONFIG.arriveGap * (S.people.length - 1)); if (ep !== S.epoch) return;
  for (const i of S.items.values()) i.el.classList.remove('new');
  if (S.fails >= CONFIG.minutes) return trainGone(ep, true);          /* смену сорвали и перезагрузили страницу: срыв остаётся срывом */
  S.busy = false; refresh();
  /* реплика при встрече: сюжетная строка дела или первое объяснение новой приметы словами */
  const line = S.kind === 'campaign' ? LINES[n] : null, teller = line && S.people.find(p => p.who === line[0]);
  if (teller) say(teller, line[1], CONFIG.speechMax);
  else if (S.kind === 'campaign' && S.cs.intro) { const p = S.people.find(q => q.clues.some(c => c.k === S.cs.intro)); if (p) { const c = p.clues.find(x => x.k === S.cs.intro); flag(p, c); say(p, clueText(c, p.n, S.cs.people)); } }
}
function caseDone() {
  const n = S.nums[S.ci], stars = starsFor(S.caseFails, S.paid), st = $('casestamp'), ep = S.epoch;
  S.busy = true;
  S.stars.push(stars); S.log.push(outcome(n, S.cs));
  if (S.first) S.left.push(...[...S.items.values()].map(i => i.code));       /* за этими вещами никто не пришёл: после смены они уедут на полку бюро */
  M.caseFinished({ kind: S.kind, n, cs: S.cs, stars });
  saveRun(true);
  track('case_finish', { case: caseId(), stars, checks: S.caseChecks, hints: S.hints, seconds: secs() });
  st.innerHTML = `${T.closed}<small>${starStr(stars)}</small>`;
  st.classList.remove('on'); void st.offsetWidth; st.classList.add('on');
  play('stamp');
  setTimeout(() => {
    if (ep !== S.epoch) return;
    if (S.ci + 1 < S.cases.length) startCase(S.ci + 1); else shiftDone();
  }, CONFIG.caseStamp);
}

/* ───── строка состояния, табличка, часы ───── */
function refresh() {
  const slots = sum(S.people.map(p => p.n)), placed = sum(S.people.map(p => p.hand.length)), close = $('btnClose'), status = $('status');
  const full = S.active && !S.tutorial && !S.closed && slots > 0 && placed === slots;
  close.hidden = !full; close.disabled = S.busy; close.textContent = T.close; status.hidden = full;
  $('btnHints').hidden = S.tutorial;
  $('app').classList.toggle('picking', !!S.pick);
  $('statusText').textContent = S.pick ? T.pickOne : S.coach && (S.tutorial || placed === 0) ? S.coach : slots ? T.closeLeft(placed, slots) : '';
  fitStatus();
}
/* строка состояния всегда влезает в панель: если не помещается, кегль уменьшается, но не ниже 11 px */
function fitStatus() {
  const box = $('status'), t = $('statusText');
  box.style.fontSize = '';
  for (let k = 0.86; t.offsetHeight > box.clientHeight + 1 && k >= 0.62; k -= 0.04) box.style.fontSize = `max(11px, calc(var(--font) * ${k.toFixed(2)}))`;
}
function updatePlate() {
  const n = S.cases.length, title = S.kind === 'night' ? T.nightShort : T.shift(S.shift.n);
  $('plate').hidden = false; $('plateTitle').textContent = title; $('plate').setAttribute('aria-label', `${title}, ${T.train(S.ci + 1, n)}`);
  $('pips').innerHTML = Array.from({ length: n }, (_, k) => `<u class="${k < S.ci ? 'on' : k === S.ci ? 'now' : ''}"></u>`).join('');
}
function updateClock(hit) {
  const left = Math.max(0, CONFIG.minutes - S.fails), min = 60 - left, ck = $('ck'), clockEl = $('clock');
  ck.querySelector('.ck-m').style.transform = `rotate(${min * 6}deg)`;
  ck.querySelector('.ck-h').style.transform = `rotate(${330 + min * 0.5}deg)`;
  ck.querySelector('.ck-red').setAttribute('d', sectorPath(left));
  $('ckTime').textContent = left ? `23:${min}` : '00:00';
  clockEl.setAttribute('aria-label', left ? `23:${min}, до полуночи ${left} мин` : 'Полночь');
  if (!hit) return;
  const m = $('minus');
  m.textContent = T.minute;
  m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
}

/* ───── подсказки второй и третьей ступени ───── */
function ownerCandidate() {
  const c = [...S.items.values()].filter(i => S.owner.get(i.code) >= 0 && !(i.at === 'hand' && i.holder === S.owner.get(i.code)));
  return c.find(i => i.at === 'shelf') || c[0] || null;
}
async function hintsCard() {
  if (S.busy || S.tutorial || !S.active || veilOpen()) return;
  const free = Math.max(0, CONFIG.freeChecks + S.bonus - S.checksUsed), cand = ownerCandidate();
  if (!free) track('ad_offer', { point: 'hint_check' });
  if (cand) track('ad_offer', { point: 'hint_owner' });
  const go = await ask(`<h1 id="cardTitle">${T.hints}</h1><div class="hrow"><b>${T.hintWords}</b><span>${T.hintWordsSub}</span></div>`,
    `<button class="hbtn" data-go="check"><b>${T.hintCheck}</b><span>${T.hintCheckSub}</span><i>${free ? T.hintCheckFree(free) : T.forAd}</i></button>
    <button class="hbtn" data-go="owner"${cand ? '' : ' disabled'}><b>${T.hintOwner}</b><span>${cand ? T.hintOwnerSub : T.ownerNothing}</span><i>${T.forAd}</i></button>
    <button class="ghost" data-go="x">${T.back}</button>`, { esc: 'x', cls: 'hints' });
  if (go === 'x' || !S.active) return;
  const ep = S.epoch;
  if (go === 'check') {
    if (!free) {
      if (!(await watch('hint_check'))) return;
      S.bonus++; saveRun();          /* оплаченная проверка остаётся за игроком, пока он её не потратит: её не съедают ни выход из смены, ни сверка */
    }
    if (ep !== S.epoch || S.busy) return;
    S.pick = {}; deselect(); refresh();
    return;
  }
  if (!(await watch('hint_owner'))) return;
  if (ep !== S.epoch || S.busy) return;
  const item = ownerCandidate();
  if (item) pinOwner(item);
}
/* «Проверить одного»: пассажир говорит, доволен ли он набором. Минута не тратится, на звёзды не влияет */
function checkOne(p) {
  if (p.hand.length !== p.n) return say(p, T.checkNeedFull);
  const r = verdict(S.cs, handsNow())[p.i], paid = S.checksUsed >= CONFIG.freeChecks;
  S.pick = null; S.checksUsed++; S.hints++; saveRun();
  track('hint_used', { step: 2, paid });
  p.actor.mood(r.ok ? 'happy' : 'angry', 1400);
  if (r.ok) { p.actor.nod(); play('nod'); say(p, T.checkYes); } else { p.actor.shake(); play('deny'); say(p, T.checkNo); }
  refresh();
}
/* «Чья вещь»: вещь уходит хозяину и закрепляется в слоте. За дело теперь не больше двух звёзд */
function pinOwner(item) {
  const p = S.people[S.owner.get(item.code)];
  deselect();
  if (item.at === 'hand') detach(item);
  if (p.hand.length >= p.n) home(p.hand.find(x => !x.pinned && S.owner.get(x.code) !== p.i) || p.hand.find(x => !x.pinned));
  place(item, p);
  item.pinned = true; item.el.classList.add('pin');
  p.actor.mood('happy', 1400); p.actor.nod(); say(p, T.ownerSay);
  S.paid++; S.hints++; S.pins.push(item.code); saveRun();
  track('hint_used', { step: 3, paid: true });
  refresh();
}

/* ───── итоги ───── */
const thumb = code => { const it = decItem(code); return `<span><img src="${itemSrc(it.t, it.c)}" alt="${itemName(it)}"></span>`; };
const furnishRow = ids => (ids.length ? `<h2>${T.newThing}</h2><div class="newf">${ids.map(id => `<span><img src="${art(id === 'clock' ? 'ui-clock' : 'f-' + id)}" alt=""><b>${T.furnish[id]}</b></span>`).join('')}</div>` : '');
function leaveShift() { S.epoch++; S.active = false; stopIdle(); hush(); deselect(); platform.gameplay(false); }

async function shiftDone() {
  const ep = S.epoch;
  S.busy = true; hush();
  $('train').classList.add('go'); play('horn');              /* поезд трогается */
  await wait(CONFIG.trainLeave); if (ep !== S.epoch) return;
  const total = sum(S.stars), of = S.stars.length * 3;
  if (S.kind === 'night') return nightDone();
  const sh = S.shift, res = M.shiftFinished(sh, S.left, S.first), ev = EVIDENCE[sh.ev], now = clock.now();
  play('find');
  const finale = M.pendingFinale() === sh.chapter;
  const go = await ask(`<div class="tag">${T.shift(sh.n)}</div><h1 id="cardTitle">${T.shiftDone}</h1>${starsRow(total, of)}
    <div class="ev${res.evidence ? ' new' : ''}"><img src="${art(ev.img)}" alt=""><div><h2>${T.evidenceTitle}</h2><b>${ev.title}</b><p>${ev.text(now)}</p></div></div>
    ${res.filmState ? `<p class="note">${res.filmState === 'cur' ? T.filmSent(CONFIG.filmHours) : T.filmQueued}</p>` : ''}
    <h2>${T.logTitle}</h2><ol class="log">${S.log.map((t, k) => `<li><i>${starStr(S.stars[k])}</i>${esc(t)}</li>`).join('')}</ol>
    ${res.left.length ? `<h2>${T.leftTitle}</h2><div class="left">${res.left.map(thumb).join('')}</div><p class="note">${T.leftSome(res.left.length)}</p>` : ''}${furnishRow(res.furnish)}`,
    `<button class="cta" data-go="${finale ? 'finale' : 'bureau'}">${finale ? (sh.chapter === 1 ? T.openSuitcase : T.next) : T.toBureau}</button>`, { cls: 'result' });
  if (sh.n >= CONFIG.interstitialFromShift) await platform.showInterstitial();          /* реклама — только после итогов смены и не после самой первой */
  leaveShift(); onExit(go);
}
export function shareText(result, streak) {
  return T.share(M.nightNumber(result.day), result.stars.map(starStr).join(' '), sum(result.stars), result.stars.length * 3, result.lost, streak) + (CONFIG.shareUrl ? '\n' + CONFIG.shareUrl : '');
}
async function copyText(text) {
  if (DEBUG && window.__lf) window.__lf.copied = text;
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* буфер закрыт — пробуем старый способ */ }
  const ta = el('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;left:0;top:0'; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove(); return ok;
}
/* итоговая карточка ночной смены: её же показывает бюро, если смена уже закрыта */
export function nightCard(result, streak, extra = '') {
  return new Promise(res => {
    const total = sum(result.stars), of = result.stars.length * 3;
    const v = openVeil(`<div class="tag">${T.night(M.nightNumber(result.day))}</div><h1 id="cardTitle">${T.nightDone}</h1>${starsRow(total, of)}
      <p class="rows" aria-hidden="true">${result.stars.map(starStr).join(' ')}</p><p>${T.nightLost(result.lost)} ${T.nightStreak(streak)}</p>${extra}`,
      `<button class="ghost" data-go="copy">${T.copy}</button><button class="cta" data-go="bureau">${T.toBureau}</button>`, { cls: 'result' });
    v.querySelector('[data-go=bureau]').focus({ preventScroll: true });
    v.onclick = async e => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      if (b.dataset.go === 'copy') { const ok = await copyText(shareText(result, streak)); b.textContent = ok ? T.copied : T.copy; return; }
      closeVeil(); res();
    };
  });
}
async function nightDone() {
  const lost = lostNow(), res = M.nightFinished(S.stars, lost, S.left, S.shift.n), result = { day: S.shift.n, stars: S.stars.slice(), lost };   /* смена засчитывается тому дню, когда её начали */
  play('find');
  await nightCard(result, res.streak, (res.rewards.length ? `<p class="note">${res.rewards.map(id => T.reward(T.furnish[id])).join('. ')}</p>` : '') + furnishRow(res.furnish));
  await platform.showInterstitial();
  leaveShift(); onExit('bureau');
}
/* третья неудачная сверка: полночь, поезд уходит без вещей */
async function trainGone(ep, again) {
  S.busy = true; hush();
  for (const p of S.people) { p.actor.mood('angry'); p.actor.leave(); }
  $('train').classList.add('go'); play('horn');
  await wait(CONFIG.trainLeave); if (ep !== S.epoch) return;
  if (!S.failSent) { track('shift_fail', { shift: S.kind === 'night' ? `n${S.shift.n}` : S.shift.n, case: caseId() }); S.failSent = true; saveRun(); }
  for (;;) {
    if (!S.minuteUsed) track('ad_offer', { point: 'minute' });          /* кнопка ролика показана — событие на каждый показ */
    const go = await ask(`<h1 id="cardTitle">${T.failTitle}</h1><p>${T.failSub}</p>`,
      `${S.minuteUsed ? '' : `<button class="cta" data-go="minute">${T.failMinute}<small>${T.failMinuteNote}</small></button>`}
      <button class="${S.minuteUsed ? 'cta' : 'ghost'}" data-go="restart">${T.failRestart}</button><button class="ghost" data-go="leave">${T.toBureau}</button>`);
    if (ep !== S.epoch) return;
    if (go === 'restart') { dropRun(); return start(S.kind, S.shift.n); }
    if (go === 'leave') { dropRun(); leaveShift(); return onExit('left'); }
    if (!(await watch('minute'))) continue;          /* награда — только за досмотренный ролик */
    if (ep !== S.epoch) return;
    S.minuteUsed = true; S.fails = CONFIG.minutes - 1; S.failSent = false; updateClock(false); saveRun();
    $('train').classList.remove('go');
    S.people.forEach((p, k) => { p.actor.mood('wait'); p.actor.root.getAnimations().forEach(a => a.cancel()); p.actor.arrive(k * CONFIG.arriveGap); });
    S.busy = false; refresh();
    return;
  }
}
let menuWait = false;
async function menuCard() {
  if (!S.active || veilOpen() || menuWait) return;
  menuWait = true;
  while (S.active && S.busy && !veilOpen()) await new Promise(r => setTimeout(r, 80));          /* посреди сверки и ухода поезда меню ждёт: сначала ответ, потом выход */
  menuWait = false;
  if (!S.active || veilOpen()) return;
  const go = await ask(`<h1 id="cardTitle">${T.menu}</h1><p class="small">${T.leaveNote}</p>`,
    `<button class="cta" data-go="x">${T.resume}</button><button class="ghost" data-go="settings">${T.settings}</button><button class="ghost" data-go="leave">${T.leave}</button>`, { esc: 'x' });
  if (go === 'settings') { await settingsSheet(); refresh(); }
  if (go === 'leave' && S.active) { leaveShift(); onExit('left'); }
}

/* ───── ввод: нажатия и перетаскивание ───── */
let drag = null, quiet = false;
export function initShift(campaign, exit) {
  DATA = campaign; onExit = exit;
  $('ck').innerHTML = clockSvg();
  $('note').innerHTML = T.liarNote.replace(' ', '<br>');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (S.active) { placeNote(); placeSay(); } });          /* шрифт догрузился — ширины изменились */
  for (const id of ['minus', 'casestamp']) $(id).addEventListener('animationend', e => e.currentTarget.classList.remove('on'));
  const field = $('field');
  field.addEventListener('contextmenu', e => e.preventDefault());
  field.addEventListener('click', e => {
    if (quiet || !S.active) return;
    unlock();
    if (e.target.closest('.veil, .bar, .bureau')) return;
    const b = e.target.closest('.it');
    if (b) {
      const item = S.items.get(b.dataset.code);
      if (!item || S.busy || item.at === 'gone') return;
      if (item.pinned) return say(S.people[item.holder], T.pinned);
      if (item.at === 'hand') { const h = S.people[item.holder]; if (!h.done) { deselect(); home(item); play('take'); refresh(); } return; }
      return S.sel === item ? deselect() : select(item);
    }
    const pc = e.target.closest('[data-p]');
    if (pc) { const p = S.people[+pc.dataset.p]; if (!p || S.busy) return; return S.sel ? give(S.sel, p) : S.pick ? checkOne(p) : speak(p); }
    deselect();
  });
  field.addEventListener('pointerdown', e => {
    const b = e.target.closest('.it');
    if (!b || S.busy || e.button || !S.active) return;
    const item = S.items.get(b.dataset.code);
    if (!item || item.at === 'gone' || item.pinned || (item.at === 'hand' && S.people[item.holder].done)) return;
    drag = { item, x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (dx * dx + dy * dy < 100) return;
      drag.on = true; deselect(); drag.item.el.classList.add('drag'); $('app').classList.add('holding'); play('take');
    }
    drag.item.el.style.transform = `translate(${dx}px,${dy}px)`;
  });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.on) return;
    quiet = true; setTimeout(() => { quiet = false; }, 60);          /* после перетаскивания браузер ещё пришлёт click */
    /* что под пальцем, смотрим, пока вещь ещё «прозрачна» для нажатий, иначе она найдёт сама себя */
    const below = e.type === 'pointerup' ? document.elementFromPoint(e.clientX, e.clientY) : null, pc = below && below.closest('[data-p]');
    d.item.el.classList.remove('drag'); $('app').classList.remove('holding');
    if (pc && S.active) give(d.item, S.people[+pc.dataset.p]);
    else if (d.item.at === 'hand' && below && below.closest('.desk') && !S.busy && !d.item.pinned && !S.people[d.item.holder].done) { home(d.item); refresh(); }
    else fly(d.item.el, d.item.el.parentNode);
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  $('btnClose').addEventListener('click', check);
  $('btnMenu').addEventListener('click', menuCard);
  $('btnHints').addEventListener('click', hintsCard);
  $('btnMenu').setAttribute('aria-label', T.menu); $('btnHints').setAttribute('aria-label', T.hints);
}
export function cancelPick() { if (S.pick) { S.pick = null; refresh(); return true; } if (S.sel) { deselect(); return true; } return false; }

/* для проверок (доступно только с ?debug=1): состояние и ходы без мыши */
export const debug = {
  S,
  state: () => ({
    active: S.active, kind: S.kind, shift: S.shift && S.shift.n, case: S.ci, num: S.nums[S.ci], busy: S.busy, fails: S.fails, stars: S.stars.slice(), tutorial: S.tutorial, pick: !!S.pick,
    checks: S.caseChecks, bonus: S.bonus, used: S.checksUsed, pins: S.pins.slice(), paid: S.paid, first: S.first, secs: secs(),
    people: S.people.map(p => ({ who: p.who, n: p.n, done: p.done, hand: p.hand.map(x => x.code) })), shelf: [...S.items.values()].filter(i => i.at === 'shelf').map(i => i.code),
    owner: Object.fromEntries(S.owner), liar: S.cs ? S.cs.liar : -1, veil: veilOpen(), close: !$('btnClose').hidden && !$('btnClose').disabled
  }),
  give: (code, pi) => { const i = S.items.get(code); if (i) give(i, S.people[pi]); },
  back: code => { const i = S.items.get(code); if (i && i.at === 'hand' && !i.pinned && !S.busy) { home(i); refresh(); } },
  /* разложить всё правильно; wrong — поменять местами две вещи разных хозяев, чтобы сверка не сошлась */
  solve(wrong) {
    for (const i of S.items.values()) if (i.at === 'hand' && !i.pinned) home(i);
    const plan = [...S.items.values()].filter(i => S.owner.get(i.code) >= 0 && !i.pinned).map(i => [i, S.owner.get(i.code)]);
    if (wrong) {
      const a = plan.find(x => true), b = plan.find(x => x[1] !== a[1]), free = [...S.items.values()].find(i => S.owner.get(i.code) < 0);
      if (b) { const t = a[1]; a[1] = b[1]; b[1] = t; } else if (free) a[0] = free;
    }
    for (const [i, p] of plan) give(i, S.people[p]);
    refresh();
  },
  check, hints: hintsCard, pick: pi => checkOne(S.people[pi]), menu: menuCard,
  coach: text => { S.coach = text; refresh(); const b = $('status'), t = $('statusText'); return { clipped: t.offsetHeight > b.clientHeight + 1 || t.offsetWidth > b.clientWidth + 1, px: parseFloat(getComputedStyle(b).fontSize) }; }
};
