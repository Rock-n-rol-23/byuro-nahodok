/* Главный экран — бюро. Комната меняется с прогрессом: вещи на полке, улики и нити на доске, обстановка на столе.
 * Отсюда начинаются смены кампании и ночная смена; здесь же полка невостребованного, доска улик с проявкой, досье и список смен.
 */
import { CONFIG, clock, HOUR } from './config.js?v=523606f';
import { SAVE, save } from './storage.js?v=523606f';
import { platform } from './platform.js?v=523606f';
import { T, WHO, ITEM, itemName } from './strings.js?v=523606f';
import { CHAPTERS, SHIFTS, EVIDENCE, FILMS, DOSSIER, NOTES } from './story.js?v=523606f';
import { decItem } from './core.js?v=523606f';
import { RIG } from './rig.js?v=523606f';
import * as M from './meta.js?v=523606f';
import { $, esc, ask, sheet, toast, art, itemSrc, ICON, settingsSheet, veilOpen } from './ui.js?v=523606f';
import { start, resume, nightCard, loadDaily, dailyReady } from './shift.js?v=523606f';
import { play, unlock } from './audio.js?v=523606f';

const track = (e, p) => platform.track(e, p);
/* ad_offer — «показана кнопка ролика»: одно событие на каждый показ. Экран перерисовывается чаще, чем кнопка появляется,
   поэтому показ считается заново при входе в бюро (заморозка) и при открытии листа (полка, плёнка) */
const offered = new Set();
const offerAd = point => { if (!offered.has(point)) { offered.add(point); track('ad_offer', { point }); } };
async function watch(point) { const r = await platform.showRewarded(point); if (r === false) toast(T.adFailed); return r === true; }
const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)), p = n => String(n).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
const hm = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return T.timeLeft(Math.floor(m / 60), m % 60); };
let timer = 0, lastDay = null;

/* ───── что предлагает большая кнопка кампании ───── */
function campaignAction() {
  const r = M.runOf('campaign');
  if (r) return { go: 'resume', title: T.resume, sub: r.ci >= CONFIG.shiftCases ? `${T.shift(r.n)}, ${T.runResults}` : `${T.shift(r.n)}, ${T.train(r.ci + 1, CONFIG.shiftCases)}` };
  const fin = M.pendingFinale();
  if (fin) return { go: 'finale:' + fin, title: fin === 1 ? T.openSuitcase : CHAPTERS[fin - 1].endTitle, sub: T.chapter(fin) };
  const next = M.nextShift();
  if (!next) return { go: 'shifts', title: T.campaignDone, sub: T.campaignDoneSub };
  const lock = M.chapterLock(next.chapter);
  if (lock === 'offer') return { go: 'offer', title: T.offerTitle(2), sub: `${CONFIG.offerPrice}\u00a0₽ · ${T.early}` };
  if (lock === 'stars') return { go: 'shifts', title: T.needStars(CONFIG.chapterStars[next.chapter - 1]), sub: T.nowStars(M.totalStars()) };
  return { go: 'shift:' + next.n, title: T.shift(next.n), sub: T.casesRange(next.from, next.to) };
}
function nightAction() {
  const r = M.runOf('night'), no = M.nightNumber();
  if (!M.nightUnlocked()) return { go: '', title: T.nightShort, sub: T.nightLocked(CONFIG.nightAfterCase), off: true };
  if (loading) return { go: '', title: T.night(r ? M.nightNumber(r.n) : no), sub: T.nightLoading, busy: true };
  if (r) return { go: 'nresume', title: T.resume, sub: T.night(M.nightNumber(r.n)) };
  if (M.nightPlayed()) return { go: 'nightResult', title: T.night(no), sub: `${T.nightNext} <span id="bCount">${fmt(M.msToMidnight())}</span>`, played: true };
  return { go: 'night', title: T.night(no), sub: T.nightReady };
}

