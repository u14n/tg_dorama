// Запуск приложения: подключает экраны и восстанавливает сохранённые данные.

import * as tg from './tg.js';
import * as store from './store.js';
import * as tmdb from './tmdb.js';
import * as router from './router.js';
import * as home from './home.js';
import * as search from './search.js';
import * as mine from './mine.js';
import * as browse from './browse.js';
import * as detail from './detail.js';
import * as watch from './watch.js?v=5';   // ?v= — чтобы Telegram взял свежий файл, а не старый из своего запаса
import * as settings from './settings.js';

const BACKGROUND = '#0b0b0f';   // тот же цвет, что --bg в styles.css

tg.init(BACKGROUND);
store.load();
tmdb.loadKey();

// Главные разделы — в нижнем меню; остальные экраны открываются поверх.
router.register('home', home.screen);
router.register('search', search.screen);
router.register('mine', mine.screen);
router.register('browse', browse.screen);
router.register('detail', detail.screen);
router.register('watch', watch.screen);
router.register('settings', settings.screen);
for (const part of [home, search, mine, browse, detail, watch]) part.init();

router.start();

// Список и ключ из облака Telegram подтягиваются уже после того, как экран показан.
store.sync();
tmdb.syncKey();
