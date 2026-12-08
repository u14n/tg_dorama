// Ответ бота на «Старт»: картинка, приветствие и кнопки «Смотреть в Telegram», «В браузере», «Android».
//
// Это облачная функция Cloudflare Workers (бесплатный тариф). Telegram присылает ей каждое сообщение,
// написанное боту, а она в ответ говорит Telegram, что отправить. Своего сервера не нужно.
//
// Токена бота здесь нет, и функции он не нужен: ответ уходит прямо в ответе на запрос Telegram.
// Токен понадобится один раз — чтобы сказать Telegram адрес функции и оформить профиль бота; это делается
// на странице самой функции (откройте её адрес в браузере), и токен при этом уходит только в Telegram.
//
// Как подключить — в README.md, раздел «Ответ бота на „Старт“».

const SITE = 'https://u14n.github.io/tg_dorama/';
const APK = 'https://github.com/u14n/tg_dorama/releases/latest/download/dorama.apk';
// Картинка приветствия лежит на сайте. Если её перерисовали, увеличьте число: Telegram запоминает картинку по адресу.
const BANNER = SITE + 'img/banner.jpg?v=1';

// Подпись под картинкой (разметка HTML, как её понимает Telegram).
const GREETING = [
  '<b>ДОРАМА</b> — дорамы и фильмы Азии',
  '🇰🇷 Корея · 🇨🇳 Китай · 🇯🇵 Япония · 🇹🇭 Таиланд · 🇹🇼 Тайвань',
  '',
  '🎬 Каталог и поиск по названию',
  '📺 Все серии и выбор озвучки',
  '⏯ Продолжение с того места, где остановились',
  '⭐ Свой список «Моё»',
  '',
  '<b>Выберите, как смотреть</b> 👇',
].join('\n');

// Оформление профиля бота. Его применяет страница подключения — теми же запросами в Telegram, что и адрес функции.
const PROFILE = {
  // Видно в пустом чате до нажатия «Старт».
  description: [
    '🎬 Дорамы и фильмы Азии: Корея, Китай, Япония, Таиланд, Тайвань.',
    '',
    'Каталог, поиск, все серии, продолжение с того места, где остановились, и свой список.',
    '',
    'Нажмите «Старт» и выберите, как смотреть: в Telegram, в браузере или в приложении для Android.',
  ].join('\n'),
  // Видно в профиле бота и когда ссылкой на бота делятся.
  shortDescription: 'Дорамы и фильмы Азии: каталог, поиск, все серии. Смотрите в Telegram, браузере или на Android.',
  commands: [{ command: 'start', description: 'Как смотреть: Telegram, браузер, Android' }],
  menuButton: { type: 'web_app', text: 'Дорама', web_app: { url: SITE } },
};

/** Что бот отправит в чат. startParam — хвост ссылки t.me/бот?start=tv-93405: тогда кнопки ведут сразу на эту дораму. */
function reply(chatId, startParam) {
  const linked = /^(tv|movie)-(\d{1,9})$/.exec(startParam || '');
  const page = linked ? SITE + '?' + linked[1] + '=' + linked[2] : SITE;
  return {
    method: 'sendPhoto',
    chat_id: chatId,
    photo: BANNER,
    caption: GREETING,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [{ text: linked ? '▶️ Открыть в Telegram' : '▶️ Смотреть в Telegram', web_app: { url: page } }],
        [{ text: '🌐 В браузере', url: page }, { text: '📱 Android', url: APK }],
      ],
    },
  };
}

function json(data) {
  return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}

export default {
  async fetch(request) {
    // Сообщение от Telegram.
    if (request.method === 'POST') {
      let update = null;
      try { update = await request.json(); } catch (e) { /* не Telegram — отвечать нечем */ }
      const message = update && update.message;
      // Кнопка, открывающая мини-приложение, работает только в личном чате с ботом.
      if (!message || !message.chat || message.chat.type !== 'private') return new Response('ok');
      const text = typeof message.text === 'string' ? message.text : '';
      const start = /^\/start(?:@\w+)?(?:\s+(\S+))?/.exec(text);
      return json(reply(message.chat.id, start ? start[1] : ''));
    }

    // Адрес функции открыли в браузере — страница подключения бота.
    return new Response(SETUP_PAGE, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
        // Страница может обращаться только к Telegram: токен больше никуда уйти не может.
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https://u14n.github.io; connect-src https://api.telegram.org; form-action 'none'; base-uri 'none'",
      },
    });
  },
};

