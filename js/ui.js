/* Общие мелочи интерфейса: поиск узлов, карточки поверх игры, всплывающая строка, значки, настройки. */
import { CONFIG } from './config.js?v=523606f';
import { SAVE, save, reset } from './storage.js?v=523606f';
import { T } from './strings.js?v=523606f';
import { setSound, soundOn, unlock } from './audio.js?v=523606f';

export const $ = id => document.getElementById(id);
export const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const art = name => `${CONFIG.art}${name}.webp`;
export const itemSrc = (t, c) => art(`i-${t}-${c}`);
const REDUCE = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
/* спокойный режим: настройка игрока или системная «меньше движения» */
export const calm = () => !!SAVE.settings.calm || REDUCE.matches;
export function applySettings() {
  const app = $('app');
  app.toggleAttribute('data-calm', calm());
  app.toggleAttribute('data-letters', !!SAVE.settings.letters);
}
export const preload = names => { for (const n of names) { const i = new Image(); i.src = art(n); } };
export const starStr = n => '★'.repeat(n) + '☆'.repeat(3 - n);
export const starsRow = (n, of) => `<div class="stars" role="img" aria-label="Звёзд: ${n} из ${of}"><b>★</b> ${n}<small> из ${of}</small></div>`;

export const ICON = {
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17h6M10 20.5h4M12 3.5a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3.5Z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/></svg>',
  shelf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v16M20 4v16M4 11h16M4 19h16M7.5 11V7.5h4V11M13.5 19v-4h4v4"/></svg>',
  board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M8 9.5l4 4 4.5-5"/><circle cx="8" cy="9.5" r="1.1" fill="currentColor"/><circle cx="12" cy="13.5" r="1.1" fill="currentColor"/><circle cx="16.5" cy="8.5" r="1.1" fill="currentColor"/></svg>',
  dossier: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h10l4 4v11H5Z"/><circle cx="12" cy="11" r="2.2"/><path d="M8.3 17c.6-1.7 2-2.6 3.7-2.6s3.1.9 3.7 2.6"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M9 7h10M9 12h10M9 17h10"/><circle cx="5" cy="7" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17" r="1" fill="currentColor"/></svg>'
};

/* ───── карточка поверх игры ───── */
let lastFocus = null, onEsc = null;
const under = on => { for (const s of document.querySelectorAll('.window, .desk, .bureau')) s.inert = on; };
export const veilOpen = () => !$('veil').hidden;
export function openVeil(body, actions, opt = {}) {
  const v = $('veil'), a = document.activeElement;
  if (v.hidden) lastFocus = a && a !== document.body ? a : null;
  v.innerHTML = `<div class="card ${opt.cls || ''}" role="dialog" aria-modal="true" aria-labelledby="cardTitle"><div class="cbody">${body}</div>${actions ? `<div class="cact">${actions}</div>` : ''}</div>`;
  v.hidden = false; v.onclick = null; onEsc = null;
  under(true);                                            /* поле под карточкой не нажимается и не получает фокус */
  const b = v.querySelector('.cact button:not([disabled])') || v.querySelector('button:not([disabled])');
  if (b) b.focus({ preventScroll: true });
  return v;
}
export function closeVeil() {
  const v = $('veil');
  v.hidden = true; v.textContent = ''; v.onclick = null; onEsc = null;
  under(false);
  if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
}
/* карточка с выбором: обещание отдаёт data-go нажатой кнопки; opt.esc — что вернуть по Escape; opt.keep — не закрывать после выбора */
export function ask(body, actions, opt = {}) {
  return new Promise(res => {
    const v = openVeil(body, actions, opt);
    const done = go => { v.onclick = null; onEsc = null; if (!opt.keep) closeVeil(); res(go); };
    v.onclick = e => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) done(b.dataset.go); };
    if (opt.esc) onEsc = () => done(opt.esc);
  });
}
/* лист с живым содержимым: render() отдаёт разметку, on(act, узел) обрабатывает нажатия и может вернуть 'close' */
export function sheet(render, on, opt = {}) {
  return new Promise(res => {
    const paint = () => {
      const top = $('veil').querySelector('.cbody'), y = top ? top.scrollTop : 0;
      const v = openVeil(render(), `<button class="ghost" data-act="close">${T.back}</button>`, { cls: 'sheet ' + (opt.cls || '') });
      v.querySelector('.cbody').scrollTop = y;
      let lock = false;
      v.onclick = async e => {
        const b = e.target.closest('[data-act]');
        if (!b || b.disabled || lock) return;
        if (b.dataset.act === 'close') return finish();
        lock = true;
        const r = await on(b.dataset.act, b);
        lock = false;
        if (r === 'close') return finish();
        if (r !== 'keep') paint();
      };
      onEsc = finish;
    };
    const finish = () => { closeVeil(); res(); };
    paint();
  });
}
export const pressEsc = () => { if (onEsc) { onEsc(); return true; } return false; };

let toastTimer = 0;
export function toast(text, ms = 2400) {
  const t = $('toast');
  t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

/* ───── настройки: звук, буквы цветов, меньше движения ───── */
const toggle = (key, label, on) => `<button class="tgl" role="switch" aria-checked="${on}" data-act="${key}"><span>${label}</span><i></i></button>`;
export function settingsSheet(extra = '') {
  return sheet(
    () => `<h1 id="cardTitle">${T.settings}</h1>${toggle('sound', T.setSound, soundOn())}${toggle('letters', T.setLetters, !!SAVE.settings.letters)}${toggle('calm', T.setCalm, !!SAVE.settings.calm)}
      <h2>${T.help}</h2><p class="small">${T.helpText}</p>${extra}`,
    async act => {
      if (act === 'sound') { setSound(!soundOn()); if (soundOn()) unlock(); SAVE.settings.sound = soundOn(); }          /* настройка звука живёт в общем сохранении, вместе с остальными */
      else if (act === 'letters' || act === 'calm') SAVE.settings[act] = !SAVE.settings[act];
      else if (act === 'reset') {
        const go = await ask(`<h1 id="cardTitle">${T.reset}</h1><p>${T.resetAsk}</p>`, `<button class="cta" data-go="no">${T.cancel}</button><button class="ghost" data-go="yes">${T.reset}</button>`, { esc: 'no' });
        if (go === 'yes') { reset(); location.reload(); return 'keep'; }
      }
      save(); applySettings();
    });
}
