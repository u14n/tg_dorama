// Экран просмотра: плеер Kodik, запоминание серии, озвучки и минуты, режим «на весь экран».

import * as tg from './tg.js';
import * as store from './store.js';
import * as router from './router.js';
import { findPlayer, playerUrl, readPlayerMessage } from './kodik.js';
import { esc, icons, backButton, episodeText, toInt } from './ui.js';

const root = router.root;

// Плеер — сторонняя страница. Ему разрешено всё нужное для показа видео, но не разрешено
// открывать всплывающие окна (так лезет реклама) и уводить приложение на другой адрес:
// в списке нет allow-popups и allow-top-navigation.
const PLAYER_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock';
const PLAYER_ALLOW = 'autoplay *; fullscreen *; picture-in-picture *; encrypted-media *';

let player = null;            // { key, frame }
let theater = false;          // плеер развёрнут на весь экран
let ownsFullscreen = false;   // полноэкранный режим Telegram включили мы сами
let translationTimer = null;

// Приложение для Android (папка android/) открывает эту же страницу и даёт ей объект window.KinoApp.
const shell = window.KinoApp || null;

/** Пока идёт видео, экран телефона не должен гаснуть. Управлять этим умеет только приложение для Android. */
function keepAwake(on) {
  if (!shell || typeof shell.keepScreenOn !== 'function') return;
  try { shell.keepScreenOn(Boolean(on)); } catch (e) { /* приложение этого не умеет */ }
}

function pausePlayer() {
  const target = player && player.frame.contentWindow;
  if (target) target.postMessage({ key: 'kodik_player_api', value: { method: 'pause' } }, '*');
}

