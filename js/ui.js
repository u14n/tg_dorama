// Общие мелочи для экранов: значки, подписи, постеры, плитки, нижнее меню.

import { hash } from './kodik.js';
import { imageUrl } from './tmdb.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const svg = (body) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  home: svg('<path d="m3 11 9-8 9 8"/><path d="M5 9.5V20h14V9.5"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  bookmark: svg('<path d="M6 3.5h12V21l-6-4.5L6 21z"/>'),
  back: svg('<path d="m15 5-7 7 7 7"/>'),
  chevron: svg('<path d="m9 6 6 6-6 6"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.2"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>'),
  expand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  collapse: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  play: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>`,
  star: (on) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>`,
};

/**
 * Кнопка «Назад» на странице — только там, где нет кнопки в шапке Telegram.
 * over: true — круглая кнопка поверх картинки.
 */
export function backButton(hasTelegramBack, { over = false } = {}) {
  if (hasTelegramBack) return '';
  return over
    ? `<button type="button" class="back over" data-act="back" aria-label="Назад">${icons.back}</button>`
    : `<button type="button" class="back" data-act="back">${icons.back} Назад</button>`;
}

/** Нижнее меню главных разделов. */
export function tabbarHtml(active) {
  const tab = (id, icon, label) =>
    `<button type="button" data-act="tab" data-tab="${id}" ${active === id ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
  return `<nav class="tabbar" aria-label="Разделы">${tab('home', icons.home, 'Главная')}${tab('search', icons.search, 'Поиск')}${tab('mine', icons.bookmark, 'Моё')}</nav>`;
}

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0');
}

export function episodeText(item) {
  if (item.episode == null) return '';
  return (item.season != null && item.season > 1 ? item.season + ' сезон, ' : '') + item.episode + ' серия';
}

/** Строка под названием в списке: серия, озвучка, время. */
export function subtitle(item) {
  const parts = [episodeText(item), item.tr ? item.tr.title : ''];
  if (item.time > 0) parts.push(item.duration ? `${clock(item.time)} из ${clock(item.duration)}` : clock(item.time));
  return parts.filter(Boolean).join(' · ') || 'Ещё не смотрели';
}

export function percent(item) {
  return item.duration > 0 ? Math.min(100, Math.round((item.time / item.duration) * 100)) : 0;
}

export function toInt(value) {
  if (Number.isInteger(value)) return value;
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null;
}

export function plural(n, one, few, many) {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

const hue = (text) => parseInt(hash(text), 36) % 360;

/**
 * Постер. Под картинкой всегда лежит цветная плашка с названием:
 * она видна, пока картинка грузится, и остаётся, если постера нет.
 */
export function posterHtml(title, path, size = 'w342', extraClass = '') {
  const src = imageUrl(path, size);
  return `<span class="poster ${extraClass}" style="--hue:${hue(title)}">` +
    `<span class="poster-text">${esc(title)}</span>` +
    (src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : '') +
    `</span>`;
}

/** Маленькая картинка для строки списка: постер, а если его нет — буква на цветном фоне. */
export function thumbHtml(item) {
  if (item.poster) return posterHtml(item.title, item.poster, 'w154', 'thumb');
  const letter = (item.title.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase();
  return `<span class="avatar" style="--hue:${hue(item.title)}" aria-hidden="true">${esc(letter)}</span>`;
}

/** Карточка в сетке. withType: true — подписать «сериал»/«фильм» (в поиске они идут вперемешку). */
export function cardHtml(entry, { withType = false } = {}) {
  // В узкой карточке помещается две пометки: в каталоге — год и оценка, в поиске — тип и год.
  const meta = (withType
    ? [entry.type === 'movie' ? 'фильм' : 'сериал', entry.year]
    : [entry.year, entry.rating ? '★ ' + entry.rating.toFixed(1) : '']).filter(Boolean).join(' · ');
  return `
    <button type="button" class="card" data-act="detail" data-type="${entry.type}" data-id="${entry.id}">
      ${posterHtml(entry.title, entry.poster)}
      <span class="card-title">${esc(entry.title)}</span>
      <span class="card-meta">${esc(meta)}</span>
    </button>`;
}

/**
 * Крупная цифра места в топе. Рисуется как картинка (SVG), чтобы у всех плиток она была одного размера,
 * стояла ровно по нижнему краю постера и одинаково к нему примыкала. «10» сжимается до ширины одной цифры.
 */
function rankSvg(rank) {
  const fit = rank > 9 ? ' textLength="72" lengthAdjust="spacingAndGlyphs"' : '';
  return `<svg class="rank" viewBox="0 0 90 100" aria-hidden="true"><text x="76" y="98" text-anchor="end"${fit}>${rank}</text></svg>`;
}

/** Плитка на горизонтальной полке. rank — место в топе: крупная цифра слева от постера. */
export function tileHtml(entry, { rank = 0 } = {}) {
  const ids = `data-act="detail" data-type="${entry.type}" data-id="${entry.id}"`;
  const title = `<span class="tile-title">${esc(entry.title)}</span>`;
  return rank
    ? `<button type="button" class="tile ranked" ${ids} aria-label="${rank} место: ${esc(entry.title)}">
         <span class="rank-stage">${rankSvg(rank)}${posterHtml(entry.title, entry.poster)}</span>${title}
       </button>`
    : `<button type="button" class="tile" ${ids}>${posterHtml(entry.title, entry.poster)}${title}</button>`;
}

/** Плитка «Моего списка» на полке: постер, полоска просмотра, серия. */
export function itemTileHtml(item, { progress = false } = {}) {
  return `
    <button type="button" class="tile" data-act="open" data-key="${esc(item.key)}">
      ${posterHtml(item.title, item.poster, 'w342')}
      ${progress ? `<span class="bar"><i style="width:${percent(item)}%"></i></span>` : ''}
      <span class="tile-title">${esc(item.title)}</span>
      ${progress ? `<span class="tile-sub">${esc(episodeText(item) || 'фильм')}</span>` : ''}
    </button>`;
}

/** Заглушки, пока полка загружается. */
export function skeletonTiles(count = 6) {
  return Array.from({ length: count }, () => '<span class="tile skeleton" aria-hidden="true"><span class="poster"></span></span>').join('');
}
