// Поиск: по каталогу (сериалы и фильмы), а также напрямую в плеере — по точному названию или ссылке.

import * as tg from './tg.js';
import * as store from './store.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import { parseQuery, findPlayer } from './kodik.js';
import { esc, icons, tabbarHtml, cardHtml } from './ui.js';

const root = router.root;
const TYPING_PAUSE_MS = 500;
const SUGGEST_FEED = { type: 'tv', country: 'KR', sort: 'airing', page: 1 };

const view = {
  query: '',
  results: null,     // { query, direct, items, loading, error }
  suggest: null,     // что показать до начала поиска: { items, loading }
  busy: false,       // идёт прямой поиск плеера
  notice: '',
  scroll: 0,
};
let typingTimer = null;

function render() {
  root.innerHTML = `
    <main class="search-screen">
      <form class="search" id="search" novalidate>
        <label class="field">
          ${icons.search}
          <input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="300"
                 placeholder="Название дорамы или ссылка" aria-label="Название дорамы или фильма либо ссылка">
          <span class="spinner" id="busy" hidden aria-label="Идёт поиск"></span>
        </label>
      </form>
      <div id="notice" class="notice" role="status" hidden></div>
      <div id="content"></div>
    </main>
    ${tabbarHtml('search')}`;
  root.querySelector('#q').value = view.query;
  paintNotice();
  paintBusy();
  paintContent();
}

function paintNotice() {
  const box = root.querySelector('#notice');
  if (!box) return;
  box.textContent = view.notice;
  box.hidden = !view.notice;
}

function paintBusy() {
  const spinner = root.querySelector('#busy');
  if (spinner) spinner.hidden = !view.busy;
}

function setNotice(text) {
  view.notice = text;
  paintNotice();
}

function setBusy(busy) {
  view.busy = busy;
  paintBusy();
}

function paintContent() {
  const box = root.querySelector('#content');
  if (!box) return;
  if (view.results) box.innerHTML = resultsHtml();
  else if (tmdb.hasKey()) box.innerHTML = suggestHtml();
  else box.innerHTML = `
    <div class="panel">
      <h2>Поиск по точному названию</h2>
      <p>Введите название так, как оно пишется на Кинопоиске (год можно дописать в скобках: «Паразиты (2019)»), или вставьте ссылку на страницу фильма с Кинопоиска, IMDb, Shikimori, MyDramaList.</p>
      <p>С ключом TMDB здесь появится обычный поиск по каталогу с постерами.</p>
      <button type="button" class="btn ghost" data-act="settings">Добавить ключ TMDB</button>
    </div>`;
}

function resultsHtml() {
  const r = view.results;
  let body;
  if (r.loading) body = '<p class="feed-wait"><span class="spinner" aria-label="Идёт поиск"></span></p>';
  else if (r.error) body = `<p class="empty">${esc(r.error)}</p>`;
  else if (!r.items.length) body = '<p class="empty">Среди азиатских сериалов и фильмов такого названия нет.</p>';
  else body = `<div class="grid">${r.items.map((entry) => cardHtml(entry, { withType: true })).join('')}</div>`;
  const direct = r.loading ? '' : `
    <button type="button" class="btn ghost wide" data-act="direct">Искать сразу в плеере</button>
    <p class="hint">Пригодится, если в каталоге нет нужного: плеер ищется по точному названию «${esc(r.query)}».</p>`;
  return body + direct;
}

/** До начала поиска показываем, что сейчас выходит. */
function suggestHtml() {
  if (!view.suggest) loadSuggest();
  const s = view.suggest;
  if (s.loading) return '<p class="feed-wait"><span class="spinner" aria-label="Загрузка"></span></p>';
  if (!s.items.length) return '';
  return `<h2 class="section-title">Сейчас выходят</h2><div class="grid">${s.items.map((entry) => cardHtml(entry)).join('')}</div>`;
}

