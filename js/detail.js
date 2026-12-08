// Страница сериала или фильма из каталога: кадр, описание, серии, похожие и кнопка «Смотреть».

import * as tg from './tg.js';
import * as store from './store.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import { findPlayer, KODIK_TYPES } from './kodik.js';
import { esc, icons, backButton, episodeText, percent, plural, cardHtml } from './ui.js';

const root = router.root;
const STATUS = { 'Returning Series': 'выходит', Ended: 'завершён', Canceled: 'закрыт', 'In Production': 'снимается', Planned: 'анонс' };
// Привычные названия вместо официальных («Республика Корея», «Соединённые Штаты»).
const COUNTRY_NAMES = { KR: 'Южная Корея', KP: 'Северная Корея', US: 'США', GB: 'Великобритания', HK: 'Гонконг' };

let view = null;   // { type, id, autoplay, data, error, busy, notice, season, episodes, episodesError }
let regionNames = null;
try { regionNames = new Intl.DisplayNames(['ru'], { type: 'region' }); } catch (e) { /* покажем коды стран */ }

const itemKey = (type, id) => (type === 'tv' ? 'tv-' : 'mv-') + id;

function countryName(code) {
  if (COUNTRY_NAMES[code]) return COUNTRY_NAMES[code];
  try { return regionNames ? regionNames.of(code) : code; } catch (e) { return code; }
}