/** target — { season, episode }, если на странице сериала выбрали конкретную серию. */
function render(item, target) {
  root.innerHTML = `
    <main class="watch">
      ${backButton(tg.hasBackButton)}
      <div class="stage" id="stage">
        <div class="frame" id="frame"></div>
        <button type="button" class="unstage" data-act="theater-off" aria-label="Свернуть плеер">${icons.collapse}<span>Свернуть</span></button>
      </div>
      <div class="about">
        <div class="title-row">
          <h1 id="title"></h1>
          <button type="button" class="icon-btn" data-act="rename" aria-label="Переименовать">${icons.edit}</button>
        </div>
        <p class="meta" id="meta"></p>
        <div class="actions">
          <button type="button" class="btn play" data-act="theater-on">${icons.expand} На весь экран</button>
          <button type="button" class="btn ghost" data-act="fav" id="fav"></button>
        </div>
        <p class="hint">Серию и озвучку можно выбрать прямо в плеере — в его левом верхнем углу.</p>
        ${item.tmdb ? `<button type="button" class="link" data-act="about" data-key="${esc(item.key)}">Описание и все серии</button>` : ''}
      </div>
    </main>`;

  const frame = document.createElement('iframe');
  frame.title = 'Плеер';
  frame.setAttribute('sandbox', PLAYER_SANDBOX);
  frame.setAttribute('allow', PLAYER_ALLOW);
  frame.setAttribute('allowfullscreen', '');
  // Возобновляем с сохранённого места; в самом конце серии начинаем её заново.
  const nearEnd = item.duration && item.time > item.duration - 30;
  // Сериал открывают впервые: без подсказки плеер Kodik встаёт на последнюю вышедшую серию, а смотреть начинают с первой.
  const firstTime = item.season == null && item.episode == null && !item.time;
  const kind = (item.link.match(/\/(serial|season)\//) || [])[1];
  const otherEpisode = target && (target.episode !== item.episode || (target.season || 1) !== (item.season || 1));
  frame.src = playerUrl(item.link, otherEpisode
    ? { season: target.season, episode: target.episode }   // выбранная серия — с начала
    : {
      season: firstTime && kind === 'serial' ? 1 : item.season,
      episode: firstTime && kind ? 1 : item.episode,
      startFrom: item.time > 15 && !nearEnd ? item.time : 0,
    });
  root.querySelector('#frame').append(frame);
  player = { key: item.key, frame };
  paint();
}

function paint() {
  if (!player) return;
  const item = store.get(player.key);
  if (!item) return;
  const title = root.querySelector('#title');
  if (title) title.textContent = item.title;
  const meta = root.querySelector('#meta');
  if (meta) meta.textContent = [episodeText(item), item.tr ? item.tr.title : ''].filter(Boolean).join(' · ') || 'Нажмите ▶ в плеере, чтобы начать.';
  const fav = root.querySelector('#fav');
  if (fav) {
    fav.innerHTML = (item.fav ? icons.check : icons.plus) + (item.fav ? ' В моём списке' : ' Мой список');
    fav.setAttribute('aria-pressed', String(item.fav));
  }
}

function startRename() {
  const heading = root.querySelector('#title');
  const item = player && store.get(player.key);
  if (!heading || !item) return;
  const input = document.createElement('input');
  input.className = 'title-input';
  input.value = item.title;
  input.maxLength = 120;
  input.enterKeyHint = 'done';
  input.setAttribute('aria-label', 'Название');
  heading.replaceWith(input);
  input.focus();
  input.select();

  let finished = false;
  const finish = (save) => {
    if (finished) return;
    finished = true;
    const value = input.value.trim().replace(/\s+/g, ' ');
    if (save && value && value !== item.title) store.put(item.key, { title: value });
    const restored = document.createElement('h1');
    restored.id = 'title';
    restored.textContent = (store.get(item.key) || item).title;
    input.replaceWith(restored);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

/** Плеер сообщил, какая серия и озвучка сейчас открыты. */
function onEpisode(item, value) {
  const season = toInt(value.season);
  const episode = toInt(value.episode);
  const tr = value.translation && value.translation.id != null
    ? { id: value.translation.id, title: String(value.translation.title || '') }
    : item.tr;
  const patch = { season, episode, tr };
  if (season !== item.season || episode !== item.episode) {
    patch.time = 0;
    patch.duration = null;
  }
  const switchedTranslation = Boolean(item.tr && tr && tr.id !== item.tr.id);
  store.put(item.key, patch, { touch: true });
  if (switchedTranslation) rememberTranslation(item.key, tr.id);
}

/**
 * Озвучку сменили прямо в плеере. Узнаём ссылку плеера для неё,
 * чтобы в следующий раз фильм открылся сразу с этой озвучкой.
 */
function rememberTranslation(key, translationId) {
  clearTimeout(translationTimer);
  translationTimer = setTimeout(async () => {
    const item = store.get(key);
    if (!item || !item.tr || item.tr.id !== translationId) return;
    try {
      const result = await findPlayer({ ...item.query, onlyTranslationID: translationId });
      const current = store.get(key);
      if (result.found && current && current.tr && current.tr.id === translationId) {
        store.put(key, { link: result.link }, { lazy: true });
      }
    } catch (e) { /* не вышло — останется ссылка на прежнюю озвучку */ }
  }, 2500);
}

function onPlayerMessage(ev) {
  if (!player || ev.source !== player.frame.contentWindow) return;
  const msg = readPlayerMessage(ev.data);
  if (!msg) return;
  const item = store.get(player.key);
  if (!item) return;
  switch (msg.type) {
    case 'current_episode':
      onEpisode(item, msg.value || {});
      break;
    case 'duration_update':
      if (msg.value > 0) store.put(item.key, { duration: Number(msg.value) }, { lazy: true, touch: true });
      break;
    case 'time_update':
      if (msg.value >= 0) store.put(item.key, { time: Number(msg.value) }, { lazy: true, touch: true });
      break;
    case 'play':
    case 'video_started':
      keepAwake(true);
      break;
    case 'pause':
      keepAwake(false);
      store.flush();
      break;
    case 'video_ended':
      keepAwake(false);
      if (item.duration) store.put(item.key, { time: item.duration }, { lazy: true, touch: true });
      store.flush();
      break;
    default:
  }
}

// ---------------------------------------------------------------- плеер на весь экран

// Развёрнутый плеер следит за тем, как держат телефон, и поворачивается сам — даже при выключенном
// автоповороте экрана: 'up' — телефон прямо, 'left' / 'right' — повёрнут верхом влево / вправо.
// Положение пишется в <html data-tilt>, поворот делает styles.css.
const TILT_ON = 6.5;    // м/с²: ось, вдоль которой сила тяжести больше этого, считается «вниз»
const TILT_OFF = 5;     // вторая ось при этом должна быть меньше этого — чтобы не дёргалось на полпути
// На iPhone датчик считает оси наоборот и спрашивает разрешение — там плеер просто сразу ложится на бок.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent);

function setTilt(tilt) {
  if (document.documentElement.dataset.tilt !== tilt) document.documentElement.dataset.tilt = tilt;
}

function onMotion(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x == null || g.y == null) return;
  if (Math.abs(g.x) > TILT_ON && Math.abs(g.y) < TILT_OFF) setTilt(g.x > 0 ? 'left' : 'right');
  else if (g.y > TILT_ON && Math.abs(g.x) < TILT_OFF) setTilt('up');
}

function trackTilt(on) {
  window.removeEventListener('devicemotion', onMotion);
  if (!on) {
    delete document.documentElement.dataset.tilt;
    return;
  }
  setTilt('left');   // пока датчик молчит (или его нет) — на бок, как в обычном видеоплеере
  if (IOS || !('DeviceMotionEvent' in window)) return;
  window.addEventListener('devicemotion', onMotion);
  // Некоторые браузеры отдают показания датчика только после такого запроса; на Android он проходит без вопросов.
  const ask = window.DeviceMotionEvent.requestPermission;
  if (typeof ask === 'function') ask.call(window.DeviceMotionEvent).catch(() => {});
}

/**
 * Полноэкранный режим самого Telegram — там, где настоящий полный экран недоступен (в Telegram на Android
 * его нет). Плеер занимает весь экран от края до края; кнопки Telegram и строка состояния лежат поверх видео.
 * Если экран телефона не поворачивается сам (автоповорот выключен), плеер поворачивается по датчику.
 */
function telegramFullscreen() {
  if (!theater || !tg.canFullscreen) return;
  if (!tg.isFullscreen()) {
    ownsFullscreen = true;
    tg.requestFullscreen();
  }
}

function setTheater(on) {
  if (theater === on) return;
  theater = on;
  document.body.classList.toggle('theater', on);
  trackTilt(on);
  const orientation = window.screen && window.screen.orientation;
  if (on) {
    tg.haptic('light');
    // Сначала пробуем настоящий полный экран, как у обычного видеоплеера: без строки состояния и кнопок Telegram.
    const stage = root.querySelector('#stage');
    if (stage && stage.requestFullscreen && document.fullscreenEnabled) {
      stage.requestFullscreen({ navigationUI: 'hide' })
        .then(() => {
          // Сразу кладём экран набок. Где это запрещено, плеер повернётся сам по датчику.
          if (theater && orientation && orientation.lock) orientation.lock('landscape').catch(() => {});
        })
        .catch(telegramFullscreen);
    } else {
      telegramFullscreen();
    }
  } else {
    if (orientation && orientation.unlock) {
      try { orientation.unlock(); } catch (e) { /* поворот и не блокировали */ }
    }
    if (ownsFullscreen) {
      ownsFullscreen = false;
      tg.exitFullscreen();
    }
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }
}

/** Системный полный экран включился или выключился (в том числе кнопкой «Назад» телефона). */
function onNativeFullscreenChange() {
  const active = Boolean(document.fullscreenElement);
  const wasActive = document.documentElement.classList.contains('native-fs');
  document.documentElement.classList.toggle('native-fs', active);
  if (wasActive && !active && theater) setTheater(false);
}

// ---------------------------------------------------------------- экран

export const screen = {
  enter({ key, season, episode }) {
    const item = store.get(key);
    if (!item || !item.link) return false;
    render(item, Number.isInteger(episode) ? { season: Number.isInteger(season) ? season : null, episode } : null);
    window.scrollTo(0, 0);
    return true;
  },
  leave() {
    setTheater(false);
    keepAwake(false);
    clearTimeout(translationTimer);
    player = null;         // рамку плеера уберёт следующий экран — вместе с ней остановится видео
    store.flush();
  },
  back() {
    if (!theater) return false;
    setTheater(false);
    return true;
  },
  actions: {
    rename: startRename,
    'theater-on': () => setTheater(true),
    'theater-off': () => setTheater(false),
    fav() {
      const item = player && store.get(player.key);
      if (!item) return;
      store.put(item.key, { fav: !item.fav });
      tg.haptic('light');
    },
    about() {
      // Страница сериала встаёт на место плеера: «Смотреть» оттуда откроет плеер заново, а не второй раз подряд.
      const item = player && store.get(player.key);
      if (item && item.tmdb) router.replace('detail', { type: item.tmdb.type, id: item.tmdb.id });
    },
  },
};

/** Подписки, которые живут всё время работы приложения. */
export function init() {
  window.addEventListener('message', onPlayerMessage);
  store.subscribe(() => { if (router.currentScreen() === 'watch') paint(); });

  tg.onFullscreenChanged((isFullscreen) => {
    // Из полноэкранного режима вышли кнопкой самого Telegram — сворачиваем и плеер.
    if (!isFullscreen && theater && ownsFullscreen) {
      ownsFullscreen = false;
      setTheater(false);
    }
  });
  tg.onFullscreenFailed(() => { ownsFullscreen = false; });   // плеер останется развёрнутым внутри окна

  document.addEventListener('fullscreenchange', onNativeFullscreenChange);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && theater) setTheater(false);
  });
  window.addEventListener('pagehide', () => store.flush());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    // Приложение для Android свернули: без паузы звук шёл бы дальше. В браузере и в Telegram ничего не меняем.
    if (shell) pausePlayer();
    store.flush();
  });
}
