import { el, clear } from '../lib/dom.js';
import { startCamera, cameraErrorInfo } from '../vision/camera.js';
import { createLandmarker, HAND_CONNECTIONS } from '../vision/landmarker.js';
import { extractFeatures } from '../vision/features.js';
import { classifyStatic, SUPPORTED_SIGNS } from '../vision/heuristics.js';
import { worldThumbDepth } from '../vision/featuresWorld.js';
import { emptyDataset, makeSample, labelCounts, mergeDataset } from '../lib/dataset.js';

const STORE_KEY = 'signbridge.dataset.v1';
const TAKES = 15;

/**
 * Dev tool (hidden route #/capture): record labeled landmark samples for the eval harness and
 * future model training (Track A). Stores RAW image + world landmarks + handedness, so the same
 * data serves eval, world-depth calibration, and training without recapturing. Not in the nav.
 */
export function renderCapture(app, view) {
  view.className = 'screen';

  let dataset = loadDataset();
  let selected = 'N';
  // Who is signing. Written onto every sample so the eval harness can split by signer
  // rather than at random — without it a capture is unsplittable (see src/lib/split.js).
  let signer = localStorage.getItem('signbridge.signer') || '';
  let takeNo = Number(localStorage.getItem('signbridge.takeNo') || '0');

  const video = el('video', { playsinline: '', muted: '', 'aria-hidden': 'true' });
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const liveChip = el('span', { class: 'chip' }, el('span', { class: 'chip__dot' }), el('span', {}, 'starting…'));
  const stage = el('div', { class: 'stage' }, video, canvas, el('div', { class: 'stage__state' }, liveChip));

  const countdownEl = el('div', { class: 'countdown', 'aria-hidden': 'true' });
  const stageWrap = el('div', { style: 'position:relative' }, stage,
    el('div', { style: 'position:absolute;inset:0;display:grid;place-items:center' }, countdownEl));

  const signerInput = el('input', {
    class: 'input', type: 'text', value: signer, maxlength: '32', placeholder: 'e.g. shreyaan',
    'aria-label': 'Signer name', style: 'width:150px',
    oninput: (e) => {
      signer = e.target.value.trim();
      localStorage.setItem('signbridge.signer', signer);
      updateRecordState();
    },
  });

  const labelInput = el('input', {
    class: 'input', type: 'text', value: selected, maxlength: '16',
    'aria-label': 'Label to capture', style: 'width:120px;text-align:center;text-transform:uppercase',
    oninput: (e) => { selected = e.target.value.toUpperCase(); e.target.value = selected; },
  });

  const chipRow = el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px' },
    ...SUPPORTED_SIGNS.filter((s) => s.length === 1).map((s) =>
      el('button', {
        class: 'btn btn--quiet', style: 'padding:6px 12px',
        onclick: () => { selected = s; labelInput.value = s; },
      }, s)),
  );

  const recordBtn = el('button', { class: 'btn btn--primary' }, `Record ${TAKES}`);
  const statusEl = el('p', { class: 'speech-note', 'aria-live': 'polite' }, 'Name the signer, pick a label, hold the sign, then Record.');
  function updateRecordState() {
    recordBtn.disabled = !signer || !!recording;
    recordBtn.title = signer ? '' : 'Enter a signer name first';
  }
  const countsEl = el('div', { class: 'sign-list' });

  const exportBtn = el('button', { class: 'btn btn--quiet', onclick: doExport }, 'Export dataset');
  const importLabel = el('label', { class: 'btn btn--quiet', style: 'cursor:pointer' }, 'Import',
    el('input', { type: 'file', accept: 'application/json', hidden: '', onchange: doImport }));
  const clearBtn = el('button', { class: 'btn btn--quiet', onclick: doClear }, 'Clear all');

  view.append(
    el('div', { style: 'display:grid;gap:20px' },
      el('div', { style: 'display:flex;align-items:baseline;gap:12px' },
        el('h1', { style: 'font-size:var(--text-heading)' }, 'Capture'),
        el('span', { class: 'speech-note' }, 'Dev tool — labeled samples for eval & training'),
      ),
      stageWrap,
      el('section', { class: 'card', style: 'display:grid;gap:12px' },
        el('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap' },
          el('span', { class: 'row__label', style: 'flex:none' }, el('b', {}, 'Signer')),
          signerInput,
          el('span', { class: 'row__label', style: 'flex:none' }, el('b', {}, 'Label')),
          labelInput, recordBtn),
        chipRow,
        statusEl,
        el('p', { class: 'onboard__fineprint' }, 'Hold the sign steady while recording. Aim for ~15–20 per letter across a few angles and lighting. Then run: npm run eval -- your-export.json'),
        el('p', { class: 'onboard__fineprint' }, 'Set Signer to whoever is in front of the camera, and change it when someone else takes over. The eval harness splits by signer so a model is always scored on hands it has never seen — which needs at least three different people. Capturing everything under one name produces data that cannot be split.'),
      ),
      el('section', { class: 'card', style: 'display:grid;gap:12px' },
        el('h2', { style: 'font-size:var(--text-heading-sm)' }, 'Dataset'),
        countsEl,
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, exportBtn, importLabel, clearBtn),
      ),
    ),
  );

  function loadDataset() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORE_KEY));
      if (stored?.samples) return stored;
    } catch { /* fall through */ }
    return emptyDataset();
  }
  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(dataset)); } catch { /* quota */ }
    drawCounts();
  }
  function drawCounts() {
    clear(countsEl);
    const counts = labelCounts(dataset);
    const labels = Object.keys(counts).sort();
    if (!labels.length) { countsEl.append(el('p', { class: 'transcript__empty' }, 'No samples yet.')); return; }
    countsEl.append(el('p', { class: 'speech-note' }, `${dataset.samples.length} samples across ${labels.length} labels`));
    for (const l of labels) {
      countsEl.append(el('div', { class: 'sign-item' },
        el('span', { class: 'sign-item__name' }, l),
        el('span', { class: 'sign-item__meta' }, `${counts[l]}`),
        el('button', { class: 'btn btn--quiet', style: 'padding:4px 10px',
          onclick: () => { dataset.samples = dataset.samples.filter((s) => s.label !== l); persist(); } }, 'Remove')));
    }
  }

  function doExport() {
    const blob = new Blob([JSON.stringify(dataset)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `signbridge-dataset-${Date.now()}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function doImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try { mergeDataset(dataset, JSON.parse(await file.text())); persist(); statusEl.textContent = 'Imported.'; }
    catch (err) { statusEl.textContent = err.message; }
    e.target.value = '';
  }
  function doClear() {
    if (!confirm('Clear all captured samples?')) return;
    dataset = emptyDataset();
    persist();
  }

  // ---- capture loop ----
  let landmarker = null, cam = null, rafId = 0, disposed = false, lastVideoTime = -1;
  let latest = null;             // { landmarks, worldLandmarks, handedness }
  let recording = null;          // { label, remaining }
  const ctx = canvas.getContext('2d');

  recordBtn.onclick = () => {
    const label = selected.trim();
    if (!label) { statusEl.textContent = 'Enter a label first.'; return; }
    if (!signer) { statusEl.textContent = 'Enter a signer name first — samples without one cannot be split.'; return; }
    if (recording) return;
    let n = 3;
    countdownEl.textContent = String(n);
    recordBtn.disabled = true;
    const tick = setInterval(() => {
      n--;
      if (n > 0) { countdownEl.textContent = String(n); return; }
      clearInterval(tick);
      countdownEl.textContent = '';
      takeNo++;
      localStorage.setItem('signbridge.takeNo', String(takeNo));
      recording = { label, remaining: TAKES, got: 0, take: `${signer}-${label}-${takeNo}` };
      statusEl.textContent = `Recording ${label}…`;
    }, 450);
  };

  async function boot() {
    try { cam = await startCamera(video); }
    catch (err) { const i = cameraErrorInfo(err); clear(stage); stage.classList.add('stage__blocked');
      stage.append(el('div', { class: 'card', style: 'text-align:center' }, el('h2', {}, i.title), el('p', {}, i.body))); return; }
    try { landmarker = await createLandmarker(); }
    catch { liveChip.lastChild.textContent = 'recognizer failed to load'; return; }
    canvas.width = video.videoWidth || 960; canvas.height = video.videoHeight || 720;
    loop();
  }

  function loop() {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    if (document.hidden || !landmarker || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    const res = landmarker.detectForVideo(video, performance.now());
    const landmarks = res?.landmarks?.[0] ?? null;
    const worldLandmarks = res?.worldLandmarks?.[0] ?? null;
    const handedness = (res?.handedness || res?.handednesses)?.[0]?.[0]?.categoryName ?? null;
    latest = landmarks ? { landmarks, worldLandmarks, handedness } : null;
    drawOverlay(landmarks);

    // Live prediction + world depth readout (helps spot mislabels and calibrate N/S).
    if (landmarks) {
      const f = extractFeatures(landmarks);
      const pred = f ? classifyStatic(f) : null;
      const depth = worldLandmarks ? worldThumbDepth(worldLandmarks, handedness) : null;
      liveChip.classList.add('chip--live');
      liveChip.lastChild.textContent =
        `${pred ? `${pred.label} ${(pred.confidence * 100).toFixed(0)}%` : '—'}` +
        `${depth != null ? `  ·  depth ${depth.toFixed(2)}` : ''}`;
    } else {
      liveChip.classList.remove('chip--live');
      liveChip.lastChild.textContent = 'show your hand';
    }

    // Capture frames while recording.
    if (recording && latest) {
      dataset.samples.push(makeSample(recording.label, latest, { group: signer, take: recording.take }));
      recording.got++;
      recording.remaining--;
      if (recording.remaining <= 0) {
        persist();
        statusEl.textContent = `Saved ${recording.got} × ${recording.label}.`;
        recording = null;
        updateRecordState();
      }
    }
  }

  function drawOverlay(landmarks) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!landmarks) return;
    const W = canvas.width, H = canvas.height;
    ctx.strokeStyle = recording ? 'rgba(41,142,245,0.95)' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(landmarks[a].x * W, landmarks[a].y * H);
      ctx.lineTo(landmarks[b].x * W, landmarks[b].y * H);
      ctx.stroke();
    }
  }

  drawCounts();
  updateRecordState();
  boot();

  return function dispose() {
    disposed = true;
    cancelAnimationFrame(rafId);
    cam?.stop();
    try { landmarker?.close(); } catch { /* gone */ }
  };
}
