/* Раскладка экрана дела. Чистая функция: её вызывает страница и тест на матрице экранов.
 * Нижние границы из ТЗ: знак приметы ≥ 30 px, слот ≥ 52 px, зона нажатия ≥ 44 px, фигура пассажира ≥ 45% высоты сцены.
 *
 * Два вида:
 *   stacked (узкое окно): сцена → стойка (приметы и слоты под каждым пассажиром) → стеллаж → нижняя панель;
 *   wide (широкое окно):  слева сцена и стойка, справа стеллаж и нижняя панель.
 * Если стеллаж не помещается, меняется число столбцов и размер ячейки, а не запрещается ориентация.
 */
export const MIN = { sign: 30, slot: 52, tap: 44, cell: 52, figShare: 0.45 };
export const FIELD = { maxW: 1360, maxH: 860 };
const FIG_ASPECT = 448 / 640;                 /* спрайт пассажира: ширина / высота */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* shape: P — пассажиров в деле (2–4), slots — больше всего слотов у одного пассажира (1–3),
 *        clues — больше всего примет у одного пассажира (1–3), cap — сколько вещей вмещает стеллаж смены */
export function layout(W, H, shape) {
  const fw = Math.min(W, FIELD.maxW), fh = Math.min(H, FIELD.maxH);
  if (fw / fh < 1.15) return one(fw, fh, shape, false, fw);
  /* широкое окно: долю левой части подбираем, чтобы прошли все проверки, а фигуры и ячейки были крупнее */
  let best = null;
  for (let share = 0.46; share <= 0.741; share += 0.02) {
    const L = one(fw, fh, shape, true, Math.round(fw * share));
    L.score = Object.values(L.checks).filter(Boolean).length * 1e6 + Math.min(L.figH / fh, 0.56) * 1000 + Math.min(L.cell, 88) * 2 - (L.cols < 3 ? 300 : 0);
    if (!best || L.score > best.score) best = L;
  }
  return best;
}

