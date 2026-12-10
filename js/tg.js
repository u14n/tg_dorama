// Обёртка над Telegram Mini Apps API.
// В обычном браузере (не в Telegram) всё здесь тихо отключается, и приложение работает без этих функций.

const W = window.Telegram && window.Telegram.WebApp;

/** true, если страница открыта внутри Telegram. Вне Telegram официальный скрипт сообщает платформу "unknown". */
export const inTelegram = Boolean(W && W.platform && W.platform !== 'unknown');

function atLeast(version) {
  return inTelegram && W.isVersionAtLeast(version);
}

function attempt(fn) {
  try { return fn(); } catch (e) { return undefined; }
}

export const hasBackButton = atLeast('6.1');
export const canFullscreen = atLeast('8.0');

let backHandler = null;
let fullscreenChanged = null;
let fullscreenFailed = null;

/** color — цвет фона приложения: в него красятся шапка и нижняя полоса Telegram, чтобы окно выглядело цельным. */
export function init(color) {
  if (!inTelegram) return;
  attempt(() => W.ready());
  attempt(() => W.expand());
  // Чтобы прокрутка и жесты над плеером не сворачивали приложение.
  if (atLeast('7.7')) attempt(() => W.disableVerticalSwipes());
  if (atLeast('6.1')) attempt(() => W.BackButton.onClick(() => { if (backHandler) backHandler(); }));
  if (atLeast('6.9')) {   // произвольный цвет шапки Telegram принимает с версии 6.9
    attempt(() => W.setHeaderColor(color));
    attempt(() => W.setBackgroundColor(color));
  }
  if (atLeast('7.10')) attempt(() => W.setBottomBarColor(color));
  if (canFullscreen) {
    attempt(() => W.onEvent('fullscreenChanged', () => { if (fullscreenChanged) fullscreenChanged(Boolean(W.isFullscreen)); }));
    attempt(() => W.onEvent('fullscreenFailed', () => { if (fullscreenFailed) fullscreenFailed(); }));
  }
}

/** Убирает из адреса страницы параметры запуска Telegram: в них данные пользователя, сторонним рамкам они ни к чему. */
export function stripLaunchParams(state) {
  attempt(() => history.replaceState(state, '', location.pathname + location.search));
}

// ---- кнопка «Назад» в шапке Telegram ----
export function onBack(handler) { backHandler = handler; }
export function showBack(visible) {
  if (!hasBackButton) return;
  attempt(() => (visible ? W.BackButton.show() : W.BackButton.hide()));
}

// ---- полноэкранный режим Telegram (с версии 8.0) ----
export function isFullscreen() { return Boolean(inTelegram && W.isFullscreen); }
export function requestFullscreen() { if (canFullscreen) attempt(() => W.requestFullscreen()); }
export function exitFullscreen() { if (canFullscreen) attempt(() => W.exitFullscreen()); }
export function onFullscreenChanged(handler) { fullscreenChanged = handler; }
export function onFullscreenFailed(handler) { fullscreenFailed = handler; }

// ---- внешняя ссылка ----
/** Открывает адрес в браузере телефона. Возвращает false вне Telegram: там ссылка сработает сама. */
export function openLink(url) {
  if (!inTelegram) return false;
  return attempt(() => { W.openLink(url); return true; }) === true;
}

// ---- ярлык на главном экране телефона (с версии 8.0) ----
export const canAddToHome = atLeast('8.0');
/** Спрашивает у Telegram, стоит ли ярлык. handler получит added, missed, unknown или unsupported. */
export function homeScreenStatus(handler) {
  if (canAddToHome) attempt(() => W.checkHomeScreenStatus((status) => handler(String(status || 'unknown'))));
}
/** Telegram покажет своё окно «Добавить на главный экран». */
export function addToHomeScreen() { if (canAddToHome) attempt(() => W.addToHomeScreen()); }
export function onHomeScreenAdded(handler) {
  if (canAddToHome) attempt(() => W.onEvent('homeScreenAdded', () => handler()));
}

// ---- отклик вибрацией ----
export function haptic(kind = 'light') {
  if (!atLeast('6.1')) return;
  attempt(() => (kind === 'success' || kind === 'warning' || kind === 'error'
    ? W.HapticFeedback.notificationOccurred(kind)
    : W.HapticFeedback.impactOccurred(kind)));
}

// ---- вопрос «да / нет» ----
export function confirmDialog(message) {
  return new Promise((resolve) => {
    if (atLeast('6.2')) {
      const shown = attempt(() => { W.showConfirm(message, (yes) => resolve(Boolean(yes))); return true; });
      if (shown) return;
    }
    resolve(window.confirm(message));
  });
}

// ---- облачное хранилище Telegram: данные привязаны к вашему аккаунту и видны на всех устройствах ----
const CLOUD_TIMEOUT_MS = 6000;

function cloudCall(method, args) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('cloud-timeout')), CLOUD_TIMEOUT_MS);
    try {
      W.CloudStorage[method](...args, (err, result) => {
        clearTimeout(timer);
        if (err) reject(new Error(String(err)));
        else resolve(result);
      });
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
}

export const cloud = {
  available: atLeast('6.9'),
  keys: () => cloudCall('getKeys', []),
  getMany: (keys) => cloudCall('getItems', [keys]),
  set: (key, value) => cloudCall('setItem', [key, value]),
  remove: (keys) => cloudCall('removeItems', [keys]),
};
