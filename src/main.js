import { App } from './app.js';
import { clear, el } from './lib/dom.js';
import { renderOnboarding } from './ui/onboarding.js';
import { renderTranslate } from './ui/translate.js';
import { renderTeach } from './ui/teach.js';
import { renderTranscript } from './ui/transcript.js';
import { renderSettings } from './ui/settings.js';
import { renderCapture } from './ui/capture.js';

const app = new App();
const root = document.getElementById('app');

const ROUTES = {
  translate: renderTranslate,
  teach: renderTeach,
  transcript: renderTranscript,
  settings: renderSettings,
  capture: renderCapture, // hidden dev tool (#/capture) — not in the nav
};

let cleanup = null;

function topbar(active) {
  const link = (route, label) =>
    el('a', {
      class: 'topbar__link',
      href: `#/${route}`,
      'aria-current': active === route ? 'page' : null,
    }, label);

  return el('header', { class: 'topbar' },
    el('a', { class: 'topbar__brand', href: '#/translate' }, 'Signbridge'),
    el('span', { class: 'topbar__pack', title: 'Active sign language' }, 'ASL · fingerspelling'),
    el('div', { class: 'topbar__spacer' }),
    el('nav', { 'aria-label': 'Screens', style: 'display:flex;gap:4px' },
      link('translate', 'Translate'),
      link('teach', 'Teach'),
      link('transcript', 'Transcript'),
      link('settings', 'Settings'),
    ),
  );
}

async function router() {
  if (typeof cleanup === 'function') { cleanup(); cleanup = null; }
  clear(root);

  if (!app.settings.onboarded) {
    cleanup = renderOnboarding(app, root, () => { location.hash = '#/translate'; router(); });
    return;
  }

  const route = (location.hash.replace(/^#\/?/, '') || 'translate').split('?')[0];
  const render = ROUTES[route] ?? renderTranslate;

  const shell = el('div');
  shell.append(topbar(route));
  const view = el('main', { id: 'view' });
  shell.append(view);
  root.append(shell);

  cleanup = await render(app, view);
}

window.addEventListener('hashchange', router);
router();