/* ───── комната ───── */
const SHELF_Y = [22.6, 32, 41.2, 51, 61, 70.2], SHELF_X = [5.6, 14];
const FURN = {
  lantern: { x: 9, y: 89, w: 12 }, lamp: { x: 24, y: 89.4, w: 19 }, bell: { x: 40, y: 89.6, w: 12 }, plate: { x: 55, y: 89.2, w: 16 }, stamp: { x: 69, y: 89.6, w: 11 }, cat: { x: 83, y: 90.6, w: 17 },
  radio: { x: 90.5, y: 24.3, w: 15 }, clock: { x: 78, y: 21, w: 8.6 }
};
function roomHtml() {
  const Mx = SAVE.meta, out = [];
  /* полка: последние невостребованные вещи */
  Mx.shelf.slice(-12).forEach((e, k) => { const it = decItem(e.c); out.push(`<img class="b-it" src="${itemSrc(it.t, it.c)}" alt="" style="left:${SHELF_X[k % 2]}%;top:${SHELF_Y[Math.floor(k / 2)]}%;width:8.4%">`); });
  if (Mx.seen.suitcase) out.push(`<img class="b-it b-case" src="${art(SAVE.campaign.ended.includes(1) ? 'e-suitcase-open' : 'i-suitcase-red')}" alt="" style="left:10%;top:79%;width:15%">`);
  /* доска: улики по порядку, между ними красная нить; дальше — снимки */
  const pins = [...Mx.evidence.map(id => ({ img: EVIDENCE[id].img })), ...SAVE.film.done.filter(d => d.opened).map(() => ({ img: 'e-photo', photo: 1 }))];
  const pos = k => ({ x: 35.8 + (k % 4) * 10.2, y: 23.4 + Math.floor(k / 4) * 5.4 + ((k * 37) % 5 - 2) * 0.25 });
  const line = Mx.evidence.map((_, k) => { const p = pos(k); return `${p.x.toFixed(1)},${(p.y * 1.7778).toFixed(1)}`; }).join(' ');
  if (Mx.evidence.length > 1) out.push(`<svg class="b-thr" viewBox="0 0 100 177.78" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}" fill="none" stroke="#c23a26" stroke-width=".45" stroke-linejoin="round"/></svg>`);
  pins.forEach((p, k) => { const q = pos(k); out.push(`<span class="b-ev${p.photo ? ' ph' : ''}" style="left:${q.x}%;top:${q.y}%;--r:${((k * 53) % 9) - 4}deg"><img src="${art(p.img)}" alt=""></span>`); });
  if (SAVE.film.cur) out.push(`<span class="b-film" style="left:${pos(pins.length).x}%;top:${pos(pins.length).y}%"><img src="${art('e-film')}" alt=""></span>`);
  /* обстановка: за звёзды и за серию */
  for (const id of M.furnishOwned()) { const f = FURN[id]; if (f) out.push(`<img class="b-it b-f" src="${art(id === 'clock' ? 'ui-clock' : 'f-' + id)}" alt="" style="left:${f.x}%;top:${f.y}%;width:${f.w}%">`); }
  out.push(`<button class="hot" tabindex="-1" aria-hidden="true" data-go="shelf" style="left:0;top:14%;width:21%;height:67%"></button><button class="hot" tabindex="-1" aria-hidden="true" data-go="board" style="left:27%;top:14%;width:48%;height:35%"></button><button class="hot" tabindex="-1" aria-hidden="true" data-go="dossier" style="left:79%;top:23%;width:21%;height:59%"></button>`);
  return out.join('');
}
function panelHtml() {
  const c = campaignAction(), n = nightAction(), notes = [], ready = M.filmUnopened(), risk = M.streakAtRisk(), streak = M.streakNow(), rw = M.nextStreakReward();
  if (ready.length) notes.push(`<button class="chip" data-go="board"><b>${T.noticeFilm}</b><span>${T.filmLook}</span></button>`);
  if (M.nightUnlocked() && !M.nightPlayed() && !M.runOf('night')) notes.push(`<button class="chip" data-go="night"><b>${T.noticeTrain}</b><span>${T.night(M.nightNumber())}</span></button>`);
  if (risk) { offerAd('freeze'); notes.push(`<button class="chip warn" data-go="freeze"><b>${T.streakRisk(SAVE.daily.streak)}</b><span>${T.freeze} · ${T.forAd.toLowerCase()}</span></button>`); }
  const shelfReady = SAVE.meta.shelf.filter(e => M.shelfWait(e) === 0).length;
  const nav = [['shelf', T.shelf, ICON.shelf, shelfReady], ['board', T.board, ICON.board, ready.length], ['dossier', T.dossier, ICON.dossier, 0], ['shifts', T.shiftsBtn, ICON.list, 0], ['settings', T.settings, ICON.gear, 0]];
  const nf = M.nextFurnish();
  return `${notes.length ? `<div class="b-notes">${notes.join('')}</div>` : ''}
    <div class="b-main">
      <button class="cta b-go" data-go="${c.go}"><b>${c.title}</b><small>${c.sub}</small></button>
      <button class="cta b-night${n.played ? ' played' : ''}${n.busy ? ' loading' : ''}" data-go="${n.go}"${n.off ? ' disabled' : ''}${n.busy ? ' aria-busy="true"' : ''}><b>${n.title}</b><small>${n.sub}</small></button>
    </div>
    <div class="b-streak">${M.nightUnlocked() ? (risk ? T.streakHold(SAVE.daily.streak) : M.nightPending() && streak > 0 ? T.streakFinish(streak) : `${T.streak(streak)}${rw ? ` · ${T.streakNext(rw.days - streak, T.furnish[rw.id])}` : ''}`) : nf ? T.nextFurnish(T.furnish[nf.id], nf.stars) : ''}</div>
    <nav class="b-nav">${nav.map(([go, label, icon, dot]) => `<button class="nb" data-go="${go}">${icon}<span>${label}</span>${dot ? `<i class="dot">${dot}</i>` : ''}</button>`).join('')}</nav>`;
}
export function render() {
  if ($('app').dataset.view !== 'bureau') return;
  M.filmTick();
  $('bHead').innerHTML = `<div class="plate b-title"><b>${T.bureauLabel}</b><span role="img" aria-label="${T.stars(M.totalStars())}">★ ${M.totalStars()}</span></div>`;
  $('bArt').innerHTML = roomHtml();
  $('bPanel').innerHTML = panelHtml();
  placeArt();
}
/* арт комнаты 9:16 «покрывает» свою область; вещи в комнате стоят в его координатах */
export function placeArt() {
  const app = $('app'), fw = parseFloat(app.style.getPropertyValue('--fw')) || innerWidth, fh = parseFloat(app.style.getPropertyValue('--fh')) || innerHeight;
  app.style.setProperty('--room-w', Math.round(Math.min(fw * 0.5, fh * 0.62)) + 'px');
  const r = $('bRoom'), w = r.clientWidth, h = r.clientHeight, a = $('bArt');
  if (!w || !h) return;
  const k = Math.max(w / 720, h / 1280), aw = 720 * k, ah = 1280 * k;
  a.style.width = aw + 'px'; a.style.height = ah + 'px'; a.style.left = (w - aw) / 2 + 'px'; a.style.top = (h - ah) * 0.55 + 'px';
}
export function showBureau() {
  $('app').dataset.view = 'bureau';
  acting = false; loading = false; $('bureau').classList.remove('wait');          /* бюро показано заново: что бы ни оборвалось раньше, кнопки снова отвечают */
  offered.clear();
  lastDay = M.today();
  render();
  clearInterval(timer);
  timer = setInterval(() => {
    if ($('app').dataset.view !== 'bureau') return;
    const c = $('bCount');
    if (M.today() !== lastDay || M.filmTick()) { lastDay = M.today(); if (!veilOpen()) render(); return; }      /* полночь или готовая плёнка: экран обновляется сам */
    if (c) c.textContent = fmt(M.msToMidnight());
  }, 1000);
  if (M.nightUnlocked()) loadDaily().catch(() => {});       /* ночной пакет догружается заранее, в первую загрузку он не входит */
}
const leave = () => { clearInterval(timer); timer = 0; };

