import { el, clear } from '../lib/dom.js';
import { startCamera, cameraErrorInfo } from '../vision/camera.js';
import { createLandmarker } from '../vision/landmarker.js';
import { extractFeatures } from '../vision/features.js';

const TAKES = 5; // exemplars captured per sign (DESIGN §5 "record N samples")

export async function renderTeach(app, view) {
  view.className = 'screen';

  const video = el('video', { playsinline: '', muted: '', 'aria-hidden': 'true' });
  const stage = el('div', { class: 'stage' }, video);
  const statusEl = el('p', { class: 'speech-note', 'aria-live': 'polite' }, 'Point the camera at your hand, name the sign, then capture five takes.');
  const countdownEl = el('div', { class: 'countdown', 'aria-hidden': 'true' });

  const nameInput = el('input', { class: 'input', type: 'text', placeholder: 'Name this sign (e.g. HELLO)', 'aria-label': 'Sign name', maxlength: '24' });
  const captureBtn = el('button', { class: 'btn btn--primary' }, `Capture take 1 of ${TAKES}`);
  const saveBtn = el('button', { class: 'btn', disabled: '' }, 'Save sign');
  const resetBtn = el('button', { class: 'btn btn--quiet' }, 'Clear takes');

  const listEl = el('div', { class: 'sign-list' });
  const listWrap = el('section', { class: 'card' },
    el('h2', { style: 'font-size:var(--text-heading-sm);margin-bottom:12px' }, 'Your signs'),
    listEl,
    el('div', { style: 'display:flex;gap:8px;margin-top:12px;flex-wrap:wrap' },
      el('button', { class: 'btn btn--quiet', onclick: doExport }, 'Export backup'),
      el('label', { class: 'btn btn--quiet', style: 'cursor:pointer' }, 'Import',
        el('input', { type: 'file', accept: 'application/json', hidden: '', onchange: doImport })),
    ),
  );

  const captureCard = el('section', { class: 'card' },
    el('h2', { style: 'font-size:var(--text-heading-sm);margin-bottom:12px' }, 'Teach a new sign'),
    el('div', { style: 'position:relative' }, stage,
      el('div', { style: 'position:absolute;inset:0;display:grid;place-items:center' }, countdownEl)),
    el('div', { style: 'display:grid;gap:8px;margin-top:12px' },
      nameInput,
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, captureBtn, resetBtn, saveBtn),
      statusEl,
      el('p', { class: 'onboard__fineprint' }, 'Static hand poses work best (like the built-in letters). Signs that need motion aren’t captured yet. Everything stays on this device.'),
    ),
  );

  view.append(el('div', { class: 'teach-grid' }, captureCard, listWrap));

  // ---- state ----
  let takes = [];
  let landmarker = null;
  let cam = null;
  let latestFeatures = null;
  let rafId = 0;
  let disposed = false;
  let capturing = false;
  let lastVideoTime = -1;

  function updateButtons() {
    captureBtn.textContent = takes.length < TAKES
      ? `Capture take ${takes.length + 1} of ${TAKES}`
      : `${TAKES} takes ready`;
    captureBtn.disabled = capturing || takes.length >= TAKES || !latestFeatures;
    saveBtn.disabled = takes.length < TAKES || !nameInput.value.trim();
    resetBtn.disabled = takes.length === 0;
  }

  async function refreshList() {
    const signs = await app.refreshPersonalSigns();
    clear(listEl);
    if (!signs.length) {
      listEl.append(el('p', { class: 'transcript__empty' }, 'No taught signs yet.'));
      return;
    }
    for (const sign of signs) {
      listEl.append(el('div', { class: 'sign-item' },
        el('span', { class: 'sign-item__name' }, sign.name),
        el('span', { class: 'sign-item__meta' }, `${sign.exemplars.length} takes`),
        el('button', {
          class: 'btn btn--quiet', style: 'padding:6px 12px',
          onclick: async () => { await app.library.delete(sign.name); refreshList(); },
        }, 'Delete'),
      ));
    }
  }

  captureBtn.onclick = () => {
    if (capturing || !latestFeatures || takes.length >= TAKES) return;
    capturing = true;
    let n = 3;
    countdownEl.textContent = String(n);
    updateButtons();
    const tick = setInterval(() => {
      n--;
      if (n > 0) { countdownEl.textContent = String(n); return; }
      clearInterval(tick);
      countdownEl.textContent = '';
      if (latestFeatures) {
        takes.push(Array.from(latestFeatures.vec));
        statusEl.textContent = `Captured take ${takes.length} of ${TAKES}.`;
      } else {
        statusEl.textContent = 'No hand detected — try again.';
      }
      capturing = false;
      updateButtons();
    }, 500);
  };

  resetBtn.onclick = () => { takes = []; statusEl.textContent = 'Takes cleared.'; updateButtons(); };
  nameInput.oninput = updateButtons;

  saveBtn.onclick = async () => {
    const name = nameInput.value.trim();
    if (!name || takes.length < TAKES) return;
    try {
      await app.library.save(name.toUpperCase(), takes);
      statusEl.textContent = `Saved “${name.toUpperCase()}”. It’s recognized now.`;
      takes = [];
      nameInput.value = '';
      updateButtons();
      refreshList();
    } catch (err) {
      statusEl.textContent = err.message;
    }
  };

  async function doExport() {
    const json = await app.library.export();
    const blob = new Blob([json], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'signbridge-signs.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function doImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await app.library.import(await file.text());
      statusEl.textContent = `Imported ${count} sign(s).`;
      refreshList();
    } catch (err) {
      statusEl.textContent = err.message;
    }
    e.target.value = '';
  }

  async function boot() {
    try {
      cam = await startCamera(video);
    } catch (err) {
      const info = cameraErrorInfo(err);
      clear(stage);
      stage.classList.add('stage__blocked');
      stage.append(el('div', { class: 'card', style: 'text-align:center' },
        el('h2', { style: 'font-size:var(--text-heading-sm)' }, info.title),
        el('p', {}, info.body)));
      return;
    }
    try {
      landmarker = await createLandmarker();
    } catch {
      statusEl.textContent = 'Recognizer failed to load — reload the page.';
      return;
    }
    loop();
  }

  function loop() {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    if (document.hidden || !landmarker || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const result = landmarker.detectForVideo(video, performance.now());
    const lm = result?.landmarks?.[0] ?? null;
    latestFeatures = lm ? extractFeatures(lm) : null;
    if (!capturing) {
      stage.classList.toggle('chip--live', false);
      if (!latestFeatures && !takes.length) statusEl.textContent = 'Show your hand to the camera.';
      updateButtons();
    }
  }

  refreshList();
  updateButtons();
  boot();

  return function dispose() {
    disposed = true;
    cancelAnimationFrame(rafId);
    cam?.stop();
    try { landmarker?.close(); } catch { /* already gone */ }
  };
}
