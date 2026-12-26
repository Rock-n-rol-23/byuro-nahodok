/* «Бюро находок» v2 — запуск и переходы между экранами: стартовая карточка, смена, бюро. */
import { CONFIG, DEBUG, Q, clock } from './config.js?v=523606f';
import { SAVE, save, reset, storage } from './storage.js?v=523606f';
import { platform } from './platform.js?v=523606f';
import { T } from './strings.js?v=523606f';
import * as M from './meta.js?v=523606f';
import { initSound, pauseSound, unlock } from './audio.js?v=523606f';
import { $, ask, applySettings, pressEsc, veilOpen, preload } from './ui.js?v=523606f';
import { initShift, relayout, start, cancelPick, holdTime, debug as shiftDebug } from './shift.js?v=523606f';
import { initBureau, showBureau, render as renderBureau, placeArt, finale } from './bureau.js?v=523606f';

/* смена закончилась или игрок вышел: развязка главы, если пора, и обратно в бюро */
async function afterShift(go) {
  if (go === 'finale' && M.pendingFinale()) { showBureau(); await finale(M.pendingFinale()); }
  showBureau();
}
async function startCard() {
  $('app').dataset.view = 'shift';
  await ask(`<h1 id="cardTitle">${T.title}</h1><p>${T.sub}</p>`, `<button class="cta" data-go="go">${T.open}</button>`);
  unlock();
  start('campaign', 1);
}
function onResize() { relayout(); placeArt(); }

async function boot() {
  initSound(Q.has('mute'), SAVE.settings.sound);
  applySettings();
  await platform.init();
  let campaign = null;
  for (let k = 0; k < 3 && !campaign; k++) {                          /* плохая связь: три попытки, потом честная карточка с повтором */
    try { const r = await fetch('data/cases-campaign.json?v=523606f'); if (r.ok) campaign = await r.json(); } catch (e) { /* пробуем ещё */ }
    if (!campaign) await new Promise(res => setTimeout(res, 400 * (k + 1)));
  }
  if (!campaign) {
    platform.ready();
    await ask(`<h1 id="cardTitle">${T.title}</h1><p>${T.loadFail}</p>`, `<button class="cta" data-go="go">${T.retry}</button>`);
    return location.reload();
  }
  initShift(campaign, afterShift); initBureau();
  relayout();
  addEventListener('resize', onResize);
  if (typeof matchMedia === 'function') matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', applySettings);
  /* реклама и пауза площадки: звук и ввод останавливаются. Скрытую вкладку звук ловит сам */
  /* реклама и пауза площадки: звук молчит, время дела стоит. Время стоит и на скрытой вкладке */
  const hold = () => holdTime(platform.paused || document.hidden);
  platform.onPause(p => { pauseSound(p); $('app').toggleAttribute('data-paused', p); hold(); });
  document.addEventListener('visibilitychange', hold);
  addEventListener('keydown', e => { if (e.key === 'Escape') pressEsc() || cancelPick(); });
  document.addEventListener('pointerdown', unlock, { passive: true });
  SAVE.stats.sessions++; if (!SAVE.stats.first) SAVE.stats.first = clock.now();
  save(); M.filmTick();
  platform.track('session_start', { streak: M.streakNow(), open: SAVE.campaign.open });
  preload(['bureau-room', 'bg-sky', 'bg-train', 'bg-platform']);
  if (DEBUG) window.__lf = { SAVE, save, reset, storage, CONFIG, clock, M, platform, shift: shiftDebug, start, showBureau, renderBureau, relayout: onResize, finale, veil: veilOpen };
  platform.ready();
  if (DEBUG && Q.has('autostart')) return start('campaign', Math.max(1, Math.min(12, +Q.get('shift') || 1)));
  if (SAVE.campaign.open === 1 && !SAVE.meta.shifts && !M.runValid()) return startCard();
  showBureau();
}
boot();