/* ───── действия ───── */
let acting = false, loading = false;
/* ночной пакет не входит в первую загрузку. Пока он грузится, кнопка смены говорит об этом, а бюро ждёт:
   лист, открытый поверх загрузки, смена закрыла бы молча, и бюро перестало бы отвечать */
async function packReady() {
  if (dailyReady()) return true;
  loading = true; $('bureau').classList.add('wait'); render();          /* остальные кнопки на время загрузки гаснут: видно, что бюро ждёт, а не сломалось */
  let timer = 0;
  try { await Promise.race([loadDaily(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), CONFIG.loadWait); })]); return true; }
  catch (e) { toast(T.loadFail); return false; }
  finally { clearTimeout(timer); loading = false; $('bureau').classList.remove('wait'); }
}
async function go(act) {
  if (!act || veilOpen() || acting) return;
  acting = true;                                   /* пока идёт действие (ролик, лист, вопрос), второе нажатие ничего не запускает */
  try { await run(act); } finally { acting = false; }
}
async function run(act) {
  unlock();
  const [name, arg] = act.split(':');
  /* запуск смены не ждём: ночной пакет может грузиться долго, и бюро на это время не должно замирать */
  if (name === 'resume') { leave(); resume('campaign'); return; }
  if (name === 'night' || name === 'nresume') {
    /* день и начатая смена запоминаются в момент нажатия: пакет может догрузиться уже после полуночи,
       а смена, начатая до полуночи, принадлежит своему дню — иначе серия оборвётся */
    const day = M.today(), was = name === 'nresume' ? M.runOf('night') : null;
    if (name === 'nresume' && !was) return render();
    if (!(await packReady()) || $('app').dataset.view !== 'bureau') return render();
    if (was) {
      const r = M.runOf('night');
      if (!r || r.n !== was.n) { toast(T.nightGone); return render(); }          /* пока грузилось, смена устарела: другую вместо неё не запускаем */
      leave(); resume('night'); return;
    }
    leave(); start('night', day); return;
  }
  if (name === 'shift') {
    const r = M.runOf('campaign');
    /* все дела начатой смены закрыты, а итоги не показаны: сначала итоги — в них вещи для полки, улика и плёнка */
    if (r && r.ci >= CONFIG.shiftCases) { leave(); resume('campaign'); return; }
    /* в начатой смене не закрыто ни одного дела, и выбрана она же: спрашивать не о чем, продолжаем (подсказки и потерянные минуты остаются при ней) */
    if (r && r.n === +arg && r.ci === 0) { leave(); resume('campaign'); return; }
    if (r) {                                       /* начатая смена кампании одна: открыть другую или начать эту заново — значит бросить закрытые дела и оплаченные подсказки */
      const same = r.n === +arg;
      const ans = await ask(`<h1 id="cardTitle">${T.dropTitle(r.n)}</h1><p>${same ? T.againText(r.ci + 1, CONFIG.shiftCases) : T.dropText(r.n, +arg)}</p>`,
        `<button class="cta" data-go="keep">${T.dropKeep(r.n)}</button><button class="ghost" data-go="drop">${same ? T.againGo : T.dropGo(+arg)}</button><button class="ghost" data-go="back">${T.toBureau}</button>`, { esc: 'back' });
      if (ans === 'keep') { leave(); resume('campaign'); return; }
      if (ans !== 'drop') return render();          /* «В бюро» и Escape ничего не запускают и ничего не стирают */
    }
    leave(); start('campaign', +arg); return;
  }
  if (name === 'nightResult') { const r = SAVE.daily.result; if (r) await nightCard(r, M.streakNow()); return; }
  if (name === 'finale') { await finale(+arg); return render(); }
  if (name === 'offer') { await offer(); return render(); }
  if (name === 'freeze') {
    if (!M.streakAtRisk() || !(await watch('freeze'))) return render();
    M.freezeStreak(); toast(T.frozen); return render();
  }
  if (name === 'shelf') { offered.delete('shelf'); await shelfSheet(); }
  else if (name === 'board') { offered.delete('film'); await boardSheet(); }
  else if (name === 'dossier') await dossierSheet();
  else if (name === 'shifts') { const then = await shiftsSheet(); if (then) return run(then); }
  else if (name === 'settings') await settingsSheet(`<button class="ghost sm" data-act="reset">${T.reset}</button>`);
  render();
}
export function initBureau() {
  $('bureau').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) go(b.dataset.go); });
}

