/* Слой площадки. Игра знает только четыре вызова: ready(), showRewarded(point), showInterstitial(), track(event, params).
 * На Яндекс Играх работает их SDK; вне площадки — заглушка, которая сразу выдаёт награду.
 * На время рекламы и паузы площадки звук и таймеры игры останавливаются (подписка onPause).
 */
import { CONFIG, DEBUG, Q } from './config.js?v=523606f';

/* 11 событий из ТЗ: других имён в аналитику не уходит */
export const EVENTS = ['session_start', 'case_start', 'check', 'case_finish', 'shift_fail', 'hint_used', 'ad_offer', 'ad_rewarded', 'daily_finish', 'film_opened', 'offer_click'];
/* точки рекламы за вознаграждение */
export const POINTS = ['hint_owner', 'hint_check', 'minute', 'film', 'shelf', 'freeze'];

const listeners = new Set();
let ysdk = null, paused = false, adOpen = false, readySent = false;
const state = { name: 'stub', ads: 'grant', log: [], shown: { rewarded: 0, interstitial: 0 } };   /* ads: grant | skip | fail — поведение заглушки, для проверок */

function setPaused(p) { if (p === paused) return; paused = p; for (const fn of listeners) try { fn(p); } catch (e) { console.error(e); } }
const onYandex = () => typeof location !== 'undefined' && (/(^|\.)yandex\.|\.ya\.ru$|yandex\.net$/.test(location.hostname) || Q.get('platform') === 'yandex');

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}

export const platform = {
  get name() { return state.name; },
  get paused() { return paused; },
  get log() { return state.log; },
  get shown() { return state.shown; },
  /* подписка на паузу: реклама, пауза площадки. Скрытую вкладку игра ловит сама */
  onPause(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  async init() {
    if (!onYandex()) return;
    try {
      await loadScript('/sdk.js');                                    /* на площадке SDK лежит рядом с игрой */
      ysdk = await window.YaGames.init();
      state.name = 'yandex';
      ysdk.on && ysdk.on('game_api_pause', () => setPaused(true));
      ysdk.on && ysdk.on('game_api_resume', () => { if (!adOpen) setPaused(false); });
    } catch (e) { ysdk = null; state.name = 'stub'; }
  },
  /* игра загружена и готова к первому действию */
  ready() {
    if (readySent) return; readySent = true;
    try { ysdk && ysdk.features && ysdk.features.LoadingAPI && ysdk.features.LoadingAPI.ready(); } catch (e) { /* площадка не ответила — играем дальше */ }
  },
  /* разметка игрового процесса для площадки */
  gameplay(on) {
    try { const g = ysdk && ysdk.features && ysdk.features.GameplayAPI; if (g) (on ? g.start() : g.stop()); } catch (e) { /* не критично */ }
  },

  /* ролик за вознаграждение. Обещание отдаёт true только если ролик досмотрен: награда выдаётся по нему */
  showRewarded(point) {
    if (adOpen) return Promise.resolve(null);                         /* реклама уже на экране: второе нажатие не запускает второй ролик и не даёт второй награды */
    state.shown.rewarded++;
    return new Promise(resolve => {
      let rewarded = false, done = false;
      const finish = () => { if (done) return; done = true; adOpen = false; setPaused(false); if (rewarded) platform.track('ad_rewarded', { point }); resolve(rewarded); };
      adOpen = true; setPaused(true);
      if (!ysdk) {
        if (state.ads === 'grant') rewarded = true;
        return setTimeout(finish, state.ads === 'grant' ? 0 : 30);
      }
      try {
        ysdk.adv.showRewardedVideo({ callbacks: { onRewarded: () => { rewarded = true; }, onClose: finish, onError: finish } });
      } catch (e) { finish(); }
      setTimeout(finish, 180000);                                     /* страховка: если площадка не ответила, игра не останется на паузе навсегда */
    });
  },
  /* межстраничная реклама: частоту ограничивает площадка */
  showInterstitial() {
    state.shown.interstitial++;
    return new Promise(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; adOpen = false; setPaused(false); resolve(); };
      if (!ysdk) return resolve();
      adOpen = true; setPaused(true);
      try { ysdk.adv.showFullscreenAdv({ callbacks: { onClose: finish, onError: finish } }); } catch (e) { finish(); }
      setTimeout(finish, 60000);                                      /* страховка: игра не зависнет, если площадка не ответила */
    });
  },

  /* событие аналитики: журнал в памяти (для проверок) и Метрика, если задан счётчик */
  track(event, params = {}) {
    if (!EVENTS.includes(event)) { if (DEBUG) console.warn('[event] неизвестное событие', event); return; }
    state.log.push({ event, params, t: Date.now() });
    if (state.log.length > 400) state.log.shift();
    if (DEBUG) console.debug('[event]', event, params);
    try { if (CONFIG.metrikaId && typeof window.ym === 'function') window.ym(CONFIG.metrikaId, 'reachGoal', event, params); } catch (e) { /* аналитика не должна ронять игру */ }
  },

  /* только для проверок: поведение заглушки рекламы */
  _stub(mode) { state.ads = mode; }
};
