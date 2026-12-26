// What a website's page may ask the app. Framecast's player runs inside the page, so the site's own scripts can call
// window.__xrvpApp too. So a website gets only what playing its video needs, only about its own address, and never your
// history, favourites, likes or private list. App home (start.html) may ask for everything.
// (Your own Chrome asks through the extension, which has a shorter list: app/instance.js CAST_HERE_ACTIONS.)
const { START } = require('./paths');
const { log } = require('./log');

const FOR_PAGES = new Set([
  ...['settings', 'font', 'controllermodel', 'thumb', 'log', 'report', 'problem', 'home', 'fromchrome', 'robotfile'],
  ...['vrstatus', 'startsteamvr', 'dashboard', 'hidedash', 'bigscreen', 'roomcolour', 'buttons', 'buttonpresses'],
  ...[
    'vrstarting',
    'vrstarted',
    'vrfirst',
    'vrheld',
    'vrcheck',
    'vrended',
    'vrrestart',
    'skipad',
    'skipadhere',
    'keeppress',
  ],
  ...['play', 'framecast', 'reopen', 'browser', 'chrome', 'openinchrome', 'backtochrome', 'backtomine', 'backtotab'],
  ...['restartwindow', 'restartbrowser', 'stalechrome', 'reconnectvr', 'presscast'],
]);
// About one video or site: always the page that asks, whatever address it sends.
const ABOUT_ITSELF = {
  saved: (arg, url) => url,
  isadult: (arg, url) => url,
  fav: (arg, url) => ({ ...arg, url }),
  like: (arg, url) => ({ ...arg, url }),
  watched: (arg, url) => ({ ...arg, url }),
  detected: (arg, url) => ({ ...arg, url }),
  markadultvideo: (arg, url) => ({ ...arg, url }),
};
const PAGE_SETTINGS = new Set(['browsertip']); // the ones a page itself changes (page/bar.js)

// These answer App home with everything you made private. A page hears only that it was done.
const ANSWERS_WITH_LISTS = new Set(['markadultvideo', 'detected']);
const withoutLists = (action, answer) => (ANSWERS_WITH_LISTS.has(action) ? 'ok' : answer);

const isHome = url => url.split(/[?#]/)[0] === START;

// ask(action, arg, page): the app's own actions (app/actions.js).
const pageAsks = ask => async (action, arg, page) => {
  const url = page.url();
  if (isHome(url)) return ask(action, arg, page);
  if (Object.hasOwn(ABOUT_ITSELF, action))
    return withoutLists(action, await ask(action, ABOUT_ITSELF[action](arg, url), page));
  if (FOR_PAGES.has(action) || (action === 'setsetting' && PAGE_SETTINGS.has(arg?.name))) return ask(action, arg, page);
  log('refused: a website asked for', String(action).slice(0, 30));
  return null;
};

module.exports = { pageAsks, withoutLists, FOR_PAGES, ABOUT_ITSELF };
