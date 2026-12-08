// Главная: баннер с дорамой дня и горизонтальные полки.

import * as store from './store.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import { esc, icons, tabbarHtml, tileHtml, itemTileHtml, skeletonTiles } from './ui.js';

const root = router.root;

// Полки главной. feed — что запрашивать у каталога; ranked — «топ-10» с крупными цифрами.
const SHELVES = [
  { id: 'top-kr', title: 'Топ-10 корейских дорам', feed: { type: 'tv', country: 'KR', sort: 'popular' }, ranked: true },
  { id: 'airing-kr', title: 'Выходят сейчас', feed: { type: 'tv', country: 'KR', sort: 'airing' } },
  { id: 'best-kr', title: 'Лучшие корейские дорамы', feed: { type: 'tv', country: 'KR', sort: 'top' } },
  { id: 'cn', title: 'Китайские дорамы', feed: { type: 'tv', country: 'CN', sort: 'popular' } },
  { id: 'jp', title: 'Японские дорамы', feed: { type: 'tv', country: 'JP', sort: 'popular' } },
  { id: 'th', title: 'Тайские дорамы', feed: { type: 'tv', country: 'TH', sort: 'popular' } },
  { id: 'tw', title: 'Тайваньские дорамы', feed: { type: 'tv', country: 'TW', sort: 'popular' } },
  { id: 'movies-kr', title: 'Корейские фильмы', feed: { type: 'movie', country: 'KR', sort: 'popular' } },
];
// Быстрые переходы в каталог под баннером.
const QUICK = [
  ['Корея', { type: 'tv', country: 'KR', sort: 'popular' }],
  ['Китай', { type: 'tv', country: 'CN', sort: 'popular' }],
  ['Япония', { type: 'tv', country: 'JP', sort: 'popular' }],
  ['Таиланд', { type: 'tv', country: 'TH', sort: 'popular' }],
  ['Тайвань', { type: 'tv', country: 'TW', sort: 'popular' }],
  ['Фильмы', { type: 'movie', country: 'KR', sort: 'popular' }],
];
const HERO_SHELF = SHELVES[0];
const HERO_POOL = 6;   // баннер выбирается из первых мест топа и меняется раз в день

const shelves = new Map();   // id полки -> { status: 'idle' | 'loading' | 'ready' | 'error', items, error, auth }
let observer = null;
let scroll = 0;

function shelf(id) {
  if (!shelves.has(id)) shelves.set(id, { status: 'idle', items: [], error: '', auth: false });
  return shelves.get(id);
}

const feedAttrs = (feed) => `data-type="${feed.type}" data-country="${feed.country}" data-sort="${feed.sort}"`;

// ---------------------------------------------------------------- баннер

