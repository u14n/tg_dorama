// Ответ бота на «Старт»: приветствие с кнопками «Смотреть в Telegram», «Открыть в браузере», «Приложение для Android».
//
// Это облачная функция Cloudflare Workers (бесплатный тариф). Telegram присылает ей каждое сообщение,
// написанное боту, а она в ответ говорит Telegram, что отправить. Своего сервера не нужно.
//
// Токена бота здесь нет, и функции он не нужен: ответ уходит прямо в ответе на запрос Telegram.
// Токен понадобится один раз — чтобы сказать Telegram адрес функции; это делается на странице самой функции
// (откройте её адрес в браузере), и токен при этом уходит только в Telegram.
//
// Как подключить — в README.md, раздел «Ответ бота на „Старт“».

const SITE = 'https://u14n.github.io/tg_dorama/';
const APK = 'https://github.com/u14n/tg_dorama/releases/latest/download/dorama.apk';

const GREETING = [
  'Привет! Это «Дорама» — корейские, китайские, японские и тайские сериалы и фильмы.',
  '',
  'Каталог, поиск, все серии, продолжение с того места, где остановились.',
  '',
  'Выберите, как смотреть:',
].join('\n');

/** Что бот отправит в чат. startParam — хвост ссылки t.me/бот?start=tv-93405: тогда кнопки ведут сразу на эту дораму. */
function reply(chatId, startParam) {
  const linked = /^(tv|movie)-(\d{1,9})$/.exec(startParam || '');
  const page = linked ? SITE + '?' + linked[1] + '=' + linked[2] : SITE;
  return {
    method: 'sendMessage',
    chat_id: chatId,
    text: GREETING,
    reply_markup: {
      inline_keyboard: [
        [{ text: '▶️ Смотреть в Telegram', web_app: { url: page } }],
        [{ text: '🌐 Открыть в браузере', url: page }],
        [{ text: '📱 Приложение для Android', url: APK }],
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
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://api.telegram.org; form-action 'none'; base-uri 'none'",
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
  h1 { margin: 0 0 12px; font-size: 24px; }
  p { margin: 0 0 14px; color: #dcdce2; }
  input { width: 100%; height: 46px; padding: 0 12px; box-sizing: border-box; border: 1px solid #3a3a44; border-radius: 6px; background: #17171c; color: #fff; font: inherit; }
  button { margin-top: 12px; height: 46px; padding: 0 20px; border: 0; border-radius: 6px; background: #fff; color: #000; font: inherit; font-weight: 700; cursor: pointer; }
  button:disabled { opacity: 0.6; cursor: default; }
  #result { margin-top: 16px; padding: 12px; border-radius: 8px; background: #17171c; }
  .hint { font-size: 13px; color: #a4a4ae; }
</style>
</head>
<body>
<main>
  <h1>Бот «Дорама»</h1>
  <p>Функция работает. Осталось один раз сообщить Telegram её адрес — тогда бот начнёт отвечать на «Старт».</p>
  <form id="form">
    <input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="Токен бота из BotFather" aria-label="Токен бота">
    <button id="go" type="submit">Подключить бота</button>
  </form>
  <p id="result" role="status" hidden></p>
  <p class="hint">Токен — строка вида 123456789:AA…, её выдаёт @BotFather (команда /mybots → ваш бот → API Token). С этой страницы он уходит только в Telegram (api.telegram.org) и нигде не сохраняется.</p>
</main>
<script>
(function () {
  var form = document.getElementById('form');
  var input = document.getElementById('token');
  var button = document.getElementById('go');
  var result = document.getElementById('result');
  function say(text) { result.textContent = text; result.hidden = false; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var token = input.value.trim();
    if (!/^[0-9]{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) {
      say('Это не похоже на токен бота. Скопируйте его из BotFather целиком.');
      return;
    }
    var hook = location.origin + '/';
    var url = 'https://api.telegram.org/bot' + token + '/setWebhook'
      + '?url=' + encodeURIComponent(hook)
      + '&allowed_updates=' + encodeURIComponent('["message"]')
      + '&drop_pending_updates=true';
    button.disabled = true;
    say('Подключаю…');
    fetch(url).then(function (r) { return r.json(); }).then(function (data) {
      if (data && data.ok) {
        input.value = '';
        say('Готово. Откройте бота в Telegram и нажмите «Старт» (или напишите ему /start).');
      } else {
        say('Telegram ответил: ' + ((data && data.description) || 'ошибка') + '. Проверьте токен.');
      }
    }).catch(function () {
      say('Не получилось связаться с Telegram. Проверьте интернет и попробуйте ещё раз.');
    }).then(function () { button.disabled = false; });
  });
})();
</script>
</body>
</html>`;