/* развязка главы; после первой — предложение второй главы */
export async function finale(c, again) {
  const ch = CHAPTERS[c - 1];
  play('find');
  await ask(`<div class="tag">${T.chapter(c)} · ${ch.title}</div><h1 id="cardTitle">${ch.endTitle}</h1><img class="fin" src="${art(ch.endImg)}" alt="">${ch.endLead ? `<p class="note">${ch.endLead}</p>` : ''}<p>${ch.end}</p>`,
    `<button class="cta" data-go="ok">${T.next}</button>`, { cls: 'result', esc: 'ok' });
  if (again) return;
  M.finaleSeen(c);
  if (c === 1 && !SAVE.campaign.early) await offer();
}
/* замер спроса: «Хочу» записывает событие и открывает главу бесплатно, с пометкой «ранний доступ» */
export async function offer() {
  SAVE.campaign.offerSeen = true; save();
  const pick = await ask(`<div class="tag">${T.early}</div><h1 id="cardTitle">${T.offerTitle(2)}</h1><p><i>${CHAPTERS[1].question}</i></p><p>${T.offerText(CONFIG.offerPrice)}</p>`,
    `<button class="cta" data-go="want">${T.offerWant}</button><button class="ghost" data-go="later">${T.offerLater}</button>`, { esc: 'later' });
  if (pick === 'want') { M.acceptOffer(); toast(T.offerThanks, 3200); }
}

