// Каталог: TMDB (The Movie Database) — названия, постеры, описания.
// Работает по ключу TMDB прямо из браузера. Ключ встроен в приложение (js/config.js);
// в настройках его можно заменить своим — свой хранится в браузере и в облачном хранилище Telegram.

import { cloud } from './tg.js';
import { TMDB_KEY } from './config.js';

const BUILT_IN_KEY = String(TMDB_KEY || '').trim();

const API = 'https://api.themoviedb.org/3';
const IMAGES = 'https://image.tmdb.org/t/p/';
const LOCAL_KEY = 'kino.tmdb.key';
const CLOUD_KEY = 'tmdb_key';
const CLEARED = '-';   // пометка в облаке «ключ удалён»: чтобы другое устройство не вернуло его обратно
const CACHE_MS = 10 * 60 * 1000;
const MAX_PAGES = 500;   // больше TMDB не отдаёт

// Жанры TMDB, которые не дорамы: реалити, ток-шоу, новости, детское, мультфильмы, документальное.
const NOT_SERIES = '10764,10767,10763,10762,16,99';
const NOT_FILMS = '16,99';
// Типы сериалов TMDB: только игровые и мини-сериалы — без телешоу, которые идут годами.
const SCRIPTED = '2|4';
// Ключевое слово TMDB «tokusatsu» (японские супергеройские сериалы вроде «Камен Райдера») — это не дорамы.
const NOT_KEYWORDS = '317204';
// «Популярные» — из вышедшего за последние годы; признанная классика попадает в «Лучшие».
const RECENT_YEARS = 6;

// Сколько оценок должно быть у тайтла, чтобы попасть в подборку. Порог отсекает случайные и забытые записи.
// Подобрано по настоящим данным TMDB: у стран с меньшей аудиторией оценок меньше, поэтому и порог ниже.
const MIN_VOTES = {
  tv: {
    popular: { KR: 20, CN: 10, JP: 10, TH: 10, TW: 5 },
    top: { KR: 100, CN: 30, JP: 30, TH: 20, TW: 15 },
  },
  movie: {
    popular: { KR: 50, CN: 20, JP: 30, TH: 15, TW: 15 },
    airing: { KR: 10, CN: 10, JP: 10, TH: 5, TW: 5 },
    top: { KR: 200, CN: 100, JP: 200, TH: 50, TW: 50 },
  },
};
const minVotes = (type, sort, country) => (MIN_VOTES[type][sort] || {})[country] || 10;

// Корейское, китайское, японское или тайское письмо: такое название русскоязычный зритель не прочтёт.
const ASIAN_SCRIPT = /[฀-๿ᄀ-ᇿ぀-ヿ㄰-㆏㐀-䶿一-鿿가-힯]/;
// Приложение показывает только азиатские сериалы и фильмы — Восточная и Юго-Восточная Азия.
// Тайтл считается азиатским по языку оригинала или по стране производства.
const ASIAN_LANGUAGES = new Set(['ko', 'zh', 'cn', 'ja', 'th', 'vi', 'tl', 'id', 'ms']);
const ASIAN_COUNTRIES = new Set(['KR', 'CN', 'TW', 'HK', 'MO', 'JP', 'TH', 'VN', 'PH', 'ID', 'MY', 'SG']);

function isAsian(raw) {
  return ASIAN_LANGUAGES.has(raw.original_language)
    || (Array.isArray(raw.origin_country) && raw.origin_country.some((country) => ASIAN_COUNTRIES.has(country)));
}

/** Название можно прочитать: в нём есть буквы или цифры и нет иероглифов, хангыля, тайского письма. */
export function isReadable(title) {
  return Boolean(title) && /[\p{L}\p{N}]/u.test(title) && !ASIAN_SCRIPT.test(title);
}

let ownKey = '';              // ключ, введённый в настройках; пусто — работает встроенный
let key = BUILT_IN_KEY;       // ключ, с которым уходят запросы
const cache = new Map();      // адрес запроса -> { at, data }
const briefs = new Map();     // 'tv-123' -> краткая карточка: чтобы страница сериала открывалась мгновенно
const keyListeners = new Set();

