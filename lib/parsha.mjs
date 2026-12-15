// Works out which parsha (or Yom Tov) a vort belongs to.
// 1. Looks for a parsha / Yom Tov name in the title, then the description.
// 2. If none is found, asks Hebcal which parsha is read the coming Shabbos.

// [id, English, Hebrew, sefer, extra spellings...]
const P = [
  ['bereishis', 'Bereishis', 'בראשית', 'Bereishis', 'bereshit', 'bereishit', 'breishis'],
  ['noach', 'Noach', 'נח', 'Bereishis', 'noah'],
  ['lech-lecha', 'Lech Lecha', 'לך לך', 'Bereishis', 'lech lcha'],
  ['vayeira', 'Vayeira', 'וירא', 'Bereishis', 'vayera'],
  ['chayei-sarah', 'Chayei Sarah', 'חיי שרה', 'Bereishis', 'chayei sara', 'chaye sarah'],
  ['toldos', 'Toldos', 'תולדות', 'Bereishis', 'toldot', 'toledos', 'תולדת'],
  ['vayeitzei', 'Vayeitzei', 'ויצא', 'Bereishis', 'vayetzei', 'vayetze', 'vayeitze'],
  ['vayishlach', 'Vayishlach', 'וישלח', 'Bereishis'],
  ['vayeishev', 'Vayeishev', 'וישב', 'Bereishis', 'vayeshev'],
  ['mikeitz', 'Mikeitz', 'מקץ', 'Bereishis', 'miketz', 'miketz'],
  ['vayigash', 'Vayigash', 'ויגש', 'Bereishis', 'ויגיש'],
  ['vayechi', 'Vayechi', 'ויחי', 'Bereishis'],
  ['shemos', 'Shemos', 'שמות', 'Shemos', 'shemot', 'shmos'],
  ['vaeira', "Va'eira", 'וארא', 'Shemos', 'vaera', 'vaeira'],
  ['bo', 'Bo', 'בא', 'Shemos'],
  ['beshalach', 'Beshalach', 'בשלח', 'Shemos', 'bshalach'],
  ['yisro', 'Yisro', 'יתרו', 'Shemos', 'yitro'],
  ['mishpatim', 'Mishpatim', 'משפטים', 'Shemos'],
  ['terumah', 'Terumah', 'תרומה', 'Shemos', 'truma', 'trumah', 'teruma'],
  ['tetzaveh', 'Tetzaveh', 'תצוה', 'Shemos', 'tetzave', 'titzaveh', 'תצווה'],
  ['ki-sisa', 'Ki Sisa', 'כי תשא', 'Shemos', 'ki tisa', 'ki tissa', 'ki sissa'],
  ['vayakhel', 'Vayakhel', 'ויקהל', 'Shemos'],
  ['pekudei', 'Pekudei', 'פקודי', 'Shemos', 'pikudei'],
  ['vayikra', 'Vayikra', 'ויקרא', 'Vayikra'],
  ['tzav', 'Tzav', 'צו', 'Vayikra'],
  ['shemini', 'Shemini', 'שמיני', 'Vayikra', 'shmini'],
  ['tazria', 'Tazria', 'תזריע', 'Vayikra'],
  ['metzora', 'Metzora', 'מצורע', 'Vayikra', 'metzorah', 'מצרע'],
  ['acharei-mos', 'Acharei Mos', 'אחרי מות', 'Vayikra', 'acharei mot', 'acharei'],
  ['kedoshim', 'Kedoshim', 'קדושים', 'Vayikra', 'קדשים'],
  ['emor', 'Emor', 'אמור', 'Vayikra', 'אמר'],
  ['behar', 'Behar', 'בהר', 'Vayikra'],
  ['bechukosai', 'Bechukosai', 'בחוקותי', 'Vayikra', 'bechukotai', 'בחקתי', 'בחוקתי'],
  ['bamidbar', 'Bamidbar', 'במדבר', 'Bamidbar'],
  ['naso', 'Naso', 'נשא', 'Bamidbar', 'nasso'],
  ['behaaloscha', "Beha'aloscha", 'בהעלותך', 'Bamidbar', 'behaalotcha', 'behaaloscha', 'בהעלתך'],
  ['shelach', 'Shelach', 'שלח', 'Bamidbar', 'shlach', 'שלח לך'],
  ['korach', 'Korach', 'קרח', 'Bamidbar', 'קורח'],
  ['chukas', 'Chukas', 'חקת', 'Bamidbar', 'chukat', 'חוקת'],
  ['balak', 'Balak', 'בלק', 'Bamidbar'],
  ['pinchas', 'Pinchas', 'פינחס', 'Bamidbar', 'פנחס'],
  ['matos', 'Matos', 'מטות', 'Bamidbar', 'matot'],
  ['masei', 'Masei', 'מסעי', 'Bamidbar', 'maasei'],
  ['devarim', 'Devarim', 'דברים', 'Devarim', 'dvarim'],
  ['vaeschanan', "Va'eschanan", 'ואתחנן', 'Devarim', 'vaetchanan', 'vaeschanan'],
  ['eikev', 'Eikev', 'עקב', 'Devarim', 'ekev'],
  ['reeh', "Re'eh", 'ראה', 'Devarim', 'reeh', 'reei'],
  ['shoftim', 'Shoftim', 'שופטים', 'Devarim', 'שפטים'],
  ['ki-seitzei', 'Ki Seitzei', 'כי תצא', 'Devarim', 'ki teitzei', 'ki tetzei', 'ki seitzei', 'ki setzei'],
  ['ki-savo', 'Ki Savo', 'כי תבוא', 'Devarim', 'ki tavo', 'כי תבא'],
  ['nitzavim', 'Nitzavim', 'נצבים', 'Devarim', 'ניצבים'],
  ['vayeilech', 'Vayeilech', 'וילך', 'Devarim', 'vayelech'],
  ['haazinu', 'Haazinu', 'האזינו', 'Devarim', "ha'azinu"],
  ['vezos-habracha', "V'zos Habracha", 'וזאת הברכה', 'Devarim', 'vezot haberachah', 'vzos habracha', 'zos habracha'],
];