/* ───── полка невостребованного ───── */
function shelfSheet() {
  const FIND_IMG = { note: 'e-note', key: 'e-key', coin: 'e-coin', button: 'e-button' };
  return sheet(() => {
    const Mx = SAVE.meta, ads = M.shelfAdsLeft(), F = Mx.finds;
    if (ads > 0 && Mx.shelf.some(e => M.shelfWait(e) > 0)) offerAd('shelf');
    const suit = Mx.seen.suitcase ? `<div class="suit"><img src="${art(SAVE.campaign.ended.includes(1) ? 'e-suitcase-open' : 'i-suitcase-red')}" alt=""><p>${SAVE.campaign.ended.includes(3) ? T.suitcaseGiven : SAVE.campaign.ended.includes(1) ? T.suitcaseOpen : T.suitcaseWait}</p></div>` : '';
    const tiles = Mx.shelf.map((e, i) => {
      const it = decItem(e.c), w = M.shelfWait(e);
      return `<div class="tile"><span class="pic"><img src="${itemSrc(it.t, it.c)}" alt=""></span><b>${itemName(it)}</b>${w ? `<small>${T.shelfWait(w)}</small>${ads > 0 ? `<button class="mini" data-act="ad:${i}">${T.shelfNow}</button>` : ''}` : `<button class="mini go" data-act="open:${i}">${T.shelfOpen}</button>`}</div>`;
    }).join('');
    const finds = ['key', 'coin', 'button'].filter(k => F[k]).map(k => `<span class="find"><img src="${art(FIND_IMG[k])}" alt=""><b>${T.findNames[k]}</b> × ${F[k]}</span>`).join('');
    return `<h1 id="cardTitle">${T.shelfTitle}</h1>${suit}${Mx.shelf.length ? `<div class="tiles">${tiles}</div>${Mx.shelf.some(e => M.shelfWait(e) > 0) ? `<p class="small">${ads > 0 ? T.adsLeft(ads) : T.shelfAdsOut}</p>` : ''}` : `<p class="small">${T.shelfEmpty}</p>`}
      ${finds || F.note.length ? `<h2>${T.findsTitle}</h2><div class="finds">${finds}</div>${F.note.map(k => `<p class="notep">${NOTES[k]}</p>`).join('')}` : ''}`;
  }, async act => {
    const [kind, i] = act.split(':'), byAd = kind === 'ad';
    if (byAd && !(await watch('shelf'))) return;
    const res = M.shelfOpen(+i, byAd);
    if (!res) return;
    play('find');
    await ask(`<div class="tag">${T.opened}: ${itemName(decItem(res.code))}</div><h1 id="cardTitle">${T.findNames[res.kind]}</h1><img class="fin sm" src="${art(FIND_IMG[res.kind])}" alt=""><p>${res.kind === 'note' ? NOTES[res.note] : T.findText[res.kind]}</p>`,
      `<button class="cta" data-go="ok">${T.ok}</button>`, { esc: 'ok' });
  });
}