export class TmdbError extends Error {
  constructor(code) {
    super(code);
    this.code = code;   // 'auth' | 'network' | 'busy' | 'http'
  }
}

/** Понятный текст для ошибки запроса к TMDB. */
export function errorText(error) {
  switch (error && error.code) {
    case 'auth': return 'TMDB не принял ключ. Проверьте его в настройках.';
    case 'network': return 'TMDB не отвечает. Проверьте интернет и попробуйте ещё раз.';
    case 'busy': return 'TMDB просит подождать. Попробуйте через минуту.';
    default: return 'Не получилось загрузить каталог. Попробуйте ещё раз.';
  }
}

// ---------------------------------------------------------------- ключ

export function hasKey() {
  return Boolean(key);
}

/** В настройках введён свой ключ (а не работает встроенный). */
export function hasOwnKey() {
  return Boolean(ownKey);
}

/** Последние символы своего ключа — чтобы в настройках было видно, какой сохранён. */
export function keyHint() {
  return ownKey ? '••••' + ownKey.slice(-4) : '';
}

export function onKeyChange(fn) {
  keyListeners.add(fn);
}

/** Запоминает свой ключ (пустая строка — вернуться к встроенному). */
function applyKey(value) {
  if (value === ownKey) return;
  ownKey = value;
  try {
    if (ownKey) localStorage.setItem(LOCAL_KEY, ownKey);
    else localStorage.removeItem(LOCAL_KEY);
  } catch (e) { /* хранилище недоступно — ключ проживёт до закрытия страницы */ }
  const next = ownKey || BUILT_IN_KEY;
  if (next === key) return;
  key = next;
  cache.clear();
  for (const fn of keyListeners) fn();
}

export function loadKey() {
  try { ownKey = (localStorage.getItem(LOCAL_KEY) || '').trim(); } catch (e) { ownKey = ''; }
  if (ownKey === BUILT_IN_KEY) ownKey = '';   // тот же ключ теперь встроен — отдельно хранить незачем
  key = ownKey || BUILT_IN_KEY;
  return hasKey();
}

/** Сверяет свой ключ с облаком Telegram: введённый на одном устройстве появляется на остальных. */
export async function syncKey() {
  if (!cloud.available) return;
  try {
    const remote = String((await cloud.getMany([CLOUD_KEY]))[CLOUD_KEY] || '').trim();
    if (remote === CLEARED || remote === BUILT_IN_KEY) applyKey('');
    else if (remote) applyKey(remote);
    else if (ownKey) await cloud.set(CLOUD_KEY, ownKey);
  } catch (e) { /* облако недоступно — остаётся ключ с этого устройства */ }
}

/** Проверяет ключ настоящим запросом и сохраняет его. Бросает TmdbError, если ключ не подошёл. */
export async function saveKey(value) {
  const candidate = String(value || '').trim();
  if (!candidate) throw new TmdbError('auth');
  await request('/configuration', {}, { useKey: candidate, fresh: true });
  applyKey(candidate);
  if (cloud.available) cloud.set(CLOUD_KEY, candidate).catch(() => {});
}

export function clearKey() {
  applyKey('');
  if (cloud.available) cloud.set(CLOUD_KEY, CLEARED).catch(() => {});
}

// ---------------------------------------------------------------- запросы

// У TMDB два вида ключей: короткий «API Key» идёт параметром запроса,
// длинный «API Read Access Token» — заголовком Authorization.
const isToken = (value) => value.length > 60 && value.split('.').length === 3;