async function loadSuggest() {
  const suggest = { items: [], loading: true };
  view.suggest = suggest;
  try {
    suggest.items = (await tmdb.discover(SUGGEST_FEED)).items.slice(0, 18);
  } catch (e) { /* подсказки необязательны: без них останется пустой экран поиска */ }
  suggest.loading = false;
  if (view.suggest === suggest && !view.results && router.currentScreen() === 'search') paintContent();
}

/** Поиск по каталогу TMDB. */
async function searchCatalog(parsed) {
  const results = { query: parsed.query.title, direct: parsed, items: [], loading: true, error: '' };
  view.results = results;
  paintContent();
  try {
    results.items = (await tmdb.search(results.query)).items;
  } catch (e) {
    results.error = tmdb.errorText(e);
  }
  results.loading = false;
  if (view.results === results && router.currentScreen() === 'search') paintContent();
}

/** Поиск плеера напрямую, без каталога: по точному названию или по ссылке на фильм. */
async function directLookup(parsed) {
  if (view.busy) return;
  setNotice('');
  setBusy(true);
  try {
    const existing = store.get(parsed.key);
    let ready = Boolean(existing && existing.link);
    if (!ready) {
      const result = await findPlayer(parsed.query);
      if (result.found) {
        store.put(parsed.key, { title: parsed.title, link: result.link, query: parsed.query });
        ready = true;
      } else {
        setNotice(result.blocked
          ? 'Kodik не выдаёт плеер для этого сайта.'
          : `«${parsed.title}» не нашлось. Проверьте название или вставьте ссылку на страницу фильма.`);
        tg.haptic('warning');
      }
    }
    if (ready && router.currentScreen() === 'search') {
      tg.haptic('success');
      router.open('watch', { key: parsed.key });
    }
  } catch (e) {
    setNotice('Kodik не отвечает. Проверьте интернет и попробуйте ещё раз.');
    tg.haptic('error');
  } finally {
    setBusy(false);
  }
}

/** Запрос отправлен клавишей «Найти». */
function onSubmit() {
  clearTimeout(typingTimer);
  const input = root.querySelector('#q');
  view.query = input.value;
  const parsed = parseQuery(input.value);
  if (parsed.error) {
    setNotice(parsed.error);
    tg.haptic('warning');
    return;
  }
  input.blur();
  setNotice('');
  // Ссылка на фильм или каталога нет — сразу ищем плеер.
  if (!parsed.query.title || !tmdb.hasKey()) directLookup(parsed);
  else searchCatalog(parsed);
}

/** Поиск по мере набора: каталог отвечает быстро, ждать нажатия «Найти» незачем. */
function onTyping() {
  clearTimeout(typingTimer);
  setNotice('');
  const text = view.query.trim();
  if (!text) {
    view.results = null;
    paintContent();
    return;
  }
  if (!tmdb.hasKey()) return;
  typingTimer = setTimeout(() => {
    const parsed = parseQuery(view.query);
    if (!parsed.error && parsed.query.title && router.currentScreen() === 'search') searchCatalog(parsed);
  }, TYPING_PAUSE_MS);
}

export const screen = {
  enter() {
    render();
    const y = view.scroll;
    requestAnimationFrame(() => window.scrollTo(0, y));
    // На компьютере можно сразу печатать; на телефоне поле не трогаем, чтобы не выскакивала клавиатура.
    if (!document.documentElement.classList.contains('mobile') && window.matchMedia('(min-width: 900px)').matches) {
      root.querySelector('#q').focus({ preventScroll: true });
    }
  },
  leave() {
    view.scroll = window.scrollY;
    clearTimeout(typingTimer);
  },
  submit(form) {
    if (form.id === 'search') onSubmit();
  },
  input(el) {
    if (el.id !== 'q') return;
    view.query = el.value;
    onTyping();
  },
  actions: {
    settings: () => router.open('settings'),
    detail: (el) => router.open('detail', { type: el.dataset.type, id: Number(el.dataset.id) }),
    direct() {
      if (view.results) directLookup(view.results.direct);
    },
  },
};

export function init() {
  tmdb.onKeyChange(() => {
    view.results = null;
    view.suggest = null;
    if (router.currentScreen() === 'search') paintContent();
  });
}
