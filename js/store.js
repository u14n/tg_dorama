// Список «Мои фильмы»: что смотрели, на какой серии и минуте остановились, что в избранном.
//
// Хранится в двух местах:
//  - в браузере (localStorage) — чтобы список появлялся мгновенно и работал вне Telegram;
//  - в облачном хранилище Telegram — чтобы список был одним и тем же на телефоне и компьютере.
// Облако считается главным; локальная копия догоняет его при запуске.

import { cloud } from './tg.js';
import { normalizeLink } from './kodik.js';

const LOCAL_KEY = 'kino.items.v1';
const CLOUD_PREFIX = 'i_';          // ключ в облаке: i_<ключ фильма>
const MAX_ITEMS = 60;
const LOCAL_DELAY_MS = 500;
const LOCAL_LAZY_DELAY_MS = 5000;
const CLOUD_DELAY_MS = 1500;        // обычные изменения
const CLOUD_LAZY_DELAY_MS = 20000;  // позиция просмотра меняется каждую секунду — в облако пишем редко
const QUERY_FIELDS = ['title', 'year', 'types', 'kinopoiskID', 'imdbID', 'shikimoriID', 'mdlID'];

const items = new Map();        // ключ -> запись
const inCloud = new Set();      // ключи, которые точно есть в облаке
const deleted = new Set();      // удалено здесь, но из облака ещё не убрано
const pushTimers = new Map();   // ключ -> { id, due }
const listeners = new Set();
let localTimer = null;
let localDue = 0;
let cloudUsable = cloud.available;

function sanitize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const link = normalizeLink(raw.link);
  const tmdb = raw.tmdb && (raw.tmdb.type === 'tv' || raw.tmdb.type === 'movie') && Number.isInteger(raw.tmdb.id)
    ? { type: raw.tmdb.type, id: raw.tmdb.id }
    : null;
  // Запись без ссылки на плеер бывает только у тайтла из каталога: его отметили звёздочкой, но ещё не открывали.
  if ((!link && !tmdb) || typeof raw.title !== 'string' || !raw.title.trim()) return null;
  const positive = (v) => (Number.isFinite(v) && v >= 0 ? v : null);
  const integer = (v) => (Number.isInteger(v) ? v : null);
  const query = {};
  for (const field of QUERY_FIELDS) {
    if (raw.query && typeof raw.query[field] === 'string') query[field] = raw.query[field].slice(0, 200);
  }
  return {
    title: raw.title.trim().slice(0, 200),
    link,
    query,
    tmdb,
    poster: typeof raw.poster === 'string' && /^\/[\w-]+\.(?:jpe?g|png|webp)$/i.test(raw.poster) ? raw.poster : null,
    year: integer(raw.year),
    tr: raw.tr && raw.tr.id != null ? { id: raw.tr.id, title: String(raw.tr.title || '').slice(0, 80) } : null,
    season: integer(raw.season),
    episode: integer(raw.episode),
    time: positive(raw.time) || 0,
    duration: positive(raw.duration),
    updated: positive(raw.updated) || 0,                              // когда запись меняли — по нему сверяемся с облаком
    watched: positive(raw.watched) || positive(raw.updated) || 0,     // когда смотрели — по нему порядок в списке
    fav: Boolean(raw.fav),
  };
}

function notify() {
  for (const fn of listeners) fn();
}

// ---------------------------------------------------------------- браузер

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
    if (!saved) return;
    for (const [key, raw] of Object.entries(saved.items || {})) {
      const item = sanitize(raw);
      if (item) items.set(key, item);
    }
    for (const key of saved.inCloud || []) inCloud.add(key);
    for (const key of saved.deleted || []) deleted.add(key);
  } catch (e) { /* повреждённая или недоступная копия — начинаем с пустого списка */ }
}

function saveLocalNow() {
  clearTimeout(localTimer);
  localTimer = null;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({
      items: Object.fromEntries(items),
      inCloud: [...inCloud],
      deleted: [...deleted],
    }));
  } catch (e) { /* хранилище недоступно (например, приватный режим) — живём до закрытия страницы */ }
}

function saveLocalSoon(delay = LOCAL_DELAY_MS) {
  const due = Date.now() + delay;
  if (localTimer && localDue <= due) return;
  clearTimeout(localTimer);
  localDue = due;
  localTimer = setTimeout(saveLocalNow, delay);
}

// ---------------------------------------------------------------- облако Telegram

function pushSoon(key, delay) {
  if (!cloudUsable) return;
  const due = Date.now() + delay;
  const current = pushTimers.get(key);
  if (current && current.due <= due) return;
  if (current) clearTimeout(current.id);
  pushTimers.set(key, { due, id: setTimeout(() => pushNow(key), delay) });
}

