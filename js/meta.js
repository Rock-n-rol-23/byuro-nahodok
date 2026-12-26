/* Всё, что живёт между сменами: звёзды и главы, улики, плёнка, полка невостребованного, ночная смена и серия, обстановка, досье.
 * Здесь нет экрана: функции читают и меняют SAVE, время берут из clock. Их же вызывают тесты.
 */
import { CONFIG, clock, HOUR } from './config.js?v=523606f';
import { SAVE, save } from './storage.js?v=523606f';
import { dayNumber, dayKey, encItem, mulberry32 } from './core.js?v=523606f';
import { SHIFTS, NOTES } from './story.js?v=523606f';
import { platform } from './platform.js?v=523606f';

export const today = () => dayNumber(clock.date(), CONFIG.nightEpoch);
export const totalStars = () => Object.values(SAVE.campaign.stars).reduce((a, b) => a + b, 0);
export const shiftStars = s => { let n = 0; for (let k = s.from; k <= s.to; k++) n += SAVE.campaign.stars[k] || 0; return n; };

/* ───── кампания ───── */
/* глава: open — можно играть; иначе причина: prev (не закрыта предыдущая), finale (не открыт чемодан), offer (не нажато «Хочу»), stars */
export function chapterLock(c) {
  const C = SAVE.campaign;
  if (c === 1) return null;
  if (C.open <= (c - 1) * CONFIG.chapterCases) return 'prev';
  if (!C.ended.includes(c - 1)) return 'finale';
  if (c === 2 && !C.early) return 'offer';
  if (totalStars() < CONFIG.chapterStars[c - 1]) return 'stars';
  return null;
}
/* смена: done — закрыта хотя бы раз, open — следующая по порядку, locked — ещё рано */
export function shiftStatus(s) {
  const C = SAVE.campaign;
  if (C.open > s.to) return 'done';
  if (C.open >= s.from && !chapterLock(s.chapter)) return 'open';
  return 'locked';
}
export const nextShift = () => (SAVE.campaign.done ? null : SHIFTS[Math.min(SHIFTS.length - 1, Math.floor((SAVE.campaign.open - 1) / CONFIG.shiftCases))]);
/* глава, чью развязку пора показать: все её дела закрыты, а развязку ещё не смотрели */
export function pendingFinale() {
  for (let c = 1; c <= CONFIG.chapters; c++) if (SAVE.campaign.open > c * CONFIG.chapterCases && !SAVE.campaign.ended.includes(c)) return c;
  return 0;
}
export function finaleSeen(c) { if (!SAVE.campaign.ended.includes(c)) SAVE.campaign.ended.push(c); save(); }
export function acceptOffer() { SAVE.campaign.early = true; SAVE.campaign.offerSeen = true; save(); platform.track('offer_click', { chapter: 2, price: CONFIG.offerPrice }); }

/* дело закрыто: лучший результат по делу, следующее дело, записи в досье */
export function caseFinished({ kind, n, cs, stars }) {
  const C = SAVE.campaign, D = SAVE.meta.dossier;
  if (kind === 'campaign') {
    C.stars[n] = Math.max(C.stars[n] || 0, stars);
    if (n >= C.open) C.open = n + 1;
    if (n >= CONFIG.chapters * CONFIG.chapterCases) C.done = true;
  }
  cs.people.forEach((p, pi) => {
    const d = D[p.who] || (D[p.who] = { met: 0, lost: {}, lied: [] });
    d.met++;
    cs.items.forEach((it, i) => { if (cs.sol[i] === pi) d.lost[it.t] = (d.lost[it.t] || 0) + 1; });
    if (kind === 'campaign' && cs.mod === 'liar' && cs.liar === pi && !d.lied.includes(n)) d.lied.push(n);
  });
  save();
}

/* ───── обстановка ───── */
export const furnishOwned = () => [...CONFIG.furnish.filter(f => totalStars() >= f.stars).map(f => f.id), ...SAVE.meta.rewards];
/* что появилось в бюро с прошлого раза; отмечает показанное */
export function furnishNew() {
  const seen = SAVE.meta.seen.furnish || (SAVE.meta.seen.furnish = []), fresh = furnishOwned().filter(id => !seen.includes(id));
  seen.push(...fresh);
  return fresh;
}
export function nextFurnish() { const s = totalStars(); return CONFIG.furnish.find(f => f.stars > s) || null; }