function one(fw, fh, shape, wide, left) {
  const P = shape.P, n = shape.slots, m = shape.clues, cap = shape.cap;
  const pad = clamp(Math.round(Math.min(fw, fh) * 0.022), 8, 16), gap = clamp(Math.round(pad * 0.6), 5, 10);
  const bar = clamp(Math.round(fh * 0.085), 52, 64);
  const right = wide ? fw - left : fw;

  /* стойка: под каждым пассажиром бумажная бирка с приметами и ряд слотов */
  const colW = left / P, inner = colW - 10;
  const sPer = Math.max(1, Math.min(n, Math.floor((inner + 4) / (MIN.slot + 4)))), sRows = Math.ceil(n / sPer);
  const slotMax = clamp(Math.round(fh * 0.095), 56, 84);
  const slot = clamp(Math.floor((inner - (sPer - 1) * 4) / sPer), MIN.slot, slotMax);
  const gPer = Math.max(1, Math.min(m, Math.floor((inner - 8 + 4) / (MIN.sign + 4)))), gRows = Math.ceil(m / gPer);
  const sign = clamp(Math.floor((inner - 8 - (gPer - 1) * 4) / gPer), MIN.sign, clamp(Math.round(fh * 0.06), 34, 48));
  const ticket = Math.max(MIN.tap, gRows * sign + (gRows - 1) * 4 + 8);          /* квитанцию нажимают: она не ниже зоны нажатия */
  const counter = 5 + ticket + 5 + sRows * slot + (sRows - 1) * 4 + 7;

  /* стеллаж: подбираем число столбцов так, чтобы ячейка была как можно крупнее, а сцене осталось место */
  const sceneMin = Math.max(160, Math.round(fh * 0.27));
  const shelfMaxH = wide ? fh - bar : fh - bar - counter - sceneMin;
  /* ячейка не крупнее удобной: на телефоне сцена с пассажирами важнее высоких полок */
  const cellMax = wide ? clamp(Math.round(fh * 0.16), 60, 132) : clamp(Math.round(fw * 0.185), 60, 92);
  let best = null;
  for (let cols = 2; cols <= 9; cols++) {
    const rows = Math.ceil(cap / cols);
    let cell = Math.min(cellMax, Math.floor((right - 2 * pad - (cols - 1) * gap) / cols));
    if (rows * cell + (rows - 1) * gap + 2 * pad > shelfMaxH) cell = Math.floor((shelfMaxH - 2 * pad - (rows - 1) * gap) / rows);
    if (cell < MIN.cell) continue;
    if (!best || cell > best.cell || (cell === best.cell && rows < best.rows)) best = { cols, rows, cell };
  }
  let fits = true;
  if (!best) {                                   /* совсем тесно: ячейка минимальная, сцена отдаёт место */
    const cols = Math.max(2, Math.floor((right - 2 * pad + gap) / (MIN.cell + gap)));
    best = { cols, rows: Math.ceil(cap / cols), cell: MIN.cell }; fits = false;
  }
  const shelfH = wide ? fh - bar : best.rows * best.cell + (best.rows - 1) * gap + 2 * pad;
  const scene = (wide ? fh : fh - bar - shelfH) - counter;

  /* фигура: обычно соседи перекрываются плечами на четверть; если сцена высокая, а столбцы узкие — сильнее, но лица (средняя треть спрайта) не задеты */
  const font = clamp(Math.round(Math.min(fw, fh * 1.25) * 0.0375), 13, 18);
  const clock = clamp(Math.round(Math.min(scene * 0.2, left * 0.15)), 44, 92);
  /* верхняя полоса сцены занята часами и табличкой смены: головы пассажиров начинаются ниже неё */
  const band = pad + Math.max(clock, Math.round(font * 1.3) + 30) + 8;
  const base = (colW * 1.3) / FIG_ASPECT, most = (colW * 1.62) / FIG_ASPECT;
  const figH = Math.round(Math.min(scene - band, Math.max(base, Math.min(scene * 0.5, most)))), figW = Math.round(figH * FIG_ASPECT);

  const checks = {
    sign: sign >= MIN.sign, slot: slot >= MIN.slot, cell: best.cell >= MIN.cell, tap: Math.min(slot, best.cell, bar - 8, ticket) >= MIN.tap,
    figure: figH / scene >= MIN.figShare, scene: scene >= 150, shelf: fits && best.cols * best.rows >= cap,
    columns: sPer * slot + (sPer - 1) * 4 <= inner + 0.5 && gPer * sign + (gPer - 1) * 4 + 8 <= inner + 0.5,
    /* нижняя панель: две круглые кнопки и между ними кнопка сверки не уже 64 px */
    panel: right - 2 * pad - 2 * Math.max(MIN.tap, bar - 10) - 16 >= 64
  };
  return { wide, fw, fh, left, right, pad, gap, bar, colW, slot, sPer, sRows, sign, gPer, gRows, ticket, counter,
    cols: best.cols, rows: best.rows, cell: best.cell, shelfH, scene, band, figH, figW, clock, font, checks, ok: Object.values(checks).every(Boolean) };
}

/* переменные CSS для страницы */
export function cssVars(L) {
  return {
    '--fw': L.fw + 'px', '--fh': L.fh + 'px', '--left': L.left + 'px', '--right': L.right + 'px', '--pad': L.pad + 'px', '--gap': L.gap + 'px',
    '--bar': L.bar + 'px', '--slot': L.slot + 'px', '--s-per': L.sPer, '--sign': L.sign + 'px', '--g-per': L.gPer, '--ticket': L.ticket + 'px',
    '--counter': L.counter + 'px', '--cols': L.cols, '--cell': L.cell + 'px', '--shelf-h': L.shelfH + 'px', '--scene': L.scene + 'px',
    '--fig-h': L.figH + 'px', '--fig-w': L.figW + 'px', '--clock': L.clock + 'px', '--font': L.font + 'px'
  };
}
