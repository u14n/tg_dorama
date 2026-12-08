// Дополнения для компьютера: постоянное верхнее меню и стрелки у горизонтальных полок.
// На телефоне (<html class="mobile">) и в узком окне всё это скрыто в styles.css — там приложение выглядит как раньше.

import * as router from './router.js';
import { icons } from './ui.js';

const html = document.documentElement;
const TABS = [['home', 'Главная'], ['search', 'Поиск'], ['mine', 'Моё']];
let bar = null;

const isDesktop = () => !html.classList.contains('mobile');

// ---------------------------------------------------------------- верхнее меню

function paintBar() {
  const current = router.currentScreen();
  for (const button of bar.querySelectorAll('[data-tab]')) {
    if (button.dataset.tab === current) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

function onBarClick(e) {
  const el = e.target.closest('[data-go]');
  if (!el) return;
  if (el.dataset.go === 'settings') {
    if (router.currentScreen() !== 'settings') router.open('settings');
  } else {
    router.switchTab(el.dataset.go);
  }
}

// ---------------------------------------------------------------- стрелки у полок

// Полку мышью вбок не прокрутить — у неё появляются кнопки «назад» и «дальше».
function updateArrows(shelf, rail) {
  const max = rail.scrollWidth - rail.clientWidth;
  const prev = shelf.querySelector('.rail-arrow.prev');
  const next = shelf.querySelector('.rail-arrow.next');
  if (prev) prev.hidden = rail.scrollLeft < 8;
  if (next) next.hidden = rail.scrollLeft > max - 8;
}

function arrowsFor(shelf) {
  const rail = shelf.querySelector('.rail');
  if (!rail) return;
  if (!shelf.querySelector('.rail-arrow')) {
    for (const dir of [-1, 1]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rail-arrow ' + (dir < 0 ? 'prev' : 'next');
      button.dataset.dir = dir;
      button.setAttribute('aria-label', dir < 0 ? 'Прокрутить полку назад' : 'Прокрутить полку дальше');
      button.innerHTML = dir < 0 ? icons.back : icons.chevron;
      shelf.append(button);
    }
  }
  updateArrows(shelf, rail);
}

// ---------------------------------------------------------------- запуск

export function init() {
  // Ширина окна без полосы прокрутки: по ней styles.css растягивает баннер от края до края.
  // Меряем <body>: его ширина — это окно за вычетом полосы прокрутки (или места, оставленного под неё).
  let known = 0;
  const measure = () => {
    const width = document.body.offsetWidth;
    if (width === known) return;
    known = width;
    html.style.setProperty('--vw', width + 'px');
  };
  measure();
  window.addEventListener('resize', measure);
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);

  bar = document.createElement('header');
  bar.className = 'deskbar';
  bar.innerHTML = `
    <button type="button" class="brand" data-go="home" aria-label="Дорама — на главную">ДОРАМА</button>
    <nav aria-label="Разделы">
      ${TABS.map(([id, label]) => `<button type="button" data-go="${id}" data-tab="${id}">${label}</button>`).join('')}
    </nav>
    <button type="button" class="icon-btn" data-go="settings" aria-label="Настройки">${icons.gear}</button>`;
  bar.addEventListener('click', onBarClick);
  document.body.prepend(bar);
  router.onChange(paintBar);

  document.addEventListener('mouseover', (e) => {
    if (!isDesktop() || !e.target.closest) return;
    const shelf = e.target.closest('.shelf');
    if (shelf) arrowsFor(shelf);
  });
  // Событие прокрутки не всплывает — ловим его на спуске.
  document.addEventListener('scroll', (e) => {
    const rail = e.target;
    if (!rail.classList || !rail.classList.contains('rail')) return;
    const shelf = rail.closest('.shelf');
    if (shelf) updateArrows(shelf, rail);
  }, true);
  document.addEventListener('click', (e) => {
    const button = e.target.closest && e.target.closest('.rail-arrow');
    if (!button) return;
    const rail = button.closest('.shelf').querySelector('.rail');
    if (rail) rail.scrollBy({ left: Number(button.dataset.dir) * Math.max(240, rail.clientWidth * 0.85), behavior: 'smooth' });
  });
}
