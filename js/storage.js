/* Сохранение. Весь доступ к хранилищу идёт через storage.get/set: позже сюда же подключается облачное сохранение площадки.
 * Один объект с номером версии: { v: 2, campaign, daily, meta, film, settings }. Сохранение v1 (ключ lf-proto) переносится один раз.
 */
export const KEY = 'lf2', KEY_V1 = 'lf-proto';
const mem = new Map();

export const storage = {
  get(key) {
    try { const raw = localStorage.getItem(key); return raw == null ? null : JSON.parse(raw); } catch (e) { return mem.has(key) ? JSON.parse(mem.get(key)) : null; }
  },
  set(key, value) {
    const raw = JSON.stringify(value);
    mem.set(key, raw);
    try { localStorage.setItem(key, raw); return true; } catch (e) { return false; }   /* хранилище закрыто — живём в памяти до конца сессии */
  },
  del(key) { mem.delete(key); try { localStorage.removeItem(key); } catch (e) { /* нечего удалять */ } }
};

export function fresh() {
  return {
    v: 2,
    /* open — следующее дело кампании (1…61); stars — лучший результат по каждому делу; done — кампания пройдена */
    campaign: { open: 1, stars: {}, done: false, early: false, offerSeen: false, intro: {}, ended: [] },
    /* day — номер последней закрытой ночной смены; result — её итог; frozen — пропущенный день, спасённый заморозкой; freezeDay — когда её брали */
    daily: { day: null, streak: 0, best: 0, frozen: null, freezeDay: null, result: null, trainSeen: null },
    /* shelf — невостребованные вещи; shifts — сколько смен закрыто всего (по нему вскрывается полка) */
    meta: { shelf: [], shifts: 0, finds: { note: [], key: 0, coin: 0, button: 0 }, opens: { day: null, n: 0 }, evidence: [], dossier: {}, rewards: [], seen: {} },
    /* cur — плёнка в проявке { id, ready, skipped }; queue — ждут очереди; done — проявленные { id, at, opened } */
    film: { cur: null, queue: [], done: [] },
    settings: { sound: true, letters: false, calm: false },
    run: null, nrun: null,              /* начатая смена кампании и начатая ночная смена: с какого дела продолжать и сколько минут осталось */
    stats: { sessions: 0, first: 0 }
  };
}

/* перенос сохранения v1: номер дела и улики */
const V1_EVIDENCE = { film: 'e1', ticket: 'e2', photo: 'e3' };
export function migrateV1(old, into) {
  if (!old || typeof old !== 'object') return false;
  const done = Math.max(0, Math.min(5, Number.isFinite(+old.ci) ? Math.floor(+old.ci) : 0));
  into.campaign.open = done + 1;
  for (let n = 1; n <= done; n++) into.campaign.stars[n] = 1;       /* в v1 звёзды не сохранялись: засчитываем минимум */
  if (Array.isArray(old.proofs)) for (const p of old.proofs) if (V1_EVIDENCE[p] && !into.meta.evidence.includes(V1_EVIDENCE[p])) into.meta.evidence.push(V1_EVIDENCE[p]);
  into.migrated = 1;
  return true;
}

/* сохранение читается терпимо: чего нет — берётся из свежего; значение не того вида (строка вместо числа, null вместо списка) отбрасывается,
   чтобы испорченная запись не уронила игру. Там, где в свежем null или пустой словарь, вид заранее не известен — берётся как есть */
function merge(base, got) {
  if (!got || typeof got !== 'object' || Array.isArray(got) !== Array.isArray(base)) return base;
  if (Array.isArray(base)) return got;
  for (const k of Object.keys(got)) {
    const b = base[k], g = got[k];
    if (b === null || b === undefined) base[k] = g;
    else if (typeof b === 'object') { if (g && typeof g === 'object' && Array.isArray(g) === Array.isArray(b)) base[k] = Array.isArray(b) ? g : merge(b, g); }
    else if (typeof g === typeof b && (typeof g !== 'number' || Number.isFinite(g))) base[k] = g;
  }
  return base;
}
/* после слияния каждое поле проверяется по смыслу: номера дел в диапазоне, коды вещей и имена из известных наборов, списки без повторов.
   Чужое и непонятное отбрасывается. Так запись, правленая руками или обрезанная, не ломает экран бюро и не попадает в разметку */