async function request(path, params = {}, { useKey = key, fresh = false } = {}) {
  if (!useKey) throw new TmdbError('auth');
  const url = new URL(API + path);
  for (const [name, value] of Object.entries({ language: 'ru-RU', ...params })) {
    if (value != null && value !== '') url.searchParams.set(name, value);
  }
  const cacheId = url.href;
  if (!fresh) {
    const hit = cache.get(cacheId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  }

  const init = {};
  if (isToken(useKey)) init.headers = { Authorization: 'Bearer ' + useKey };
  else url.searchParams.set('api_key', useKey);

  let response;
  try {
    response = await fetch(url, init);
  } catch (e) {
    throw new TmdbError('network');
  }
  if (response.status === 401) throw new TmdbError('auth');
  if (response.status === 429) throw new TmdbError('busy');
  if (!response.ok) throw new TmdbError('http');
  const data = await response.json();
  if (!fresh) cache.set(cacheId, { at: Date.now(), data });
  return data;
}

function isoDate(daysFromToday) {
  const d = new Date(Date.now() + daysFromToday * 86400000);
  return d.toISOString().slice(0, 10);
}

/**
 * Краткая карточка из ответа TMDB — одинаковая для сериалов и фильмов.
 * englishTitle — название из английского ответа: запасное, если русского перевода нет.
 */
function brief(raw, forcedType, englishTitle = '') {
  const type = forcedType || raw.media_type;
  if (type !== 'tv' && type !== 'movie') return null;
  const tv = type === 'tv';
  const date = (tv ? raw.first_air_date : raw.release_date) || '';
  const original = (tv ? raw.original_name : raw.original_title) || '';
  const local = (tv ? raw.name : raw.title) || '';
  // Без русского перевода TMDB отдаёт название на языке оригинала. Если это иероглифы — берём английское.
  const title = (isReadable(local) ? local : '') || englishTitle || local || original;
  if (!title || !Number.isInteger(raw.id)) return null;
  const entry = {
    type,
    id: raw.id,
    title,
    originalTitle: original,
    lang: raw.original_language || '',
    asian: isAsian(raw),
    year: Number(date.slice(0, 4)) || null,
    poster: raw.poster_path || null,
    backdrop: raw.backdrop_path || null,   // широкий кадр — для баннера и шапки страницы
    rating: raw.vote_count >= 5 && raw.vote_average > 0 ? Math.round(raw.vote_average * 10) / 10 : null,
  };
  briefs.set(type + '-' + raw.id, entry);
  return entry;
}

/** Страница списка: русский ответ, а к нему английский — ради запасных названий. */
async function listPage(path, params, forcedType) {
  const [data, english] = await Promise.all([
    request(path, params),
    request(path, { ...params, language: 'en-US' }).catch(() => null),
  ]);
  const englishTitles = new Map();
  for (const raw of (english && english.results) || []) {
    englishTitles.set((forcedType || raw.media_type) + '-' + raw.id, raw.name || raw.title || '');
  }
  return {
    items: (data.results || [])
      .map((raw) => brief(raw, forcedType, englishTitles.get((forcedType || raw.media_type) + '-' + raw.id)))
      .filter(Boolean),
    page: data.page || 1,
    pages: Math.min(data.total_pages || 1, MAX_PAGES),
  };
}

// ---------------------------------------------------------------- каталог

const recentFloor = () => (new Date().getFullYear() - RECENT_YEARS) + '-01-01';

const FEEDS = {
  tv: {
    popular: (votes) => ({ sort_by: 'popularity.desc', 'first_air_date.gte': recentFloor(), 'vote_count.gte': votes }),
    // «Выходят сейчас»: сериалы, у которых серии выходили за последние три недели или выйдут на этой.
    airing: () => ({ sort_by: 'popularity.desc', 'air_date.gte': isoDate(-21), 'air_date.lte': isoDate(7), 'vote_count.gte': 1 }),
    top: (votes) => ({ sort_by: 'vote_average.desc', 'vote_count.gte': votes }),
  },
  movie: {
    popular: (votes) => ({ sort_by: 'popularity.desc', 'primary_release_date.gte': recentFloor(), 'vote_count.gte': votes }),
    // Для фильмов это подборка «Новые».
    airing: (votes) => ({ sort_by: 'primary_release_date.desc', 'primary_release_date.lte': isoDate(0), 'vote_count.gte': votes }),
    top: (votes) => ({ sort_by: 'vote_average.desc', 'vote_count.gte': votes }),
  },
};

/** Страница каталога: type — 'tv' | 'movie', country — код страны (KR, CN, JP…), sort — popular | airing | top. */
export function discover({ type, country, sort, page: pageNumber }) {
  const tv = type === 'tv';
  return listPage('/discover/' + type, {
    ...FEEDS[type][sort](minVotes(type, sort, country)),
    with_origin_country: country,
    without_genres: tv ? NOT_SERIES : NOT_FILMS,
    without_keywords: tv ? NOT_KEYWORDS : '',
    with_type: tv ? SCRIPTED : '',
    include_adult: 'false',
    page: pageNumber,
  }, type);
}

/**
 * Поиск по названию — сериалы и фильмы вместе, только азиатские; порядок выдачи TMDB сохраняется.
 * Просматриваются первые три страницы выдачи: на первой азиатских тайтлов может и не оказаться.
 */
export async function search(query) {
  const params = { query, include_adult: 'false' };
  const first = await listPage('/search/multi', { ...params, page: 1 });
  const more = await Promise.all([2, 3]
    .filter((number) => number <= first.pages)
    .map((number) => listPage('/search/multi', { ...params, page: number }).catch(() => null)));
  const seen = new Set();
  const items = [first, ...more].flatMap((page) => (page ? page.items : [])).filter((entry) => {
    const id = entry.type + '-' + entry.id;
    return entry.asian && !seen.has(id) && Boolean(seen.add(id));
  });
  return { items };
}

/** То, что уже известно о сериале из каталога (без запроса). */
export function known(type, id) {
  return briefs.get(type + '-' + id) || null;
}

/** Подробности: описание, жанры, страны, сезоны, ID на IMDb, английское название, похожие тайтлы. */
export async function details(type, id) {
  const raw = await request(`/${type}/${id}`, { append_to_response: 'external_ids,translations,recommendations' });
  const tv = type === 'tv';
  const english = (((raw.translations || {}).translations || []).find((t) => t.iso_639_1 === 'en') || {}).data || {};
  const englishTitle = (tv ? english.name : english.title) || '';
  // Похожие: только азиатские (TMDB любит подмешивать западные сериалы) — сначала на том же языке,
  // потом остальные. Названия — только читаемые: запасного английского в этом ответе нет.
  const recommended = ((raw.recommendations || {}).results || [])
    .map((r) => brief(r, r.media_type || type))
    .filter((entry) => entry && entry.asian && isReadable(entry.title));
  const similar = [
    ...recommended.filter((entry) => entry.lang === raw.original_language),
    ...recommended.filter((entry) => entry.lang !== raw.original_language),
  ].slice(0, 9);
  return {
    ...brief(raw, type, englishTitle),
    englishTitle,
    overview: raw.overview || english.overview || '',
    genres: (raw.genres || []).map((g) => g.name),
    countries: tv ? raw.origin_country || [] : (raw.production_countries || []).map((c) => c.iso_3166_1),
    imdbId: (raw.external_ids || {}).imdb_id || raw.imdb_id || '',
    episodes: tv ? raw.number_of_episodes || null : null,
    // Сезоны без «нулевого» (спецвыпуски) и без пустых.
    seasons: tv
      ? (raw.seasons || []).filter((s) => s.season_number > 0 && s.episode_count > 0).map((s) => ({ number: s.season_number, episodes: s.episode_count }))
      : [],
    runtime: tv ? null : raw.runtime || null,
    status: raw.status || '',
    similar,
  };
}

/** Серии одного сезона: номер, название, описание, кадр, длительность, дата выхода. */
export async function season(id, number) {
  const raw = await request(`/tv/${id}/season/${number}`);
  const today = isoDate(0);
  return (raw.episodes || []).map((e) => ({
    number: e.episode_number,
    name: e.name || '',
    overview: e.overview || '',
    still: e.still_path || null,
    runtime: e.runtime || null,
    date: e.air_date || '',
    aired: !e.air_date || e.air_date <= today,
  }));
}

/** Адрес картинки TMDB. Путь проверяется: в адрес попадает только имя файла. */
export function imageUrl(path, size = 'w342') {
  return typeof path === 'string' && /^\/[\w-]+\.(?:jpe?g|png|webp)$/i.test(path) ? IMAGES + size + path : '';
}