/* ───── доска улик и проявка ───── */
export function photoHtml(id) {
  const s = FILMS[id].scene;
  const things = (s.things || []).map(t => `<img src="${art(t.src)}" alt="" style="left:${t.x}%;${t.foot ? 'bottom:0' : `top:${t.y}%`};width:${t.w}%;transform:translate(-50%,${t.foot ? '0' : '-50%'})${t.flip ? ' scaleX(-1)' : ''}">`).join('');
  const hands = s.hands ? `<svg class="ph-hands" viewBox="0 0 100 100" style="left:50%;top:52%;width:58%"><line x1="50" y1="50" x2="50" y2="29" stroke="#3b2416" stroke-width="4.6" stroke-linecap="round" transform="rotate(358.5 50 50)"/><line x1="50" y1="50" x2="50" y2="19" stroke="#3b2416" stroke-width="3" stroke-linecap="round" transform="rotate(342 50 50)"/><circle cx="50" cy="50" r="3.6" fill="#3b2416"/></svg>` : '';
  return `<div class="photo"><div class="ph-in" style="background-image:url(${art(s.bg)});background-position:${s.pos};background-size:${s.zoom ? `${s.zoom * 100}% auto` : 'cover'}">${things}${hands}</div></div>`;
}
function boardSheet() {
  return sheet(() => {
    const Mx = SAVE.meta, f = SAVE.film, now = clock.now(), parts = [`<h1 id="cardTitle">${T.boardTitle}</h1>`];
    M.filmTick();
    if (f.cur) { offerAd('film'); parts.push(`<div class="filmrow"><img src="${art('e-film')}" alt=""><div><b>${T.filmDeveloping}</b><small>${hm(M.filmLeft())}${f.queue.length ? ` · ${T.filmQueued.toLowerCase()}` : ''}</small></div><button class="mini" data-act="skip">${T.filmNow}<br><small>${T.forAd.toLowerCase()}</small></button></div>`); }
    for (const d of f.done.filter(x => !x.opened)) parts.push(`<div class="filmrow ready"><img src="${art('e-film')}" alt=""><div><b>${T.filmReady}</b><small>${FILMS[d.id].title}</small></div><button class="mini go" data-act="open:${d.id}">${T.filmLook}</button></div>`);
    parts.push('<ol class="evl">');
    SHIFTS.forEach(s => {
      const e = EVIDENCE[s.ev];
      parts.push(Mx.evidence.includes(s.ev) ? `<li><span class="pic"><img src="${art(e.img)}" alt=""></span><div><b>${e.title}</b><p>${e.text(now)}</p></div></li>` : `<li class="off"><span class="pic">?</span><div><b>${T.evLocked(s.n)}</b></div></li>`);
    });
    parts.push('</ol>');
    const shots = f.done.filter(x => x.opened);
    if (shots.length) parts.push(`<h2>${T.photos}</h2><div class="shots">${shots.map(d => `<button class="shot" data-act="view:${d.id}">${photoHtml(d.id)}<b>${FILMS[d.id].title}</b></button>`).join('')}</div>`);
    if (!Mx.evidence.length) parts.push(`<p class="small">${T.boardEmpty}</p>`);
    return parts.join('');
  }, async act => {
    const [kind, id] = act.split(':');
    if (kind === 'skip') { if (!(await watch('film'))) return; M.filmSkip(); play('find'); return; }
    if (kind === 'open') M.filmOpen(id);
    await ask(`<div class="tag">${T.filmReady}</div><h1 id="cardTitle">${FILMS[id].title}</h1>${photoHtml(id)}<p>${FILMS[id].text}</p>`, `<button class="cta" data-go="ok">${T.ok}</button>`, { esc: 'ok', cls: 'result' });
  }, { cls: 'board' });
}

