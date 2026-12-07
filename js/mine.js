// Раздел «Моё»: недавно просмотренное и «Мой список» — то, что отложили на потом.

import * as tg from './tg.js';
import * as store from './store.js';
import * as router from './router.js';
import { esc, icons, tabbarHtml, thumbHtml, subtitle, percent } from './ui.js';

const root = router.root;
const PREFS_KEY = 'kino.prefs';

const view = { list: 'recent', scroll: 0 };   // 'recent' — всё, что смотрели; 'saved' — отложенное

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (saved.list === 'recent' || saved.list === 'saved') view.list = saved.list;
  } catch (e) { /* останется значение по умолчанию */ }
}

function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ list: view.list })); } catch (e) { /* не страшно */ }
}

function rowHtml(item) {
  const key = esc(item.key);
  const pct = percent(item);
  return `
    <li class="item">
      <button type="button" class="item-main" data-act="open" data-key="${key}">
        ${thumbHtml(item)}
        <span class="item-text">
          <span class="item-title">${esc(item.title)}</span>
          <span class="item-sub">${esc(subtitle(item))}</span>
          ${pct ? `<span class="bar"><i style="width:${pct}%"></i></span>` : ''}
        </span>
      </button>
      <button type="button" class="icon-btn${item.fav ? ' on' : ''}" data-act="fav" data-key="${key}" aria-pressed="${item.fav}"
              aria-label="${item.fav ? 'Убрать из моего списка' : 'Добавить в мой список'}">${item.fav ? icons.check : icons.plus}</button>
      <button type="button" class="icon-btn" data-act="del" data-key="${key}" aria-label="Удалить">${icons.close}</button>
    </li>`;
}

function paintList() {
  const box = root.querySelector('#list');
  if (!box) return;
  root.querySelectorAll('[data-list]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.list === view.list)));
  const all = store.list();
  const shown = view.list === 'saved' ? all.filter((item) => item.fav) : all;
  const empty = view.list === 'saved'
    ? 'Здесь пусто. Нажмите «Мой список» на странице сериала — и он окажется тут.'
    : 'Здесь появится то, что вы смотрели. Приложение запоминает серию и минуту, на которой вы остановились.';
  box.innerHTML = shown.length ? `<ul class="items">${shown.map(rowHtml).join('')}</ul>` : `<p class="empty">${empty}</p>`;
}

function render() {
  root.innerHTML = `
    <main class="mine">
      <header class="page-head">
        <h1 class="page-title">Моё</h1>
        <button type="button" class="icon-btn" data-act="settings" aria-label="Настройки">${icons.gear}</button>
      </header>
      <div class="chips">
        <button type="button" class="chip" data-act="list" data-list="recent">Недавние</button>
        <button type="button" class="chip" data-act="list" data-list="saved">Мой список</button>
      </div>
      <div id="list"></div>
    </main>
    ${tabbarHtml('mine')}`;
  paintList();
}

export const screen = {
  enter() {
    render();
    const y = view.scroll;
    requestAnimationFrame(() => window.scrollTo(0, y));
  },
  leave() {
    view.scroll = window.scrollY;
  },
  actions: {
    settings: () => router.open('settings'),
    list(el) {
      view.list = el.dataset.list;
      savePrefs();
      paintList();
    },
    open(el) {
      const item = store.get(el.dataset.key);
      if (!item) return;
      if (item.link) router.open('watch', { key: item.key });
      else if (item.tmdb) router.open('detail', item.tmdb);   // в списке, но ещё не открывали
    },
    fav(el) {
      const item = store.get(el.dataset.key);
      if (!item) return;
      if (item.fav && !item.link) store.remove(item.key);     // не смотрели и больше не отложено — хранить нечего
      else store.put(item.key, { fav: !item.fav });
      tg.haptic('light');
    },
    async del(el) {
      const item = store.get(el.dataset.key);
      if (item && await tg.confirmDialog(`Удалить «${item.title}» из списка?`)) {
        store.remove(item.key);
        tg.haptic('light');
      }
    },
  },
};

export function init() {
  loadPrefs();
  store.subscribe(() => { if (router.currentScreen() === 'mine') paintList(); });
}
