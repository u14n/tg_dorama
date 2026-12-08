// Kodik: поиск плеера и разбор сообщений плеера.
//
// Плеер ищет официальный виджет Kodik (kodik-add.com/add-players.min.js) — тот же скрипт,
// который ставят на сайты. Ни своего токена, ни сервера для этого не нужно.
//
// Виджет запускается в скрытой изолированной рамке (sandbox без allow-same-origin):
// сторонний скрипт не видит ни данных Telegram, ни хранилища приложения.
// Наружу уходит только то, что вы искали.

const WIDGET_URL = 'https://kodik-add.com/add-players.min.js';
const LOOKUP_TIMEOUT_MS = 15000;
const QUERY_FIELDS = ['title', 'year', 'types', 'kinopoiskID', 'imdbID', 'shikimoriID', 'mdlID', 'onlyTranslationID'];

/** Типы материалов Kodik: чтобы сериал не перепутать с одноимённым фильмом. */
export const KODIK_TYPES = {
  // Без русских и советских типов: в каталоге только азиатское, а одноимённое русское дало бы ложное совпадение.
  tv: 'foreign-serial,anime-serial,cartoon-serial,multi-part-film',
  movie: 'foreign-movie,anime,foreign-cartoon',
};

const HELPER_HTML = `<!doctype html><meta charset="utf-8"><script>
(function () {
  var answered = false;
  function reply(payload) {
    if (answered) return;
    answered = true;
    parent.postMessage({ kinoLookup: payload }, '*');
  }
  window.addEventListener('message', function (ev) {
    if (ev.source !== parent || !ev.data || !ev.data.kinoQuery || window.kodikAddPlayers) return;
    var cfg = ev.data.kinoQuery;
    cfg.foundCallback = function (data, link) { reply({ found: true, link: link }); };
    cfg.notFoundCallback = function (data) { reply({ found: false, allowed: data ? data.allowed : null }); };
    window.kodikAddPlayers = cfg;
    var s = document.createElement('script');
    s.src = '${WIDGET_URL}';
    s.onerror = function () { reply({ error: 'widget-load' }); };
    document.head.appendChild(s);
  });
  // Если запрос виджета к Kodik не прошёл, виджет падает на разборе пустого ответа.
  window.addEventListener('error', function () { reply({ error: 'widget-failed' }); });
  parent.postMessage({ kinoLookupReady: true }, '*');
})();
</script>`;

/**
 * Ищет плеер. query — поля из QUERY_FIELDS.
 * Возвращает { found: true, link } либо { found: false, blocked }.
 * Бросает ошибку, если Kodik не ответил.
 */
export function findPlayer(query) {
  const cfg = {};
  for (const field of QUERY_FIELDS) {
    if (query[field] != null && query[field] !== '') cfg[field] = String(query[field]);
  }
  // Без названия виджет подставил бы заголовок страницы; пробел означает «искать только по ID».
  if (!cfg.title) cfg.title = ' ';

  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.className = 'lookup-frame';
    frame.srcdoc = HELPER_HTML;

    const finish = (settle, value) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      frame.remove();
      settle(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('timeout')), LOOKUP_TIMEOUT_MS);

    function onMessage(ev) {
      if (ev.source !== frame.contentWindow || !ev.data) return;
      if (ev.data.kinoLookupReady) {
        frame.contentWindow.postMessage({ kinoQuery: cfg }, '*');
        return;
      }
      const answer = ev.data.kinoLookup;
      if (!answer) return;
      if (answer.error) {
        finish(reject, new Error(answer.error));
        return;
      }
      const link = answer.found ? normalizeLink(answer.link) : null;
      if (link) finish(resolve, { found: true, link });
      else finish(resolve, { found: false, blocked: answer.allowed === 0 });
    }

    window.addEventListener('message', onMessage);
    document.body.appendChild(frame);
  });
}

/** Приводит ссылку плеера к виду https://хост/путь без параметров. Всё, что не https, отбрасывает. */
export function normalizeLink(link) {
  if (typeof link !== 'string') return null;
  let url;
  try {
    url = new URL(link.trim().replace(/^(?:https?:)?\/\//i, 'https://'));
  } catch (e) {
    return null;
  }
  if (url.protocol !== 'https:' || !url.hostname.includes('.')) return null;
  return url.origin + url.pathname;
}

/** Ссылка плеера с местом, откуда продолжить: сезон, серия, секунда. */
export function playerUrl(link, { season = null, episode = null, startFrom = 0 } = {}) {
  const url = new URL(link);
  if (season != null) url.searchParams.set('season', season);
  if (episode != null) url.searchParams.set('episode', episode);
  if (startFrom > 0) url.searchParams.set('start_from', Math.floor(startFrom));
  return url.href;
}

/**
 * Разбирает сообщение плеера. Kodik присылает объекты вида
 * { key: 'kodik_player_time_update', value: 42 }; остальное игнорируем.
 */
export function readPlayerMessage(data) {
  let msg = data;
  if (typeof msg === 'string') {
    if (msg[0] !== '{') return null;
    try { msg = JSON.parse(msg); } catch (e) { return null; }
  }
  if (!msg || typeof msg.key !== 'string' || !msg.key.startsWith('kodik_player_')) return null;
  return { type: msg.key.slice('kodik_player_'.length), value: msg.value };
}

/**
 * Превращает то, что ввёл человек, в запрос.
 * Возвращает { key, title, query } либо { error }.
 */
export function parseQuery(input) {
  const text = String(input || '').trim().replace(/\s+/g, ' ');
  if (text.length < 2) return { error: 'Введите название фильма или сериала.' };

  let m;
  if ((m = text.match(/kinopoisk\.ru\/(?:film|series)\/(\d+)/i))) {
    return { key: 'kp-' + m[1], title: 'Кинопоиск ' + m[1], query: { kinopoiskID: m[1] } };
  }
  if ((m = text.match(/imdb\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d+)/i)) || (m = text.match(/^(tt\d{5,10})$/i))) {
    const id = m[1].toLowerCase();
    return { key: 'imdb-' + id, title: 'IMDb ' + id, query: { imdbID: id } };
  }
  if ((m = text.match(/shikimori\.[a-z]+\/animes\/[a-z]*(\d+)(?:-([a-z0-9-]+))?/i))) {
    return { key: 'sh-' + m[1], title: slugTitle(m[2]) || 'Shikimori ' + m[1], query: { shikimoriID: m[1] } };
  }
  if ((m = text.match(/mydramalist\.com\/(\d+)(?:-([a-z0-9-]+))?/i))) {
    return { key: 'mdl-' + m[1], title: slugTitle(m[2]) || 'MyDramaList ' + m[1], query: { mdlID: m[1] } };
  }
  if (/^(?:https?:\/\/|www\.)/i.test(text)) {
    return { error: 'Эту ссылку не разобрать. Подходят ссылки на страницу фильма с Кинопоиска, IMDb, Shikimori и MyDramaList.' };
  }

  const title = text.slice(0, 200);
  m = title.match(/^(.*\S)\s*\((\d{4})\)$/);
  const query = m ? { title: m[1], year: m[2] } : { title };
  return { key: 't-' + hash(normalizeTitle(title)), title, query };
}

function slugTitle(slug) {
  if (!slug) return '';
  const text = slug.replace(/-+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

function normalizeTitle(title) {
  return title.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Короткий устойчивый хеш строки (FNV-1a). Годится для ключей и раскраски, не для защиты. */
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
