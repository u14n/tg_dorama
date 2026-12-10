// «На главный экран»: ярлык мини-приложения в Telegram или установка сайта из браузера.
//
// В Telegram ярлык ставит сам Telegram (с версии 8.0). В браузере сайт ставится как приложение по файлу
// manifest.webmanifest: Chrome и Edge сами предлагают установку, в Safari это делается через «Поделиться».

import * as tg from './tg.js';

let offer = null;          // отложенное предложение браузера установить сайт (Chrome, Edge)
let installed = false;     // сайт только что установили
let shortcut = '';         // ответ Telegram про ярлык: added, missed, unknown или unsupported
const listeners = [];

function changed() {
  for (const fn of listeners) fn();
}

/** fn вызывается, когда меняется то, что можно предложить (браузер разрешил установку, ярлык поставлен). */
export function onChange(fn) { listeners.push(fn); }

function standalone() {
  return Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

function apple() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/**
 * Что сейчас можно предложить:
 *   app          — страница открыта в приложении для Android, ярлык не нужен;
 *   tg           — Telegram может поставить ярлык;
 *   tg-added     — ярлык Telegram уже стоит;
 *   tg-none      — этот Telegram ярлыки не ставит;
 *   installed    — сайт уже открыт с главного экрана;
 *   fresh        — сайт только что установили из этой вкладки;
 *   offer        — браузер готов установить сайт по кнопке;
 *   apple        — iPhone или iPad: ставится вручную через «Поделиться»;
 *   manual       — остальные браузеры: через меню браузера.
 */
export function mode() {
  if (window.KinoApp) return 'app';
  if (tg.inTelegram) {
    if (!tg.canAddToHome || shortcut === 'unsupported') return 'tg-none';
    return shortcut === 'added' ? 'tg-added' : 'tg';
  }
  if (standalone()) return 'installed';
  if (installed) return 'fresh';
  if (offer) return 'offer';
  return apple() ? 'apple' : 'manual';
}

/** Ставит ярлык или показывает предложение браузера. Вызывать только по нажатию кнопки. */
export function add() {
  if (tg.inTelegram) {
    tg.addToHomeScreen();
    return;
  }
  if (!offer) return;
  const asked = offer;
  offer = null;   // предложение одноразовое
  asked.prompt();
  Promise.resolve(asked.userChoice).then((choice) => {
    if (choice && choice.outcome === 'accepted') installed = true;
    changed();
  }, changed);
}

if (tg.inTelegram) {
  tg.homeScreenStatus((status) => { shortcut = status; changed(); });
  tg.onHomeScreenAdded(() => { shortcut = 'added'; changed(); });
} else {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();   // своё окно браузер покажет по нашей кнопке
    offer = e;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    installed = true;
    changed();
  });
}