function paintHero() {
  const box = root.querySelector('#hero');
  if (!box) return;
  const state = shelf(HERO_SHELF.id);
  if (state.status === 'error') {
    box.innerHTML = `
      <div class="hero-info">
        <p class="hero-meta">${esc(state.error)}</p>
        <div class="hero-actions">
          <button type="button" class="btn play" data-act="${state.auth ? 'settings' : 'retry'}" data-shelf="${HERO_SHELF.id}">${state.auth ? 'Открыть настройки' : 'Повторить'}</button>
        </div>
      </div>`;
    return;
  }
  if (state.status !== 'ready' || !state.items.length) {
    box.innerHTML = '<div class="hero-wait"><span class="spinner" aria-label="Загрузка"></span></div>';
    return;
  }
  const pool = state.items.slice(0, HERO_POOL).filter((entry) => entry.poster || entry.backdrop);
  const entry = pool.length ? pool[Math.floor(Date.now() / 86400000) % pool.length] : state.items[0];
  const tall = tmdb.imageUrl(entry.poster, 'w780');
  const tallLight = tmdb.imageUrl(entry.poster, 'w500');   // для экранов попроще — вдвое легче
  const wide = tmdb.imageUrl(entry.backdrop, 'w1280');
  const meta = [entry.year, entry.rating ? '★ ' + entry.rating.toFixed(1) : '', 'Южная Корея'].filter(Boolean).join(' · ');
  const ids = `data-type="${entry.type}" data-id="${entry.id}"`;
  box.innerHTML = `
    ${tall || wide ? `<picture>
      ${wide && tall ? `<source media="(min-width: 700px)" srcset="${esc(wide)}">` : ''}
      <img src="${esc(tall || wide)}" ${tall ? `srcset="${esc(tallLight)} 500w, ${esc(tall)} 780w" sizes="100vw"` : ''} alt="">
    </picture>` : ''}
    <div class="hero-info">
      <h1 class="hero-title">${esc(entry.title)}</h1>
      <p class="hero-meta">${esc(meta)}</p>
      <div class="hero-actions">
        <button type="button" class="btn play" data-act="hero-play" ${ids}>${icons.play} Смотреть</button>
        <button type="button" class="btn ghost" data-act="detail" ${ids}>${icons.info} Подробнее</button>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- полки каталога

function shelfShell(def) {
  return `
    <section class="shelf" data-shelf="${def.id}">
      <h2 class="shelf-head">
        <button type="button" class="shelf-title" data-act="browse" ${feedAttrs(def.feed)}>${esc(def.title)}${icons.chevron}</button>
      </h2>
      <div class="rail${def.ranked ? ' ranked' : ''}" id="rail-${def.id}"></div>
    </section>`;
}

function paintShelf(def) {
  const rail = root.querySelector('#rail-' + def.id);
  if (!rail) return;
  const state = shelf(def.id);
  if (state.status === 'ready') {
    rail.innerHTML = state.items.length
      ? state.items.map((entry, i) => tileHtml(entry, { rank: def.ranked ? i + 1 : 0 })).join('')
      : '<p class="rail-note">Здесь пока пусто.</p>';
  } else if (state.status === 'error') {
    rail.innerHTML = `<p class="rail-note">${esc(state.error)} <button type="button" class="link" data-act="${state.auth ? 'settings' : 'retry'}" data-shelf="${def.id}">${state.auth ? 'Открыть настройки' : 'Повторить'}</button></p>`;
  } else {
    rail.innerHTML = skeletonTiles();
  }
}

async function loadShelf(def) {
  const state = shelf(def.id);
  if (state.status === 'loading' || state.status === 'ready') return;
  state.status = 'loading';
  try {
    const result = await tmdb.discover({ ...def.feed, page: 1 });
    state.items = def.ranked ? result.items.slice(0, 10) : result.items;
    state.status = 'ready';
  } catch (e) {
    state.status = 'error';
    state.error = tmdb.errorText(e);
    state.auth = e.code === 'auth';
  }
  if (shelves.get(def.id) !== state || router.currentScreen() !== 'home') return;
  paintShelf(def);
  if (def === HERO_SHELF) paintHero();
}

/** Полки загружаются по мере прокрутки: запрос уходит, когда полка приближается к экрану. */
function observeShelves() {
  stopObserver();
  if (!('IntersectionObserver' in window)) {
    SHELVES.forEach(loadShelf);
    return;
  }
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      const def = SHELVES.find((s) => s.id === entry.target.dataset.shelf);
      if (def) loadShelf(def);
    }
  }, { rootMargin: '300px 0px' });
  root.querySelectorAll('.shelf[data-shelf]').forEach((el) => {
    if (shelf(el.dataset.shelf).status === 'idle') observer.observe(el);
  });
}

function stopObserver() {
  if (observer) observer.disconnect();
  observer = null;
}

// ---------------------------------------------------------------- свои полки: «Продолжить» и «Мой список»

function mineShelvesHtml() {
  const all = store.list();
  const watching = all.filter((item) => item.link && (item.episode != null || item.time > 0)).slice(0, 12);
  const saved = all.filter((item) => item.fav).slice(0, 12);
  const block = (title, tiles) => `
    <section class="shelf">
      <h2 class="shelf-head"><button type="button" class="shelf-title" data-act="mine">${title}${icons.chevron}</button></h2>
      <div class="rail">${tiles}</div>
    </section>`;
  return (watching.length ? block('Продолжить просмотр', watching.map((item) => itemTileHtml(item, { progress: true })).join('')) : '') +
    (saved.length ? block('Мой список', saved.map((item) => itemTileHtml(item)).join('')) : '');
}

// ---------------------------------------------------------------- экран

function render() {
  const catalog = tmdb.hasKey();
  root.innerHTML = `
    <main class="home">
      <header class="topbar">
        <span class="brand">ДОРАМА</span>
        <button type="button" class="icon-btn" data-act="settings" aria-label="Настройки">${icons.gear}</button>
      </header>
      ${catalog ? `
        <section class="hero" id="hero"></section>
        <div class="chips">
          ${QUICK.map(([label, feed]) => `<button type="button" class="chip" data-act="browse" ${feedAttrs(feed)}>${label}</button>`).join('')}
        </div>
      ` : `
        <section class="welcome">
          <h1>Дорамы и фильмы Азии</h1>
          <p>Добавьте ключ TMDB — и здесь появится каталог с постерами: топ Кореи, новинки, дорамы Китая, Японии, Таиланда и Тайваня.</p>
          <button type="button" class="btn play" data-act="settings">Добавить ключ TMDB</button>
          <p class="hint">Без ключа тоже можно смотреть: откройте «Поиск» и введите точное название или ссылку на фильм.</p>
        </section>
      `}
      <div id="mine-shelves">${mineShelvesHtml()}</div>
      ${catalog ? SHELVES.map(shelfShell).join('') : ''}
    </main>
    ${tabbarHtml('home')}`;
  if (!catalog) return;
  paintHero();
  SHELVES.forEach(paintShelf);
  loadShelf(HERO_SHELF);
  observeShelves();
}

function openItem(key) {
  const item = store.get(key);
  if (!item) return;
  if (item.link) router.open('watch', { key: item.key });
  else if (item.tmdb) router.open('detail', item.tmdb);   // в списке, но ещё не открывали
}

export const screen = {
  enter() {
    render();
    const y = scroll;
    requestAnimationFrame(() => window.scrollTo(0, y));
  },
  leave() {
    scroll = window.scrollY;
    stopObserver();
  },
  actions: {
    settings: () => router.open('settings'),
    mine: () => router.switchTab('mine'),
    detail: (el) => router.open('detail', { type: el.dataset.type, id: Number(el.dataset.id) }),
    // «Смотреть» на баннере: открываем страницу тайтла и сразу ищем для него плеер.
    'hero-play': (el) => router.open('detail', { type: el.dataset.type, id: Number(el.dataset.id), autoplay: true }),
    browse: (el) => router.open('browse', { type: el.dataset.type, country: el.dataset.country, sort: el.dataset.sort }),
    open: (el) => openItem(el.dataset.key),
    retry(el) {
      const def = SHELVES.find((s) => s.id === el.dataset.shelf);
      if (!def) return;
      shelf(def.id).status = 'idle';
      paintShelf(def);
      if (def === HERO_SHELF) paintHero();
      loadShelf(def);
    },
  },
};

/** Подписки, которые живут всё время работы приложения. */
export function init() {
  store.subscribe(() => {
    const box = router.currentScreen() === 'home' && root.querySelector('#mine-shelves');
    if (box) box.innerHTML = mineShelvesHtml();
  });
  tmdb.onKeyChange(() => {
    shelves.clear();
    scroll = 0;
    if (router.currentScreen() === 'home') render();
  });
}
