/* Звук: короткие синтезированные сигналы и тихий дождь. Файлов нет, всё считает WebAudio.
 * Выключается кнопкой и параметром ?mute=1; на скрытой вкладке и на время рекламы ставится на паузу.
 */
let ctx = null, master = null, rain = null, on = true, held = false;
/* звук идёт, только когда он включён, вкладка видна и площадка не поставила игру на паузу (реклама) */
const sync = () => { if (ctx) (on && !held && !document.hidden ? ctx.resume() : ctx.suspend()); };

/* wanted — настройка игрока из сохранения */
export function initSound(muted, wanted = true) {
  on = wanted && !muted;
  document.addEventListener('visibilitychange', sync);
  return on;
}
export const soundOn = () => on;
export function setSound(v) {
  on = v;
  if (!ctx) return;
  if (v) startRain(); else stopRain();
  sync();
}
/* пауза на время рекламы: пока она стоит, звук не вернёт ни переключение вкладок, ни что-либо ещё */
export function pauseSound(p) { held = p; sync(); }
export const soundState = () => (ctx ? ctx.state : 'none');

/* первый жест игрока разрешает звук */
export function unlock() {
  if (!on || ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  startRain();
}

function tone(freq, to, dur, type, gain, delay = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
}
function noise(dur, cutoff, gain, delay = 0) {
  const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = gain;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
const SFX = {
  take() { tone(620, 860, 0.07, 'sine', 0.16); },                                          /* взял */
  put() { tone(240, 150, 0.1, 'sine', 0.3); noise(0.05, 900, 0.1); },                       /* положил */
  deny() { tone(207, 0, 0.13, 'triangle', 0.2); tone(165, 0, 0.18, 'triangle', 0.2, 0.13); }, /* отказ */
  nod() { tone(523, 0, 0.1, 'sine', 0.18); tone(784, 0, 0.16, 'sine', 0.18, 0.09); },        /* кивок */
  stamp() { noise(0.09, 500, 0.5); tone(95, 60, 0.12, 'sine', 0.45); },                     /* штамп */
  tick() { tone(1150, 0, 0.035, 'square', 0.07); tone(870, 0, 0.05, 'square', 0.07, 0.16); }, /* минута ушла */
  horn() { tone(311, 0, 0.7, 'triangle', 0.13); tone(370, 0, 0.7, 'triangle', 0.11); },      /* гудок */
  find() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0, 0.2, 'sine', 0.15, i * 0.09)); } /* находка */
};
export function play(name) { if (on && ctx && ctx.state === 'running' && SFX[name]) SFX[name](); }

function startRain() {
  if (rain || !ctx || !on) return;
  const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 6 + (Math.random() * 2 - 1) * 0.25; }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.4; g.gain.value = 0.035;
  s.connect(f); f.connect(g); g.connect(master); s.start();
  rain = s;
}
function stopRain() { if (rain) { try { rain.stop(); } catch (e) { /* уже остановлен */ } rain = null; } }

/* Проверка без динамиков: тот же код звука считается в память, тест меряет уровни (tests/sound.py). В игре не вызывается. */
export async function renderSound(name, seconds = 1.2) {
  const keep = { ctx, master, rain, on }, off = new OfflineAudioContext(1, Math.round(44100 * seconds), 44100);
  ctx = off; master = off.createGain(); master.gain.value = 0.5; master.connect(off.destination); rain = null; on = true;
  if (name === 'rain') startRain(); else SFX[name]();
  ({ ctx, master, rain, on } = keep);
  const d = (await off.startRendering()).getChannelData(0);
  let peak = 0, sq = 0, last = 0;
  for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sq += v * v; if (v > 0.003) last = i; }
  return { peak, rms: Math.sqrt(sq / d.length), length: last / 44100 };
}
export const SOUNDS = Object.keys(SFX);