/* ───── плёнка: одна в проявке, остальные ждут ───── */
const filmKnown = id => { const f = SAVE.film; return (f.cur && f.cur.id === id) || f.queue.includes(id) || f.done.some(d => d.id === id); };
export function filmAdd(id) {
  const f = SAVE.film;
  if (filmKnown(id)) return null;
  if (f.cur) { f.queue.push(id); return 'queue'; }
  f.cur = { id, ready: clock.now() + CONFIG.filmHours * HOUR };
  return 'cur';
}
/* время идёт и без игры: готовая плёнка уходит в «проявленные», следующая встаёт в проявку с того же момента */
export function filmTick() {
  const f = SAVE.film; let changed = false;
  while (f.cur && clock.now() >= f.cur.ready) {
    f.done.push({ id: f.cur.id, at: f.cur.ready, opened: false });
    const next = f.queue.shift();
    f.cur = next ? { id: next, ready: f.cur.ready + CONFIG.filmHours * HOUR } : null;
    changed = true;
  }
  if (changed) save();
  return changed;
}
export const filmLeft = () => (SAVE.film.cur ? Math.max(0, SAVE.film.cur.ready - clock.now()) : 0);
export const filmUnopened = () => SAVE.film.done.filter(d => !d.opened);
/* ролик завершает проявку сразу; плёнка после этого готова, так что второй раз ускорять нечего */
export function filmSkip() { if (!SAVE.film.cur) return false; SAVE.film.cur.ready = clock.now(); filmTick(); return true; }
export function filmOpen(id) {
  const d = SAVE.film.done.find(x => x.id === id);
  if (!d || d.opened) return;
  d.opened = true; save();
  platform.track('film_opened', { film: id, hours: Math.round(((clock.now() - d.at) / HOUR) * 10) / 10 });
}

/* ───── полка невостребованного ───── */
export const STORY_ITEM = 'Srn';                       /* красный чемодан без бирки: он не вскрывается, он ждёт развязки */
export function shelfAdd(codes) {
  const M = SAVE.meta;
  for (const c of codes) {
    if (c === STORY_ITEM) { M.seen.suitcase = 1; continue; }
    M.shelf.push({ c, s: M.shifts });
  }
  while (M.shelf.length > CONFIG.shelfMax) M.shelf.shift();
}
export const shelfWait = e => Math.max(0, CONFIG.shelfOpenAfterShifts - (SAVE.meta.shifts - e.s));
export function shelfAdsLeft() { const o = SAVE.meta.opens; return o.day === today() ? Math.max(0, CONFIG.shelfAdsPerDay - o.n) : CONFIG.shelfAdsPerDay; }
/* вскрыть вещь: внутри записка, монета, пуговица или ключ. Что именно — зависит только от вещи и порядка, а не от случая */
export function shelfOpen(i, byAd) {
  const M = SAVE.meta, e = M.shelf[i];
  if (!e || (!byAd && shelfWait(e) > 0) || (byAd && shelfAdsLeft() <= 0)) return null;
  M.shelf.splice(i, 1);
  const F = M.finds, opened = F.note.length + F.key + F.coin + F.button;
  let h = opened * 7919 + 17; for (const ch of e.c) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = mulberry32(h)(), left = NOTES.map((_, k) => k).filter(k => !F.note.includes(k));
  let kind = r < 0.55 ? 'note' : r < 0.75 ? 'coin' : r < 0.9 ? 'button' : 'key', note = -1;
  if (kind === 'note' && !left.length) kind = 'coin';
  if (kind === 'note') { note = left[Math.floor(mulberry32(h ^ 0x9e37)() * left.length)]; F.note.push(note); } else F[kind]++;
  if (byAd) { const o = M.opens; if (o.day !== today()) { o.day = today(); o.n = 0; } o.n++; }
  save();
  return { kind, note, code: e.c };
}

/* ───── смена кампании закрыта ───── */
export function shiftFinished(shift, left, first) {
  const M = SAVE.meta, res = { evidence: null, film: null, filmState: null, furnish: [], left: [] };
  M.shifts++;
  if (!M.evidence.includes(shift.ev)) { M.evidence.push(shift.ev); res.evidence = shift.ev; }
  if (shift.film) { res.filmState = filmAdd(shift.film); if (res.filmState) res.film = shift.film; }
  if (first) { res.left = left.filter(c => c !== STORY_ITEM); shelfAdd(left); }
  res.furnish = furnishNew();
  SAVE.run = null;
  save();
  return res;
}

