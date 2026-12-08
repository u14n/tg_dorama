// Переходы между экранами.
//
// Экран — объект с методами:
//   enter(params)  — нарисовать экран; вернуть false, если показать нечего (тогда откроется главный);
//   leave()        — убрать за собой перед уходом;
//   back()         — вернуть true, если «Назад» обработано внутри экрана (например, свёрнут плеер);
//   actions        — обработчики кнопок: { имя: (элемент, событие) => … } для data-act="имя";
//   submit(форма), input(поле) — по желанию.
//
// Главные разделы (нижнее меню) переключаются на месте, остальные экраны открываются поверх —
// с них возвращает «Назад».

import * as tg from './tg.js';

export const root = document.getElementById('app');

const ROUTE_KEY = 'kino.route';
const TABS = new Set(['home', 'search', 'mine']);
const HOME = { name: 'home', params: {} };
const screens = {};
const changeListeners = new Set();
let current = HOME;
let shown = false;

export function register(name, screen) {
  screens[name] = screen;
}

export function currentScreen() {
  return current.name;
}

function show(name, params) {
  if (shown && screens[current.name].leave) screens[current.name].leave();
  current = screens[name] ? { name, params: params || {} } : HOME;
  shown = true;
  root.classList.toggle('has-tabbar', TABS.has(current.name));
  if (screens[current.name].enter(current.params) === false && current.name !== 'home') {
    // Показать нечего (например, фильм удалили) — остаёмся на главном экране.
    history.replaceState(HOME, '');
    current = HOME;
    root.classList.add('has-tabbar');
    screens.home.enter({});
  }
  try { sessionStorage.setItem(ROUTE_KEY, JSON.stringify(current)); } catch (e) { /* не страшно */ }
  tg.showBack(!TABS.has(current.name));
  for (const fn of changeListeners) fn(current.name);
}

/** Сообщать о каждой смене экрана (верхнему меню на компьютере — чтобы подсветить текущий раздел). */
export function onChange(fn) {
  changeListeners.add(fn);
}

/** Открыть экран поверх текущего. */
export function open(name, params = {}) {
  history.pushState({ name, params }, '');
  show(name, params);
}

/** Заменить текущий экран другим (в истории остаётся один шаг). */
export function replace(name, params = {}) {
  history.replaceState({ name, params }, '');
  show(name, params);
}

/** Поменять параметры текущего экрана в истории, ничего не перерисовывая. */
export function updateParams(params) {
  current = { name: current.name, params };
  history.replaceState(current, '');
  try { sessionStorage.setItem(ROUTE_KEY, JSON.stringify(current)); } catch (e) { /* не страшно */ }
}

/** Перейти в главный раздел из нижнего меню. Повторное нажатие поднимает страницу к началу. */
export function switchTab(name) {
  if (!TABS.has(name)) return;
  if (current.name === name) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  replace(name);
}

/** «Назад»: сначала спрашиваем экран, потом шаг назад по истории. */
export function goBack() {
  const screen = screens[current.name];
  if (screen.back && screen.back()) return;
  if (!TABS.has(current.name)) history.back();
}

/** Адрес сайта без параметров — тот, по которому приложение открывается в обычном браузере. */
export function siteUrl() {
  return location.origin + location.pathname;
}

/** Ссылка, которая открывает сразу страницу сериала или фильма: …/?tv=93405 или …/?movie=496243. */
export function linkTo(type, id) {
  return siteUrl() + '?' + encodeURIComponent(type) + '=' + encodeURIComponent(id);
}

/** Страница, на которую ведёт адрес (см. linkTo), либо null. */
function linkedRoute() {
  let query;
  try { query = new URLSearchParams(location.search); } catch (e) { return null; }
  for (const type of ['tv', 'movie']) {
    const id = Number(query.get(type));
    if (query.has(type) && Number.isInteger(id) && id > 0) return { name: 'detail', params: { type, id } };
  }
  return null;
}

export function start() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(ROUTE_KEY)); } catch (e) { /* начнём с главного экрана */ }
  const linked = linkedRoute();
  // Параметры запуска Telegram (в них данные пользователя) убираем из адреса страницы.
  tg.stripLaunchParams(HOME);
  // Ссылка на сериал сработает один раз: после этого в адресе её нет, и обновление страницы не возвращает к ней.
  if (linked) {
    try { history.replaceState(HOME, '', location.pathname); } catch (e) { /* адрес останется прежним */ }
  }
  show('home', {});
  if (linked) {
    open(linked.name, linked.params);
    return;
  }
  // После перезагрузки страницы возвращаем на тот экран, где были.
  if (saved && saved.name && saved.name !== 'home' && screens[saved.name]) {
    if (TABS.has(saved.name)) replace(saved.name);
    else open(saved.name, saved.params);
  }
}

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !root.contains(el)) return;
  if (el.dataset.act === 'back') { goBack(); return; }
  if (el.dataset.act === 'tab' && el.closest('.tabbar')) { switchTab(el.dataset.tab); return; }
  const actions = screens[current.name].actions;
  if (actions && actions[el.dataset.act]) actions[el.dataset.act](el, e);
});

root.addEventListener('submit', (e) => {
  e.preventDefault();
  const screen = screens[current.name];
  if (screen.submit) screen.submit(e.target);
});

root.addEventListener('input', (e) => {
  const screen = screens[current.name];
  if (screen.input) screen.input(e.target);
});

// Картинка не загрузилась: пробуем ещё дважды (сервер картинок иногда рвёт соединение),
// потом убираем её — под ней останется плашка с названием.
root.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG' || !img.closest('.poster, .still, .hero, .backdrop')) return;
  const tries = Number(img.dataset.tries || 0);
  const src = (img.getAttribute('src') || '').split('#')[0];
  if (tries >= 2 || !src) {
    img.remove();
    return;
  }
  img.dataset.tries = tries + 1;
  setTimeout(() => {
    if (!img.isConnected) return;
    img.removeAttribute('srcset');           // повторяем самым простым вариантом картинки
    img.src = src + '#' + (tries + 1);       // новый адрес заставляет браузер запросить её заново
  }, 1200 * (tries + 1));
}, true);

window.addEventListener('popstate', (e) => {
  const state = e.state || HOME;
  show(state.name || 'home', state.params || {});
});

tg.onBack(goBack);
