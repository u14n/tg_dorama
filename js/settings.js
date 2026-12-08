// Настройки: ключ TMDB для каталога и ссылка на приложение для Android.

import * as tg from './tg.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import { esc, backButton } from './ui.js';
import { APK_URL } from './config.js';

const root = router.root;
const IN_APP = Boolean(window.KinoApp);   // страница открыта в приложении для Android
let busy = false;
let notice = '';

function render() {
  const own = tmdb.hasOwnKey();
  const builtIn = tmdb.hasKey() && !own;
  root.innerHTML = `
    <main class="settings">
      ${backButton(tg.hasBackButton)}
      <h1 class="page-title">Настройки</h1>
      <section class="panel">
        <h2>Каталог TMDB</h2>
        <p>Каталог дорам — названия, постеры, описания — берётся из базы TMDB по ключу.</p>
        ${builtIn ? '<p class="saved">Ключ встроен в приложение — вводить ничего не нужно. Ниже можно указать свой, если встроенный перестанет работать.</p>' : ''}
        ${own ? `
          <p class="saved">Используется ваш ключ: <b>${esc(tmdb.keyHint())}</b></p>
          <button type="button" class="btn ghost" data-act="forget">Удалить свой ключ</button>
        ` : `
          <form id="key-form" class="key-form" novalidate>
            <input id="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="600"
                   placeholder="Ключ TMDB" aria-label="Ключ TMDB">
            <button class="btn play" id="save" type="submit">${busy ? '<span class="spinner"></span>' : 'Сохранить'}</button>
          </form>
        `}
        <div id="s-notice" class="notice" role="status" ${notice ? '' : 'hidden'}>${esc(notice)}</div>
        <p class="hint">Свой ключ хранится только у вас: в этом браузере и в облачном хранилище вашего Telegram.</p>
        <p class="hint">Где взять: на themoviedb.org войдите в аккаунт, откройте «Настройки» → «API». Подходит и короткий «API Key», и длинный «API Read Access Token».</p>
      </section>
      ${tg.inTelegram ? `
        <section class="panel">
          <h2>Смотреть в браузере</h2>
          <p>«Дорама» работает и как обычный сайт. В браузере у плеера настоящий полный экран.</p>
          <button type="button" class="btn play" data-act="browser">Открыть в браузере</button>
          <p class="hint">Адрес сайта: <b class="address">${esc(router.siteUrl())}</b>. Его можно отправить в любой чат. Список «Моё» в браузере свой, отдельный от Telegram.</p>
        </section>
      ` : ''}
      ${APK_URL ? `
        <section class="panel">
          <h2>Приложение для Android</h2>
          ${IN_APP
            ? '<p>Вы в приложении. Интерфейс обновляется сам; этой кнопкой можно поставить свежую сборку самого приложения.</p>'
            : '<p>Та же «Дорама» отдельным приложением: своя иконка и настоящий полный экран — без строки состояния, с поворотом набок.</p>'}
          <a class="btn play" href="${esc(APK_URL)}" target="_blank" rel="noopener" data-act="apk">Скачать приложение</a>
          <p class="hint">Файл dorama.apk скачается через браузер телефона. Откройте его и разрешите установку. Список «Моё» у приложения свой, отдельный от Telegram.</p>
        </section>
      ` : ''}
      <p class="legal">Каталог и постеры предоставлены TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </main>`;
}

async function save() {
  if (busy) return;
  const input = root.querySelector('#key');
  const value = input ? input.value.trim() : '';
  if (!value) {
    notice = 'Вставьте ключ TMDB.';
    render();
    return;
  }
  busy = true;
  notice = '';
  render();
  root.querySelector('#key').value = value;
  try {
    await tmdb.saveKey(value);
    tg.haptic('success');
  } catch (e) {
    notice = e.code === 'auth' ? 'TMDB не принял этот ключ. Проверьте, что он скопирован целиком.' : tmdb.errorText(e);
    tg.haptic('error');
  }
  busy = false;
  if (router.currentScreen() !== 'settings') return;
  render();
  const again = root.querySelector('#key');
  if (again) again.value = value;   // ключ не подошёл — оставляем в поле, чтобы можно было поправить
}

export const screen = {
  enter() {
    notice = '';
    render();
    window.scrollTo(0, 0);
  },
  submit(form) {
    if (form.id === 'key-form') save();
  },
  actions: {
    browser: () => tg.openLink(router.siteUrl()),
    apk(el, e) {
      // В Telegram файл не скачать прямо в окне мини-приложения — открываем ссылку в браузере телефона.
      if (tg.openLink(el.href)) e.preventDefault();
    },
    async forget() {
      if (!await tg.confirmDialog('Удалить свой ключ TMDB? Каталог продолжит работать на встроенном ключе.')) return;
      tmdb.clearKey();
      notice = '';
      if (router.currentScreen() === 'settings') render();
    },
  },
};
