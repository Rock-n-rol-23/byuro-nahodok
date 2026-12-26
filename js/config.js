/* Все числа баланса и параметры запуска — в одном месте. Логика их только читает. */
const HAS_PAGE = typeof location !== 'undefined';
export const Q = new URLSearchParams(HAS_PAGE ? location.search : '');
export const DEBUG = Q.has('debug');

export const CONFIG = {
  /* смена */
  minutes: 3,              /* минут в смене: часы стартуют с 23:57, неудачная сверка стоит минуту */
  shiftCases: 5,           /* дел в смене */
  tutorialCases: 3,        /* дела 1–3: пассажир сразу возвращает неподходящую вещь, минуты не тратятся */
  checkIntroCase: 4,       /* перед этим делом один экран объясняет сверку по кнопке */
  extraMinutes: 1,         /* сколько раз за смену ролик возвращает минуту после срыва */
  freeChecks: 1,           /* «Проверить одного»: бесплатно за смену, дальше ролик */
  /* темп, мс */
  checkStep: 400,          /* сверка: пауза на пассажира */
  sayFail: 1500,           /* недовольный называет примету */
  arrive: 600,             /* пассажиры пришли: выход снизу по очереди */
  arriveGap: 110,          /* шаг очереди */
  leave: 700,              /* довольные стоят с вещами перед уходом */
  caseStamp: 1200,         /* штамп «Дело закрыто» */
  trainLeave: 1600,        /* поезд трогается */
  speechMax: 3000,         /* текст приметы на экране не дольше */
  /* кампания */
  chapters: 3, chapterCases: 20,
  chapterStars: [0, 26, 60],          /* сколько звёзд нужно, чтобы открыть главу */
  offerPrice: 199,                    /* ₽, замер спроса на главу 2: продажа выключена */
  furnish: [                          /* обстановка бюро за сумму звёзд */
    { id: 'lamp', stars: 12 }, { id: 'plate', stars: 36 }, { id: 'stamp', stars: 70 }, { id: 'clock', stars: 110 }          /* при 2–3 звёздах за дело: дела 4–6, 12–18, 24–35, 37–55. Между ними бюро меняют улики (каждые 5 дел) и вещи на полке */
  ],
  /* ночная смена */
  nightAfterCase: 5,                  /* открывается после дела 5 */
  nightEpoch: [2026, 12, 1],          /* день, от которого считается номер ночной смены */
  streakRewards: [{ days: 3, id: 'bell' }, { days: 7, id: 'radio' }, { days: 14, id: 'lantern' }, { days: 30, id: 'cat' }],
  freezeEveryDays: 7,                 /* заморозка серии: одна в неделю */
  /* плёнка и полка */
  filmHours: 8,                       /* проявка идёт в реальном времени */
  shelfOpenAfterShifts: 3,            /* вещь с полки вскрывается через столько смен */
  shelfAdsPerDay: 3,                  /* или за ролик, не чаще */
  shelfMax: 60,
  /* реклама */
  interstitialFromShift: 2,           /* межстраничная — после итогов смены, начиная со второй смены кампании */
  loadWait: 20000,          /* сколько ждём ночной пакет, прежде чем сказать «нет связи» */
  shareUrl: 'https://rock-n-rol-23.github.io/byuro-nahodok/',   /* адрес игры в карточке «Скопировать результат»; на площадке заменить её страницей */
  metrikaId: 0,                       /* счётчик Яндекс Метрики; 0 — события пишутся только в журнал */
  art: 'img/v2/'
};
/* ?debug=1&fast=1 — проверки идут без пауз: все длительности сжимаются */
if (DEBUG && Q.has('fast')) for (const k of ['checkStep', 'sayFail', 'arrive', 'arriveGap', 'leave', 'caseStamp', 'trainLeave']) CONFIG[k] = Math.max(1, Math.round(CONFIG[k] * 0.03));
export const FAST = DEBUG && Q.has('fast');

/* одни часы на всю игру: в отладке их можно сдвинуть (?debug=1&date=2027-01-05T23:59:50) */
let skew = 0;
if (DEBUG && Q.get('date')) { const t = Date.parse(Q.get('date')); if (!Number.isNaN(t)) skew = t - Date.now(); }
export const clock = {
  now: () => Date.now() + skew,
  date: () => new Date(Date.now() + skew),
  add(ms) { skew += ms; },
  set(t) { const ms = typeof t === 'number' ? t : Date.parse(t); if (Number.isFinite(ms)) skew = ms - Date.now(); }
};
export const HOUR = 3600000, DAY = 86400000;