const ITEM_RE = /^[SCUGHTBK][rbyg][smn]w?$/, FILM_RE = /^f[1-6]$/, EV_RE = /^e([1-9]|1[0-2])$/, REWARD_RE = /^(bell|radio|lantern|cat)$/, WORD_RE = /^[a-zA-Z]{1,16}$/;
const WHO_RE = /^(musician|photographer|conductor|professor|girl|porter|grandma|postman|actress|chef|newsboy|aviator)$/, TYPE_RE = /^(suitcase|camera|umbrella|guitar|hat|teapot|book|clock)$/;
const int = (v, a, b, d) => (Number.isInteger(v) && v >= a && v <= b ? v : d);
const list = (v, ok) => (Array.isArray(v) ? v.filter(ok) : []);
const uniq = a => [...new Set(a)];
const dayOrNull = v => (Number.isInteger(v) ? v : null);
export function sanitize(s) {
  const C = s.campaign, D = s.daily, M = s.meta, F = s.film, stars = {};
  C.open = int(C.open, 1, 61, 1);
  for (let n = 1; n < C.open; n++) stars[n] = int(C.stars[n], 1, 3, 1);          /* закрытое дело не бывает без звёзд */
  C.stars = stars; C.done = C.open > 60; C.early = !!C.early; C.offerSeen = !!C.offerSeen;
  C.ended = [1, 2, 3].filter(c => C.ended.includes(c) && C.open > c * 20);
  C.intro = Object.fromEntries(Object.keys(C.intro).filter(k => WORD_RE.test(k)).map(k => [k, 1]));
  for (const k of ['day', 'frozen', 'freezeDay', 'trainSeen']) D[k] = dayOrNull(D[k]);
  D.streak = D.day === null ? 0 : int(D.streak, 0, 99999, 0); D.best = Math.max(int(D.best, 0, 99999, 0), D.streak);
  const r = D.result;
  D.result = r && typeof r === 'object' && Number.isInteger(r.day) && Array.isArray(r.stars) && r.stars.length === 5 && r.stars.every(v => int(v, 1, 3, 0))
    ? { day: r.day, stars: r.stars.slice(), lost: int(r.lost, 0, 4, 0) } : null;
  M.shelf = list(M.shelf, e => e && typeof e === 'object' && ITEM_RE.test(e.c) && Number.isInteger(e.s)).slice(-60).map(e => ({ c: e.c, s: e.s }));
  M.shifts = int(M.shifts, 0, 999999, 0);
  M.finds = { note: uniq(list(M.finds.note, v => Number.isInteger(v) && v >= 0 && v < 64)), key: int(M.finds.key, 0, 99999, 0), coin: int(M.finds.coin, 0, 99999, 0), button: int(M.finds.button, 0, 99999, 0) };
  M.opens = { day: dayOrNull(M.opens.day), n: int(M.opens.n, 0, 99, 0) };
  M.evidence = uniq(list(M.evidence, v => EV_RE.test(v)));
  const dossier = {};
  for (const [w, d] of Object.entries(M.dossier)) {
    if (!WHO_RE.test(w) || !d || typeof d !== 'object') continue;
    const lost = {};
    if (d.lost && typeof d.lost === 'object') for (const [t, n] of Object.entries(d.lost)) if (TYPE_RE.test(t) && int(n, 1, 99999, 0)) lost[t] = n;
    dossier[w] = { met: int(d.met, 0, 99999, 0), lost, lied: uniq(list(d.lied, v => Number.isInteger(v) && v >= 41 && v <= 60)) };
  }
  M.dossier = dossier;
  M.rewards = uniq(list(M.rewards, v => REWARD_RE.test(v)));
  M.seen = { ...(M.seen.suitcase ? { suitcase: 1 } : {}), ...(Array.isArray(M.seen.furnish) ? { furnish: uniq(M.seen.furnish.filter(v => WORD_RE.test(v))) } : {}) };
  F.cur = F.cur && typeof F.cur === 'object' && FILM_RE.test(F.cur.id) && Number.isFinite(F.cur.ready) ? { id: F.cur.id, ready: F.cur.ready } : null;
  const films = new Set(F.cur ? [F.cur.id] : []), once = id => !films.has(id) && !!films.add(id);
  F.done = list(F.done, d => d && typeof d === 'object' && FILM_RE.test(d.id) && Number.isFinite(d.at) && once(d.id)).map(d => ({ id: d.id, at: d.at, opened: !!d.opened }));
  F.queue = list(F.queue, v => FILM_RE.test(v) && once(v));
  for (const k of ['sound', 'letters', 'calm']) s.settings[k] = !!s.settings[k];
  if (s.run && s.run.kind === 'night' && !s.nrun) { s.nrun = s.run; s.run = null; }
  const cleanRun = (run, kind) => (run && typeof run === 'object' && run.kind === kind && Number.isInteger(run.n) && Number.isInteger(run.ci) && run.ci >= 0 && run.ci <= 5
    && Array.isArray(run.stars) && run.stars.length === run.ci && run.stars.every(v => int(v, 1, 3, 0))
    ? { kind, n: run.n, ci: run.ci, fails: int(run.fails, 0, 3, 0), minuteUsed: !!run.minuteUsed, checks: int(run.checks, 0, 99, 0), bonus: int(run.bonus, 0, 99, 0), stars: run.stars.slice(), left: list(run.left, v => ITEM_RE.test(v)),
      cf: int(run.cf, 0, 9, 0), paid: int(run.paid, 0, 9, 0), cc: int(run.cc, 0, 99, 0), h: int(run.h, 0, 99, 0), pins: uniq(list(run.pins, v => ITEM_RE.test(v))), first: run.first !== false, on: run.on ? 1 : 0, sf: run.sf ? 1 : 0 }
    : null);
  s.run = cleanRun(s.run, 'campaign'); s.nrun = cleanRun(s.nrun, 'night');
  s.stats = { sessions: int(s.stats.sessions, 0, 9999999, 0), first: Number.isFinite(s.stats.first) ? s.stats.first : 0 };
  return s;
}
export function load() {
  const got = storage.get(KEY), s = fresh();
  if (got && got.v === 2) return sanitize(merge(s, got));
  if (migrateV1(storage.get(KEY_V1), s)) storage.set(KEY, s);
  return s;
}

export const SAVE = load();
export const save = () => storage.set(KEY, SAVE);
export function reset() { const s = fresh(); for (const k of Object.keys(SAVE)) delete SAVE[k]; Object.assign(SAVE, s); save(); }