const H = [
  ['chanukah', 'Chanukah', 'חנוכה', 'chanuka', 'hanukkah', 'hanukah', 'chanukkah'],
  ['purim', 'Purim', 'פורים'],
  ['pesach', 'Pesach', 'פסח', 'passover'],
  ['sefiras-haomer', 'Sefiras HaOmer', 'ספירת העומר', 'sefira', 'sefirah', 'lag baomer', "lag ba'omer", 'ל"ג בעומר'],
  ['shavuos', 'Shavuos', 'שבועות', 'shavuot'],
  ['three-weeks', 'The Three Weeks', 'בין המצרים', 'tisha bav', "tisha b'av", 'three weeks', 'nine days', 'תשעה באב'],
  ['elul', 'Elul', 'אלול'],
  ['rosh-hashana', 'Rosh Hashana', 'ראש השנה', 'rosh hashanah'],
  ['yom-kippur', 'Yom Kippur', 'יום כיפור', 'יום כפור', 'יום הכיפורים'],
  ['sukkos', 'Sukkos', 'סוכות', 'sukkot', 'succos', 'succot', 'סכות'],
  ['simchas-torah', 'Simchas Torah', 'שמחת תורה', 'simchat torah', 'shemini atzeres'],
];

export const SEFARIM = [
  { en: 'Bereishis', he: 'בראשית' },
  { en: 'Shemos', he: 'שמות' },
  { en: 'Vayikra', he: 'ויקרא' },
  { en: 'Bamidbar', he: 'במדבר' },
  { en: 'Devarim', he: 'דברים' },
];