const SETUP_PAGE = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Бот «Дорама» — подключение</title>
<style>
  body { margin: 0; padding: 32px 20px; background: #0b0b0f; color: #fff; font: 16px/1.5 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
  main { max-width: 560px; margin: 0 auto; }
  .banner { display: block; width: 100%; aspect-ratio: 2 / 1; margin: 0 0 24px; border-radius: 14px; background: #17171c; object-fit: cover; }
  h1 { margin: 0 0 12px; font-size: 24px; }
  p { margin: 0 0 14px; color: #dcdce2; }
  input { width: 100%; height: 46px; padding: 0 12px; box-sizing: border-box; border: 1px solid #3a3a44; border-radius: 8px; background: #17171c; color: #fff; font: inherit; }
  input:focus-visible, button:focus-visible { outline: 2px solid #e5484d; outline-offset: 2px; }
  button { margin-top: 12px; height: 46px; padding: 0 22px; border: 0; border-radius: 8px; background: #e5484d; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  button:disabled { opacity: 0.6; cursor: default; }
  #result { margin: 16px 0 0; padding: 12px 14px; border-radius: 10px; background: #17171c; }
  #steps { margin: 10px 0 0; padding: 0; list-style: none; }
  #steps li { padding: 3px 0; color: #dcdce2; }
  #steps .bad { color: #ff9b9e; }
  .hint { margin-top: 18px; font-size: 13px; color: #a4a4ae; }
</style>
</head>
<body>
<main>
  <img class="banner" src="${BANNER}" alt="">
  <h1>Бот «Дорама»</h1>
  <p>Функция работает. Вставьте токен бота — и за один раз бот научится отвечать на «Старт», получит описание, команду и кнопку «Дорама» в меню.</p>
  <form id="form">
    <input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="Токен бота из BotFather" aria-label="Токен бота">
    <button id="go" type="submit">Подключить и оформить</button>
  </form>
  <div id="result" role="status" hidden>
    <span id="status"></span>
    <ul id="steps"></ul>
  </div>
  <p class="hint">Токен — строка вида 123456789:AA…, её выдаёт @BotFather (команда /mybots → ваш бот → API Token). С этой страницы он уходит только в Telegram (api.telegram.org) и нигде не сохраняется.</p>
</main>
<script>
(function () {
  var PROFILE = ${JSON.stringify(PROFILE)};
  var form = document.getElementById('form');
  var input = document.getElementById('token');
  var button = document.getElementById('go');
  var result = document.getElementById('result');
  var status = document.getElementById('status');
  var steps = document.getElementById('steps');

  function say(text) { status.textContent = text; result.hidden = false; }
  function note(text, bad) {
    var li = document.createElement('li');
    li.textContent = (bad ? '✕ ' : '✓ ') + text;
    if (bad) li.className = 'bad';
    steps.appendChild(li);
  }

  /** Один запрос в Telegram. Возвращает '' при успехе или текст ошибки. */
  function call(token, method, params) {
    var query = Object.keys(params).map(function (key) {
      var value = params[key];
      if (typeof value !== 'string') value = JSON.stringify(value);
      return key + '=' + encodeURIComponent(value);
    }).join('&');
    return fetch('https://api.telegram.org/bot' + token + '/' + method + '?' + query)
      .then(function (r) { return r.json(); })
      .then(function (data) { return data && data.ok ? '' : ((data && data.description) || 'ошибка'); });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var token = input.value.trim();
    steps.textContent = '';
    if (!/^[0-9]{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) {
      say('Это не похоже на токен бота. Скопируйте его из BotFather целиком.');
      return;
    }
    var jobs = [
      ['Ответ на «Старт»', 'setWebhook', { url: location.origin + '/', allowed_updates: ['message'], drop_pending_updates: 'true' }],
      ['Описание в пустом чате', 'setMyDescription', { description: PROFILE.description }],
      ['Короткое описание в профиле', 'setMyShortDescription', { short_description: PROFILE.shortDescription }],
      ['Команда /start в меню', 'setMyCommands', { commands: PROFILE.commands }],
      ['Кнопка «Дорама» у поля ввода', 'setChatMenuButton', { menu_button: PROFILE.menuButton }],
    ];
    var failed = 0;
    button.disabled = true;
    say('Подключаю…');

    function next(i) {
      if (i >= jobs.length) return Promise.resolve();
      var job = jobs[i];
      return call(token, job[1], job[2]).then(function (error) {
        if (error) { failed += 1; note(job[0] + ' — Telegram ответил: ' + error, true); }
        else note(job[0]);
        // Если не прошёл первый запрос, токен неверный: остальные делать незачем.
        if (error && i === 0) return undefined;
        return next(i + 1);
      });
    }

    next(0).then(function () {
      if (!failed) {
        input.value = '';
        say('Готово. Откройте бота в Telegram и нажмите «Старт» (или напишите ему /start).');
      } else {
        say(steps.children.length > 1
          ? 'Получилось не всё. Нажмите кнопку ещё раз.'
          : 'Не получилось. Проверьте токен и попробуйте ещё раз.');
      }
    }).catch(function () {
      say('Не получилось связаться с Telegram. Проверьте интернет и попробуйте ещё раз.');
    }).then(function () { button.disabled = false; });
  });
})();
</script>
</body>
</html>`;
