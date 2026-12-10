// Настройки: ключ TMDB для каталога, ярлык на главном экране и ссылка на приложение для Android.

import * as tg from './tg.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import * as install from './install.js';
import { esc, backButton } from './ui.js';
import { APK_URL } from './config.js';

const root = router.root;
const IN_APP = Boolean(window.KinoApp);   // страница открыта в приложении для Android
let busy = false;
let notice = '';

/** Блок «На главный экран»: что именно в нём — зависит от того, где открыта страница (см. install.js). */
function homePanel() {
  const phone = document.documentElement.classList.contains('mobile');
  const body = {
    tg: `
      <p>Значок «Дорама» на главном экране телефона: открывает приложение сразу, без поиска бота. Список «Моё» остаётся тем же.</p>
      <button type="button" class="btn play" data-act="home">Добавить на главный экран</button>`,
    'tg-added': '<p class="saved">Значок «Дорама» уже стоит на главном экране телефона.</p>',
    'tg-none': '<p>Telegram на этом устройстве значки не ставит. Откройте «Дораму» в браузере — кнопка ниже — и добавьте на главный экран оттуда.</p>',
    offer: `
      <p>«Дорама» ставится как приложение: свой значок и отдельное окно без адресной строки. Список «Моё» остаётся тем же.</p>
      <button type="button" class="btn play" data-act="home">${phone ? 'Добавить на главный экран' : 'Установить'}</button>`,
    apple: `
      <p>«Дорама» ставится на экран «Домой» как приложение: свой значок и окно без адресной строки.</p>
      <ol class="steps">
        <li>Нажмите «Поделиться» — квадрат со стрелкой вверх.</li>
        <li>Выберите «На экран „Домой“».</li>
        <li>Нажмите «Добавить».</li>
      </ol>`,
    manual: phone
      ? '<p>Откройте меню браузера (три точки) и выберите «Добавить на главный экран» или «Установить приложение».</p>'
      : '<p>В Chrome или Edge нажмите значок установки в адресной строке или откройте меню браузера и выберите «Установить „Дорама“».</p>',
    installed: '<p class="saved">«Дорама» уже установлена: вы открыли её со своего значка.</p>',
    fresh: `<p class="saved">Готово: значок «Дорама» появился ${phone ? 'на главном экране' : 'среди приложений компьютера'}.</p>`,
  }[install.mode()];
  if (!body) return '';
  return `
    <section class="panel">
      <h2>${phone || tg.inTelegram ? 'На главный экран' : 'Установить как приложение'}</h2>
      ${body}
    </section>`;
}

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
      ${homePanel()}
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

// Браузер разрешил установку или значок поставлен — обновляем блок, не теряя набранный ключ.
install.onChange(() => {
  if (router.currentScreen() !== 'settings' || busy) return;
  const field = root.querySelector('#key');
  const typed = field ? field.value : '';
  const focused = field && document.activeElement === field;
  render();
  const again = root.querySelector('#key');
  if (again && typed) again.value = typed;
  if (again && focused) again.focus();
});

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
    home: () => install.add(),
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