/* ───── досье ───── */
function faceHtml(who) {
  const r = RIG[who] && RIG[who].wait, S = 56;
  if (!r) return `<span class="face"></span>`;
  const [hx, hy, hw, hh] = r.head, k = (S * 0.96) / (hw * 448), w = 448 * k, h = 640 * k;
  return `<span class="face"><img src="${art(`p-${who}-wait`)}" alt="" style="width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;left:${(S / 2 - (hx + hw / 2) * w).toFixed(1)}px;top:${(S / 2 - (hy + hh * 0.54) * h).toFixed(1)}px"></span>`;
}
function dossierSheet() {
  return sheet(() => `<h1 id="cardTitle">${T.dossierTitle}</h1><div class="dzl">${Object.keys(WHO).map(who => {
    const d = SAVE.meta.dossier[who], w = WHO[who], info = DOSSIER[who];
    if (!d || !d.met) return `<div class="dz unk">${faceHtml(who)}<div><b>?</b><p>${T.dossierUnknown}</p></div></div>`;
    const facts = info.facts.filter(f => SAVE.campaign.open > f[0]), lost = Object.entries(d.lost).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => ITEM[x[0]][0]);
    return `<div class="dz">${faceHtml(who)}<div><b>${w.name}</b><p>${info.role}</p>${facts.length ? `<ul>${facts.map(f => `<li>${f[1]}</li>`).join('')}</ul>` : ''}
      <small>${T.dossierMet(d.met)}${lost.length ? ` · ${T.dossierLost(w.g)}: ${lost.join(', ')}` : ''}${d.lied.length ? ` · ${T.dossierLied(w.g)}: ${d.lied.map(T.inCase).join(', ')}` : ''}</small></div></div>`;
  }).join('')}</div>`, async () => {});
}

/* ───── смены: главы, повтор, замок ───── */
async function shiftsSheet() {
  let then = null;
  await sheet(() => {
    const total = M.totalStars();
    return `<h1 id="cardTitle">${T.shiftsTitle}</h1><p class="small center">★ ${total} из ${SHIFTS.length * CONFIG.shiftCases * 3}</p>` + CHAPTERS.map(ch => {
      const lock = M.chapterLock(ch.n), ended = SAVE.campaign.ended.includes(ch.n);
      const why = lock === 'prev' ? T.needPrev : lock === 'stars' ? `${T.needStars(CONFIG.chapterStars[ch.n - 1])} (${T.nowStars(total)})` : '';
      const rows = SHIFTS.filter(s => s.chapter === ch.n).map(s => {
        const st = M.shiftStatus(s);
        return `<div class="srow${st === 'locked' ? ' off' : ''}"><div><b>${T.shift(s.n)}</b><small>${T.casesRange(s.from, s.to)}${st !== 'locked' ? ` · ★ ${M.shiftStars(s)} из 15` : ''}</small></div>${st === 'locked' ? `<span>${T.locked}</span>` : `<button class="mini${st === 'open' ? ' go' : ''}" data-act="shift:${s.n}">${st === 'done' ? T.replay : T.play}</button>`}</div>`;
      }).join('');
      return `<section class="chap"><h2>${T.chapter(ch.n)}. ${ch.title}${ch.n === 2 && SAVE.campaign.early ? ` <i class="early">${T.early}</i>` : ''}</h2>${lock ? '' : `<p class="small">${ch.question}</p>`}
        ${lock === 'offer' ? `<div class="offer"><p>${T.offerText(CONFIG.offerPrice)}</p><button class="mini go" data-act="offer">${T.offerWant}</button></div>` : ''}${lock === 'finale' ? `<button class="mini go" data-act="finale:${ch.n - 1}">${ch.n === 2 ? T.openSuitcase : T.next}</button>` : ''}${why ? `<p class="small why">${why}</p>` : ''}
        ${rows}${ended ? `<button class="mini" data-act="again:${ch.n}">${T.finaleAgain}</button>` : ''}</section>`;
    }).join('');
  }, async act => {
    const [kind, arg] = act.split(':');
    if (kind === 'shift') { then = act; return 'close'; }
    if (kind === 'offer') { then = 'offer'; return 'close'; }
    if (kind === 'finale') { then = act; return 'close'; }
    if (kind === 'again') await finale(+arg, true);
  });
  return then;
}