export const PARSHIYOS = P.map(([id, en, he, sefer, ...alt], i) => ({
  id, en, he, sefer, order: i, kind: 'parsha', label: `Parshas ${en}`, names: [en, he, ...alt],
}));
export const YOMIM_TOVIM = H.map(([id, en, he, ...alt]) => ({
  id, en, he, sefer: null, kind: 'yomtov', label: en, names: [en, he, ...alt],
}));
export const GENERAL = { id: 'general', en: 'More vorts', he: '', sefer: null, kind: 'general', label: 'More vorts', names: [] };

const norm = (s) =>
  (s || '')
    .normalize('NFKD')
    .replace(/[֑-ׇ]/g, '') // Hebrew nikud + trop
    .replace(/[‘’'`״"]/g, '')
    .toLowerCase();

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function nameRegex(topic) {
  const alts = topic.names
    .map(norm)
    .sort((a, b) => b.length - a.length)
    .map((n) => escapeRe(n).replace(/[\s-]+/g, '[\\s-]+'));
  return new RegExp(`(?<![\\p{L}])(?:${alts.join('|')})(?![\\p{L}])`, 'u');
}
for (const t of [...PARSHIYOS, ...YOMIM_TOVIM]) t.re = nameRegex(t);

// A few parsha names are also everyday words ("Bo", "Noach", "Shemos", …),
// so a parsha only counts when it follows "Parshas …" or stands at the very start.
const PARSHA_WORD = '(?:parshas|parshat|parsha|parashas|parashat|פרשת|פרשה|פ׳|פ)';
function findParsha(text) {
  const t = norm(text).trim();
  if (!t) return null;
  let best = null;
  for (const p of PARSHIYOS) {
    const alts = p.names.map(norm).sort((a, b) => b.length - a.length)
      .map((n) => escapeRe(n).replace(/[\s-]+/g, '[\\s-]+')).join('|');
    const re = new RegExp(`(?:${PARSHA_WORD}[\\s:–-]+|^)(${alts})(?![\\p{L}])`, 'u');
    const m = t.match(re);
    if (m && (!best || m[1].length > best.len)) best = { p, len: m[1].length };
  }
  return best ? best.p : null;
}
const findYomTov = (text) => YOMIM_TOVIM.find((h) => h.re.test(norm(text))) || null;

export function topicFromText(title, description) {
  return findParsha(title) || findYomTov(title) || findParsha(description) || findYomTov(description) || null;
}

// Removes the "Parshas Vayigash" / "Chanukah" label from the start of a title.
export function stripTopicPrefix(title, topic) {
  let t = (title || '').trim();
  if (!topic || topic.kind === 'general') return t;
  const alts = topic.names
    .sort((a, b) => b.length - a.length)
    .map((n) => escapeRe(n).replace(/[\s-]+/g, '[\\s-]+')).join('|');
  const re = new RegExp(`^(?:${PARSHA_WORD}[\\s:–-]+)?(?:${alts})(?![\\p{L}])[\\s:–—|,-]*`, 'iu');
  const out = t.replace(re, '').trim();
  return out || t;
}

// Hebcal: which parsha is read on the Shabbos on/after this date?
const hebcalCache = new Map();
export async function topicFromHebcal(dateYmd) {
  if (hebcalCache.has(dateYmd)) return hebcalCache.get(dateYmd);
  let found = null;
  try {
    const [y, m, d] = dateYmd.split('-');
    const res = await fetch(
      `https://www.hebcal.com/shabbat?cfg=json&gy=${y}&gm=${m}&gd=${d}&leyning=off&M=off&geo=none`,
      { signal: AbortSignal.timeout(8000) },
    );
    const data = await res.json();
    const item = (data.items || []).find((i) => i.category === 'parashat');
    if (item?.hebrew) {
      const he = norm(item.hebrew.replace(/^פרשת\s+/, ''));
      // Double parshiyos ("מטות־מסעי") file under the first one.
      found = PARSHIYOS.find((p) => he === norm(p.he))
        || PARSHIYOS.find((p) => he.split(/[־-]/)[0].trim() === norm(p.he)) || null;
    }
  } catch { /* offline or Hebcal down: leave untagged */ }
  hebcalCache.set(dateYmd, found);
  return found;
}