async function pushNow(key) {
  const current = pushTimers.get(key);
  if (current) {
    clearTimeout(current.id);
    pushTimers.delete(key);
  }
  if (!cloudUsable) return;
  const item = items.get(key);
  try {
    if (item) {
      await cloud.set(CLOUD_PREFIX + key, JSON.stringify(item));
      inCloud.add(key);
    } else {
      await cloud.remove([CLOUD_PREFIX + key]);
      inCloud.delete(key);
      deleted.delete(key);
    }
    saveLocalSoon();
  } catch (e) { /* не получилось — запись остаётся локально и уйдёт в облако при следующем изменении или запуске */ }
}

/** Сверяет локальный список с облаком. Вызывается один раз при запуске. */
export async function sync() {
  if (!cloudUsable) return false;
  let remote;
  try {
    const keys = (await cloud.keys()).filter((k) => k.startsWith(CLOUD_PREFIX));
    const values = keys.length ? await cloud.getMany(keys) : {};
    remote = new Map();
    for (const cloudKey of keys) {
      try {
        const item = sanitize(JSON.parse(values[cloudKey]));
        if (item) remote.set(cloudKey.slice(CLOUD_PREFIX.length), item);
      } catch (e) { /* чужая или испорченная запись — пропускаем */ }
    }
  } catch (e) {
    cloudUsable = false;   // Telegram не ответил: до следующего запуска работаем с локальной копией
    return false;
  }

  for (const [key, theirs] of remote) {
    if (deleted.has(key)) { pushSoon(key, CLOUD_DELAY_MS); continue; }   // удалили здесь — убираем и там
    const mine = items.get(key);
    if (!mine || theirs.updated > mine.updated) items.set(key, theirs);
    else if (mine.updated > theirs.updated) pushSoon(key, CLOUD_DELAY_MS);
  }
  for (const key of [...items.keys()]) {
    if (remote.has(key)) continue;
    if (inCloud.has(key)) items.delete(key);      // было в облаке и пропало — удалили на другом устройстве
    else pushSoon(key, CLOUD_DELAY_MS);           // создано, пока облако было недоступно
  }
  for (const key of [...deleted]) {
    if (!remote.has(key)) deleted.delete(key);
  }
  inCloud.clear();
  for (const key of remote.keys()) {
    if (!deleted.has(key)) inCloud.add(key);
  }
  saveLocalSoon();
  notify();
  return true;
}

// ---------------------------------------------------------------- работа со списком

export function subscribe(fn) {
  listeners.add(fn);
}

export function get(key) {
  const item = items.get(key);
  return item ? { key, ...item } : null;
}

/** Все записи; то, что смотрели последним, — сверху. */
export function list() {
  return [...items.entries()]
    .map(([key, item]) => ({ key, ...item }))
    .sort((a, b) => b.watched - a.watched);
}

/**
 * Создаёт или дополняет запись.
 * lazy: true — для позиции просмотра: без перерисовки списка и с редкой записью в облако.
 * touch: true — запись «только что смотрели»: поднимается наверх списка.
 */
export function put(key, patch, { lazy = false, touch = false } = {}) {
  const previous = items.get(key);
  const now = Date.now();
  const next = sanitize({
    ...(previous || {}),
    ...patch,
    updated: now,
    watched: touch || !previous ? now : previous.watched,
  });
  if (!next) return null;
  items.set(key, next);
  deleted.delete(key);
  if (!previous) prune(key);
  saveLocalSoon(lazy ? LOCAL_LAZY_DELAY_MS : LOCAL_DELAY_MS);
  pushSoon(key, lazy ? CLOUD_LAZY_DELAY_MS : CLOUD_DELAY_MS);
  if (!lazy) notify();
  return { key, ...next };
}

export function remove(key) {
  if (!items.delete(key)) return;
  if (cloudUsable || inCloud.has(key)) deleted.add(key);
  saveLocalSoon();
  pushSoon(key, 0);
  notify();
}

/** Сразу дописывает всё отложенное: при паузе, уходе со страницы, сворачивании. */
export function flush() {
  for (const key of [...pushTimers.keys()]) pushNow(key);
  if (localTimer) saveLocalNow();
}

/** Держит список в разумных пределах: убирает самые давние записи, кроме избранных и только что добавленной. */
function prune(keepKey) {
  if (items.size <= MAX_ITEMS) return;
  const oldestFirst = [...items.entries()].sort((a, b) => a[1].watched - b[1].watched);
  for (const [key, item] of oldestFirst) {
    if (items.size <= MAX_ITEMS) break;
    if (item.fav || key === keepKey) continue;
    items.delete(key);
    if (cloudUsable || inCloud.has(key)) deleted.add(key);
    pushSoon(key, 0);
  }
}