function dayText(date) {
  const d = new Date(date + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

/**
 * Ищет плеер Kodik для тайтла из каталога: сначала по ID на IMDb, потом по названиям.
 * Название всегда уточняется годом и типом (сериал/фильм), иначе легко попасть на одноимённое чужое.
 */
export async function findPlayerFor(d) {
  const types = KODIK_TYPES[d.type];
  // Иероглифами Kodik не ищет — берём только названия кириллицей и латиницей.
  const titles = [...new Set([d.title, d.englishTitle, d.originalTitle].filter(tmdb.isReadable))];
  const attempts = [];
  if (d.imdbId) attempts.push({ imdbID: d.imdbId, types });
  if (d.year) {
    for (const title of titles) attempts.push({ title, year: String(d.year), types });
    // Год выхода в разных базах иногда расходится на единицу.
    for (const year of [d.year - 1, d.year + 1]) {
      if (titles[0]) attempts.push({ title: titles[0], year: String(year), types });
    }
  } else {
    for (const title of titles) attempts.push({ title, types });
  }
  for (const query of attempts) {
    const result = await findPlayer(query);
    if (result.found) return { link: result.link, query };
  }
  return null;
}

// ---------------------------------------------------------------- страница

function render() {
  const d = view.data || tmdb.known(view.type, view.id) || {};
  const wide = tmdb.imageUrl(d.backdrop, 'w780');
  const wider = tmdb.imageUrl(d.backdrop, 'w1280');
  const tall = tmdb.imageUrl(d.poster, 'w780');
  const picture = wide
    ? `<img src="${esc(wide)}" srcset="${esc(wide)} 780w, ${esc(wider)} 1280w" sizes="100vw" alt="">`
    : (tall ? `<img class="from-poster" src="${esc(tall)}" alt="">` : '');
  root.innerHTML = `
    <main class="detail">
      <div class="backdrop">
        ${picture}
        ${backButton(tg.hasBackButton, { over: true })}
      </div>
      <h1 class="detail-title">${esc(d.title || 'Загрузка…')}</h1>
      <p class="facts" id="d-facts" hidden></p>
      <button type="button" class="btn play wide" data-act="play" id="d-play"></button>
      <button type="button" class="btn ghost wide" data-act="fav" id="d-fav"></button>
      ${tg.inTelegram ? '<button type="button" class="btn ghost wide" data-act="browser">Открыть в браузере</button>' : ''}
      <div id="d-notice" class="notice" role="status" hidden></div>
      <div id="d-body"></div>
      <div id="d-episodes"></div>
      <div id="d-similar"></div>
    </main>`;
  paintHead();
  paintBody();
  paintEpisodes();
  paintSimilar();
}

function paintHead() {
  if (!view) return;
  const full = view.data;
  const d = full || tmdb.known(view.type, view.id);
  const item = store.get(itemKey(view.type, view.id));

  const facts = root.querySelector('#d-facts');
  if (facts && d) {
    const parts = [d.year, d.rating ? '★ ' + d.rating.toFixed(1) : ''];
    if (full) {
      parts.push(full.countries.slice(0, 2).map(countryName).join(', '));
      if (full.episodes) parts.push(full.episodes + ' ' + plural(full.episodes, 'серия', 'серии', 'серий'));
      if (full.runtime) parts.push(full.runtime + ' мин');
      parts.push(STATUS[full.status] || '');
    }
    facts.textContent = parts.filter(Boolean).join(' · ');
    facts.hidden = !facts.textContent;
  }

  const play = root.querySelector('#d-play');
  if (play) {
    const started = Boolean(item && item.link);
    const label = started && (item.episode != null || item.time > 0)
      ? ['Продолжить', episodeText(item)].filter(Boolean).join(' · ')
      : 'Смотреть';
    play.disabled = view.busy || (!full && !started);
    play.innerHTML = view.busy ? '<span class="spinner"></span> Ищу плеер…' : icons.play + ' ' + esc(label);
  }

  const fav = root.querySelector('#d-fav');
  if (fav) {
    const on = Boolean(item && item.fav);
    fav.innerHTML = (on ? icons.check : icons.plus) + (on ? ' В моём списке' : ' Мой список');
    fav.setAttribute('aria-pressed', String(on));
    fav.disabled = !d;
  }

  const notice = root.querySelector('#d-notice');
  if (notice) {
    notice.textContent = view.notice;
    notice.hidden = !view.notice;
  }
}

function paintBody() {
  const body = root.querySelector('#d-body');
  if (!body || !view) return;
  const d = view.data;
  if (view.error) {
    body.innerHTML = `<p class="empty">${esc(view.error)}</p><button type="button" class="btn ghost wide" data-act="retry">Повторить</button>`;
  } else if (!d) {
    body.innerHTML = '<p class="feed-wait"><span class="spinner" aria-label="Загрузка"></span></p>';
  } else {
    const credits = [
      d.genres.length ? 'Жанры: ' + d.genres.join(', ') : '',
      d.originalTitle && d.originalTitle !== d.title ? 'В оригинале: ' + d.originalTitle : '',
    ].filter(Boolean);
    body.innerHTML = `
      <p class="overview">${esc(d.overview || 'Описания пока нет.')}</p>
      ${credits.map((line) => `<p class="credits">${esc(line)}</p>`).join('')}`;
  }
}

// ---------------------------------------------------------------- серии

function episodeHtml(e, item) {
  const current = Boolean(item && item.episode === e.number && (item.season || 1) === view.season);
  const pct = current ? percent(item) : 0;
  const still = tmdb.imageUrl(e.still, 'w300');
  const sub = e.aired ? (e.runtime ? e.runtime + ' мин' : '') : ['выйдет', dayText(e.date)].filter(Boolean).join(' ');
  return `
    <button type="button" class="episode${current ? ' current' : ''}" data-act="episode" data-episode="${e.number}" ${e.aired ? '' : 'disabled'}>
      <span class="still">
        ${still ? `<img src="${esc(still)}" alt="" loading="lazy" decoding="async">` : ''}
        ${e.aired ? `<span class="still-play">${icons.play}</span>` : ''}
        ${pct ? `<span class="bar"><i style="width:${pct}%"></i></span>` : ''}
      </span>
      <span class="ep-text">
        <span class="ep-title">${e.number}. ${esc(e.name || 'Серия ' + e.number)}</span>
        ${sub ? `<span class="ep-sub">${esc(sub)}</span>` : ''}
        ${e.overview ? `<span class="ep-over">${esc(e.overview)}</span>` : ''}
      </span>
    </button>`;
}

function paintEpisodes() {
  const box = root.querySelector('#d-episodes');
  if (!box || !view) return;
  const d = view.data;
  if (!d || d.type !== 'tv' || !d.seasons.length) {
    box.innerHTML = '';
    return;
  }
  const item = store.get(itemKey(view.type, view.id));
  const chips = d.seasons.length > 1
    ? `<div class="chips">${d.seasons.map((s) =>
      `<button type="button" class="chip" data-act="season" data-season="${s.number}" aria-pressed="${s.number === view.season}">${s.number} сезон</button>`).join('')}</div>`
    : '';
  let list;
  if (view.episodesError) {
    list = `<p class="empty">${esc(view.episodesError)}</p><button type="button" class="btn ghost wide" data-act="season" data-season="${view.season}">Повторить</button>`;
  } else if (!view.episodes) {
    list = '<p class="feed-wait"><span class="spinner" aria-label="Загрузка"></span></p>';
  } else {
    list = `<div class="episodes">${view.episodes.map((e) => episodeHtml(e, item)).join('')}</div>`;
  }
  box.innerHTML = `<h2 class="section-title">Серии</h2>${chips}${list}`;
}

async function loadSeason(number) {
  const current = view;
  current.season = number;
  current.episodes = null;
  current.episodesError = '';
  paintEpisodes();
  try {
    const episodes = await tmdb.season(current.id, number);
    if (view !== current || current.season !== number) return;
    current.episodes = episodes;
  } catch (e) {
    if (view !== current || current.season !== number) return;
    current.episodesError = tmdb.errorText(e);
  }
  if (router.currentScreen() === 'detail') paintEpisodes();
}

function paintSimilar() {
  const box = root.querySelector('#d-similar');
  if (!box || !view) return;
  const similar = view.data ? view.data.similar : [];
  box.innerHTML = similar.length
    ? `<h2 class="section-title">Похожее</h2><div class="grid">${similar.map((entry) => cardHtml(entry)).join('')}</div>`
    : '';
}

// ---------------------------------------------------------------- загрузка и действия

async function load() {
  const current = view;
  current.error = '';
  try {
    current.data = await tmdb.details(current.type, current.id);
  } catch (e) {
    current.error = tmdb.errorText(e);
  }
  if (view !== current || router.currentScreen() !== 'detail') return;
  render();
  const d = current.data;
  if (!d) return;
  if (d.type === 'tv' && d.seasons.length) {
    // Открываем сезон, на котором остановились, иначе первый.
    const item = store.get(itemKey(current.type, current.id));
    const resume = item && d.seasons.some((s) => s.number === item.season) ? item.season : d.seasons[0].number;
    loadSeason(resume);
  }
  if (current.autoplay) {
    // Убираем пометку из истории: «Назад» с экрана просмотра не должно запускать плеер снова.
    current.autoplay = false;
    router.updateParams({ type: current.type, id: current.id });
    play();
  }
}

/** target — { season, episode }, если выбрали конкретную серию. */
async function play(target) {
  const current = view;
  if (!current || current.busy) return;
  const key = itemKey(current.type, current.id);
  const open = () => router.open('watch', { key, ...(target || {}) });
  const existing = store.get(key);
  if (existing && existing.link) {
    open();
    return;
  }
  const d = current.data;
  if (!d) return;

  current.busy = true;
  current.notice = '';
  paintHead();
  let found = null;
  try {
    found = await findPlayerFor(d);
    if (!found) {
      current.notice = 'В плеере Kodik этого названия не нашлось. Попробуйте найти его по другому названию через «Поиск».';
      tg.haptic('warning');
    }
  } catch (e) {
    current.notice = 'Kodik не отвечает. Проверьте интернет и попробуйте ещё раз.';
    tg.haptic('error');
  }
  current.busy = false;
  if (found) {
    store.put(key, { title: d.title, link: found.link, query: found.query, tmdb: { type: current.type, id: current.id }, poster: d.poster, year: d.year });
    tg.haptic('success');
  }
  if (view !== current || router.currentScreen() !== 'detail') return;
  if (found) open();
  else paintHead();
}

function toggleFav() {
  const key = itemKey(view.type, view.id);
  const item = store.get(key);
  const d = view.data || tmdb.known(view.type, view.id);
  if (item) {
    if (item.fav && !item.link) store.remove(key);   // не смотрели и больше не в списке — хранить нечего
    else store.put(key, { fav: !item.fav });
  } else if (d) {
    store.put(key, { title: d.title, tmdb: { type: view.type, id: view.id }, poster: d.poster, year: d.year, fav: true });
  }
  tg.haptic('light');
}

export const screen = {
  enter({ type, id, autoplay }) {
    if ((type !== 'tv' && type !== 'movie') || !Number.isInteger(id)) return false;
    view = { type, id, autoplay: Boolean(autoplay), data: null, error: '', busy: false, notice: '', season: null, episodes: null, episodesError: '' };
    render();
    window.scrollTo(0, 0);
    load();
    return true;
  },
  leave() {
    view = null;
  },
  actions: {
    play: () => play(),
    fav: toggleFav,
    // Та же страница в браузере телефона: там у плеера настоящий полный экран.
    browser: () => { if (view) tg.openLink(router.linkTo(view.type, view.id)); },
    retry() {
      render();
      load();
    },
    season: (el) => loadSeason(Number(el.dataset.season)),
    episode: (el) => play({ season: view.season, episode: Number(el.dataset.episode) }),
    detail: (el) => router.open('detail', { type: el.dataset.type, id: Number(el.dataset.id) }),
  },
};

export function init() {
  store.subscribe(() => {
    if (router.currentScreen() !== 'detail') return;
    paintHead();
    paintEpisodes();
  });
}
