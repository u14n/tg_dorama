// Каталог сеткой: выбранная подборка целиком — с фильтрами и подгрузкой при прокрутке.

import * as tg from './tg.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import { esc, backButton, cardHtml } from './ui.js';

const root = router.root;

const COUNTRIES = [['KR', 'Корея'], ['CN', 'Китай'], ['JP', 'Япония'], ['TH', 'Таиланд'], ['TW', 'Тайвань']];
const TYPES = [['tv', 'Сериалы'], ['movie', 'Фильмы']];
const SORTS = {
  tv: [['popular', 'Популярные'], ['airing', 'Выходят сейчас'], ['top', 'Лучшие']],
  movie: [['popular', 'Популярные'], ['airing', 'Новые'], ['top', 'Лучшие']],
};
const known = (list, value, fallback) => (list.some(([id]) => id === value) ? value : fallback);

const view = {
  type: 'tv',
  country: 'KR',
  sort: 'popular',
  feed: null,      // { items, page, pages, loading, error, auth }
  scroll: 0,
};
let observer = null;

function resetFeed() {
  view.feed = { items: [], page: 0, pages: 1, loading: false, error: '', auth: false };
  view.scroll = 0;
}

const chip = (kind, value, label, on) =>
  `<button type="button" class="chip" data-act="filter" data-kind="${kind}" data-value="${value}" aria-pressed="${on}">${label}</button>`;

function render() {
  root.innerHTML = `
    <main class="browse">
      ${backButton(tg.hasBackButton)}
      <h1 class="page-title">Каталог</h1>
      <div class="chips" role="group" aria-label="Страна">
        ${COUNTRIES.map(([id, name]) => chip('country', id, name, view.country === id)).join('')}
      </div>
      <div class="chips" role="group" aria-label="Подборка">
        ${TYPES.map(([id, name]) => chip('type', id, name, view.type === id)).join('')}
        <span class="chip-gap" aria-hidden="true"></span>
        ${SORTS[view.type].map(([id, name]) => chip('sort', id, name, view.sort === id)).join('')}
      </div>
      <div class="grid" id="grid">${view.feed.items.map((entry) => cardHtml(entry)).join('')}</div>
      <div id="feed-status"></div>
    </main>`;
  paintStatus();
  if (!view.feed.items.length && !view.feed.loading && !view.feed.error) loadMore();
  else observeMore();
}

function paintStatus() {
  const box = root.querySelector('#feed-status');
  const feed = view.feed;
  if (!box) return;
  if (feed.error) {
    box.innerHTML = `<p class="empty">${esc(feed.error)}</p>` +
      (feed.auth
        ? '<button type="button" class="btn ghost wide" data-act="settings">Открыть настройки</button>'
        : '<button type="button" class="btn ghost wide" data-act="more">Повторить</button>');
  } else if (feed.loading) {
    box.innerHTML = '<p class="feed-wait"><span class="spinner" aria-label="Загрузка"></span></p>';
  } else if (feed.page < feed.pages) {
    box.innerHTML = '<button type="button" class="btn ghost wide" id="more" data-act="more">Показать ещё</button>';
  } else {
    box.innerHTML = feed.items.length ? '' : '<p class="empty">Здесь пока пусто. Попробуйте другую страну или подборку.</p>';
  }
}

async function loadMore() {
  const feed = view.feed;
  if (!feed || feed.loading || (feed.page >= feed.pages && !feed.error)) return;
  feed.loading = true;
  feed.error = '';
  paintStatus();
  let added = 0;
  try {
    const result = await tmdb.discover({ type: view.type, country: view.country, sort: view.sort, page: feed.page + 1 });
    if (view.feed !== feed) return;   // пока грузилось, выбрали другую подборку
    const seen = new Set(feed.items.map((entry) => entry.id));
    const fresh = result.items.filter((entry) => !seen.has(entry.id));
    feed.items.push(...fresh);
    feed.page = result.page;
    feed.pages = result.pages;
    added = fresh.length;
    const grid = router.currentScreen() === 'browse' && root.querySelector('#grid');
    if (grid) grid.insertAdjacentHTML('beforeend', fresh.map((entry) => cardHtml(entry)).join(''));
  } catch (e) {
    if (view.feed !== feed) return;
    feed.error = tmdb.errorText(e);
    feed.auth = e.code === 'auth';
  }
  feed.loading = false;
  if (router.currentScreen() !== 'browse') return;
  paintStatus();
  // Если новая страница ничего не добавила, дальше — только по кнопке (чтобы не уйти в бесконечную подгрузку).
  if (added) observeMore();
}

/** Подгружает следующую страницу, когда кнопка «Показать ещё» приближается к экрану. */
function observeMore() {
  stopObserver();
  const more = root.querySelector('#more');
  if (!more || !('IntersectionObserver' in window)) return;
  observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) loadMore();
  }, { rootMargin: '500px 0px' });
  observer.observe(more);
}

function stopObserver() {
  if (observer) observer.disconnect();
  observer = null;
}

export const screen = {
  enter(params) {
    const type = known(TYPES, params.type, 'tv');
    const country = known(COUNTRIES, params.country, 'KR');
    const sort = known(SORTS.tv, params.sort, 'popular');
    const same = view.feed && view.type === type && view.country === country && view.sort === sort;
    Object.assign(view, { type, country, sort });
    if (!same) resetFeed();
    render();
    const y = view.scroll;
    requestAnimationFrame(() => window.scrollTo(0, y));
  },
  leave() {
    view.scroll = window.scrollY;
    stopObserver();
  },
  actions: {
    more: loadMore,
    settings: () => router.open('settings'),
    detail: (el) => router.open('detail', { type: el.dataset.type, id: Number(el.dataset.id) }),
    filter(el) {
      const { kind, value } = el.dataset;
      if (view[kind] === value) return;
      view[kind] = value;
      // Выбор запоминается в истории: «Назад» со страницы сериала вернёт в ту же подборку.
      router.updateParams({ type: view.type, country: view.country, sort: view.sort });
      resetFeed();
      render();
      window.scrollTo(0, 0);
    },
  },
};

export function init() {
  tmdb.onKeyChange(() => { view.feed = null; });
}