/* ───── ночная смена и серия ───── */
export const nightUnlocked = () => SAVE.campaign.open > CONFIG.nightAfterCase;
/* день «из завтра» (сменился часовой пояс, часы подвели на сутки) считается сыгранным: иначе смену предложат, но не засчитают */
/* смена этого дня уже засчитана: записан он сам или следующий. Запись дальше чем на день вперёд — часы переводили: её не считаем,
   смену играют и засчитывают заново, серия при этом продолжается (иначе поезд не приходил бы до той самой даты).
   Сравнение идёт с днём смены, а не с сегодняшним: ответ не меняется, когда смену начали до полуночи, а закончили после */
export const nightRecorded = day => SAVE.daily.day != null && SAVE.daily.day >= day && SAVE.daily.day - day <= 1;
export const nightPlayed = () => nightRecorded(today());
const dateOfDay = day => new Date(CONFIG.nightEpoch[0], CONFIG.nightEpoch[1] - 1, CONFIG.nightEpoch[2] + day);
export const nightNumber = (day = today()) => day + 1;
/* до нового поезда: полночь по местному времени */
export function msToMidnight() { const d = clock.date(), n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return n - d; }
/* серия на день D: вчера сыграно — жива; позавчера сыграно, а вчера заморожено — тоже */
function streakAt(D) {
  const d = SAVE.daily;
  if (d.day == null) return 0;
  if (d.day >= D - 1) return d.streak;
  if (d.day === D - 2 && d.frozen === D - 1) return d.streak;
  return 0;
}
/* вчерашняя ночная смена начата и не закончена: её ещё можно доиграть, и серия не прервётся */
export const nightPending = () => { const r = runOf('night'); return !!r && r.n === today() - 1; };
export const streakNow = () => streakAt(nightPending() ? today() - 1 : today());
export const freezeAvailable = () => { const f = SAVE.daily.freezeDay, D = today(); return f == null || D - f >= CONFIG.freezeEveryDays || f > D; };          /* заморозка «из будущего» не запирает новую */
/* вчера смена пропущена, серия ещё жива только за счёт заморозки */
export const streakAtRisk = () => { const d = SAVE.daily, D = today(); return d.streak > 0 && d.day === D - 2 && d.frozen !== D - 1 && freezeAvailable() && !nightPending(); };
export function freezeStreak() { const d = SAVE.daily, D = today(); d.frozen = D - 1; d.freezeDay = D; save(); }
export const nextStreakReward = () => { const s = streakNow(); return CONFIG.streakRewards.find(r => r.days > s && !SAVE.meta.rewards.includes(r.id)) || null; };
/* day — номер смены, которую начали: смена, начатая до полуночи и законченная после, засчитывается своему дню, а новый поезд уже ждёт */
export function nightFinished(stars, lost, left, day = today()) {
  const d = SAVE.daily, D = day, M = SAVE.meta, res = { rewards: [], streak: 0, first: !nightRecorded(D), furnish: [] };
  if (res.first) {
    d.streak = streakAt(D) + 1; d.best = Math.max(d.best, d.streak); d.day = D;
    M.shifts++; shelfAdd(left);
    for (const r of CONFIG.streakRewards) if (d.streak >= r.days && !M.rewards.includes(r.id)) { M.rewards.push(r.id); res.rewards.push(r.id); }
    platform.track('daily_finish', { date: dayKey(dateOfDay(D)), lost, stars: stars.reduce((a, b) => a + b, 0) });
  }
  if (res.first || (d.day === D && (!d.result || d.result.day !== D || stars.reduce((a, b) => a + b, 0) > d.result.stars.reduce((a, b) => a + b, 0)))) d.result = { day: D, stars: stars.slice(), lost };
  res.streak = d.streak; res.furnish = furnishNew();
  SAVE.nrun = null;
  save();
  return res;
}

/* начатая смена: годится ли сохранённое продолжение */
/* у кампании и у ночной смены продолжение своё: одно другого не стирает.
   Ночную смену можно доиграть и после полуночи, пока её день не засчитан и не прошло больше суток */
export function runOf(kind) {
  const r = kind === 'night' ? SAVE.nrun : SAVE.run;
  if (!r || r.kind !== kind) return null;
  if (kind === 'night') return nightUnlocked() && (r.n === today() || r.n === today() - 1) && !nightRecorded(r.n) ? r : null;
  return r.n >= 1 && r.n <= SHIFTS.length && shiftStatus(SHIFTS[r.n - 1]) !== 'locked' ? r : null;
}
export const runValid = (kind = 'campaign') => !!runOf(kind);
export const codesOf = items => items.map(encItem);
