import { el, clear } from '../lib/dom.js';
import { startCamera, cameraErrorInfo } from '../vision/camera.js';
import { createHolistic, readHolistic, HAND_CONNECTIONS, POSE_CONNECTIONS } from '../vision/holistic.js';
import { Assembler } from '../text/assembler.js';
import { cleanupSentence } from '../text/cleanup.js';
import { SpeechEngine, isSpeechSupported, isCloudSpeech } from '../speech/engine.js';
import { speak, speakSupported, stopSpeaking } from '../speech/speak.js';
import { thresholdFor } from '../lib/settings.js';

const STATE_LABEL = {
  boot: 'Starting…',
  loading: 'Loading the recognizer…',
  idle: 'Show your hand',
  tracking: 'Watching…',
  candidate: 'Reading…',
  cooldown: 'Got it',
  gesturing: 'Reading gesture…',
  gesture: 'Got it',
  error: 'Paused',
};

export async function renderTranslate(app, view) {
  await app.refreshPersonalSigns();

  const assembler = new Assembler();
  const recognizer = app.recognizer;

  // ---- DOM ----
  const video = el('video', { playsinline: '', muted: '', 'aria-hidden': 'true' });
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const stateChip = el('span', { class: 'chip' }, el('span', { class: 'chip__dot' }), el('span', {}, STATE_LABEL.boot));
  const notice = el('div', { class: 'stage__notice', hidden: '' });
  const stage = el('div', { class: 'stage' }, video, canvas,
    el('div', { class: 'stage__state' }, stateChip), notice);

  const heroWord = el('div', { class: 'caption-word', 'aria-hidden': 'true' });
  const heroCandidate = el('span', { class: 'caption-candidate' });
  const sentenceEl = el('div', { class: 'caption-sentence' });
  const liveRegion = el('div', { class: 'visually-hidden', 'aria-live': 'polite', 'aria-atomic': 'false' });

  const confDot = el('span', { class: 'conf__dot' });
  const confText = el('span', {}, '—');
  const confWrap = el('span', { class: 'conf' }, confDot, confText);
  const holdFill = el('div', { class: 'hold-track__fill' });
  const holdTrack = el('div', { class: 'hold-track' }, holdFill);

  const backspaceBtn = el('button', { class: 'btn btn--quiet', onclick: () => assembler.backspace(), title: 'Delete last letter' }, '⌫ Letter');
  const spaceBtn = el('button', { class: 'btn btn--quiet', onclick: () => assembler.wordBreak() }, 'Space');
  const speakBtn = speakSupported()
    ? el('button', { class: 'btn btn--quiet', onclick: speakSentence, title: 'Read the assembled text aloud' }, '🔊 Speak')
    : null;
  const commitBtn = el('button', { class: 'btn btn--primary', onclick: commitSentence }, 'Send to transcript');

  const captionMeta = el('div', { class: 'caption-meta' },
    app.settings.showConfidence ? confWrap : null,
    holdTrack,
    el('div', { style: 'flex:1' }),
    backspaceBtn, spaceBtn, speakBtn, commitBtn,
  );

  const captionBar = el('div', { class: 'card card--frost caption-bar' },
    heroWord, sentenceEl, captionMeta, liveRegion,
  );

  // ---- Speech / reply row ----
  const interimEl = el('div', { class: 'interim' });
  const replyInput = el('input', {
    class: 'input', type: 'text', placeholder: 'Type a reply…',
    'aria-label': 'Type a spoken reply',
    onkeydown: (e) => { if (e.key === 'Enter') sendTyped(); },
  });
  const micBtn = el('button', { class: 'btn', onclick: toggleMic });
  const speechNote = el('p', { class: 'speech-note' });
  const replyRow = el('div', { class: 'reply-row' }, micBtn, replyInput,
    el('button', { class: 'btn btn--quiet', onclick: sendTyped }, 'Send'));

  const speechCard = el('section', { class: 'card', 'aria-label': 'Reply side' },
    el('h2', { class: 'row__label', style: 'font-size:var(--text-heading-sm);margin-bottom:8px' }, 'Reply by voice or typing'),
    replyRow, interimEl, speechNote,
  );

  const hud = app.hud ? el('div', { class: 'hud' }, 'hud…') : null;

  const phraseHint = app.settings.phraseGestures
    ? el('p', { class: 'speech-note', style: 'text-align:center' },
        'Fingerspell letters — J and Z are drawn with their real motion (hook the pinky, zigzag the index) — or sign a phrase gesture: YES · NO · WHY · WHO · WHAT. Keep your head and shoulders in frame for phrases.')
    : null;

  view.className = 'screen';
  view.append(
    el('div', { style: 'display:grid;gap:24px' },
      stage,
      captionBar,
      phraseHint,
      speechCard,
    ),
  );
  if (hud) document.body.append(hud);

  // ---- Assembler → UI ----
  assembler.addEventListener('change', (e) => {
    const { pendingWord, currentSentence } = e.detail;
    heroWord.textContent = pendingWord || '';
    if (!pendingWord) { heroWord.append(heroCandidate); heroCandidate.textContent = ''; }
    sentenceEl.textContent = currentSentence || ' ';
    const state = recognizer.gate.status.state;
    commitBtn.disabled = !currentSentence.trim();
    if (speakBtn) speakBtn.disabled = !currentSentence.trim();
  });
  sentenceEl.textContent = ' ';
  heroWord.append(heroCandidate);

  // ---- Recognizer → assembler + a11y announcements ----
  const onToken = (e) => {
    assembler.addToken(e.detail.label);
    liveRegion.textContent = e.detail.label;
  };
  const onWordBreak = () => assembler.wordBreak();
  const onSentenceBreak = () => { if (assembler.currentSentence.trim()) commitSentence(); };
  recognizer.addEventListener('token', onToken);
  recognizer.addEventListener('wordbreak', onWordBreak);
  recognizer.addEventListener('sentencebreak', onSentenceBreak);

  function commitSentence() {
    const raw = assembler.currentSentence.trim();
    if (!raw) return;
    const cleaned = cleanupSentence(raw, { enabled: app.settings.grammarCleanup });
    app.transcript.add('sign', cleaned);
    if (app.settings.autoSpeak) speak(cleaned);
    assembler.reset();
    liveRegion.textContent = 'Sent to transcript.';
  }

  // Speak without committing — for a quick spoken exchange mid-sentence.
  function speakSentence() {
    const raw = assembler.currentSentence.trim();
    if (!raw) return;
    speak(cleanupSentence(raw, { enabled: app.settings.grammarCleanup }));
  }

  // ---- Speech side ----
  let speech = null;
  let micOn = false;
  function setupSpeechUi() {
    if (!isSpeechSupported()) {
      micBtn.textContent = '🎤 Speech unavailable';
      micBtn.disabled = true;
      speechNote.textContent = 'This browser has no speech recognition — type replies above. Everything else works.';
      replyInput.focus();
      return;
    }
    micBtn.textContent = '🎤 Start speech';
    speechNote.textContent = isCloudSpeech()
      ? 'Heads up: speech may be processed in the cloud by your browser. Typing stays fully on-device.'
      : 'Speech uses your device’s built-in dictation.';
  }
  setupSpeechUi();

  function toggleMic() {
    if (!isSpeechSupported()) return;
    if (micOn) {
      speech?.stop();
      micOn = false;
      micBtn.textContent = '🎤 Start speech';
      micBtn.classList.remove('btn--on');
      interimEl.textContent = '';
      return;
    }
    if (!speech) {
      speech = new SpeechEngine();
      speech.addEventListener('interim', (e) => { interimEl.textContent = e.detail.text; });
      speech.addEventListener('final', (e) => {
        interimEl.textContent = '';
        app.transcript.add('voice', e.detail.text);
      });
      speech.addEventListener('error', (e) => {
        speechNote.textContent = e.detail.message;
        if (e.detail.code === 'not-allowed' || e.detail.code === 'service-not-allowed') {
          micOn = false;
          micBtn.textContent = '🎤 Start speech';
          micBtn.classList.remove('btn--on');
        }
      });
    }
    speech.start();
    micOn = true;
    micBtn.textContent = '🎤 Listening — stop';
    micBtn.classList.add('btn--on');
  }

  function sendTyped() {
    const text = replyInput.value.trim();
    if (!text) return;
    app.transcript.add('typed', text);
    replyInput.value = '';
  }

  // ---- Vision loop ----
  let landmarker = null;
  let cam = null;
  let rafId = 0;
  let disposed = false;
  let lastVideoTime = -1;
  let fpsEma = 0;
  let lastFrame = performance.now();

  const ctx = canvas.getContext('2d');

  function setState(state, label) {
    const dot = state === 'candidate' || state === 'tracking' || state === 'gesturing';
    stateChip.classList.toggle('chip--live', dot);
    stateChip.lastChild.textContent = label ?? STATE_LABEL[state] ?? state;
  }

  function showNotice(msg) {
    if (!msg) { notice.hidden = true; return; }
    notice.hidden = false;
    notice.textContent = msg;
  }

  async function boot() {
    setState('boot');
    try {
      cam = await startCamera(video);
    } catch (err) {
      renderCameraBlocked(cameraErrorInfo(err));
      return;
    }
    setState('loading');
    try {
      landmarker = await createHolistic();
    } catch {
      showNotice('Recognizer failed to load — check your connection and reload.');
      setState('error');
      return;
    }
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    recognizer.setOptions({ threshold: thresholdFor(app.settings), holdMs: app.settings.holdMs });
    recognizer.setPhrasesEnabled(app.settings.phraseGestures);
    setState('idle');
    loop();
  }

  function loop() {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    if (document.hidden) return; // pause inference when tab is hidden (battery + privacy)
    if (!landmarker || video.readyState < 2) return;

    // Only process on a genuinely new camera frame. rAF (~60fps) runs faster than the
    // camera (~30fps); processing on stale ticks would feed the gate a phantom "no hand"
    // every other frame, resetting the hold timer so letters never register.
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    const now = performance.now();
    const result = landmarker.detectForVideo(video, now);
    const { hand, worldHand, pose, handSide } = readHolistic(result);
    drawOverlay(hand, pose);

    const { status, top, phrase } = recognizer.processFrame({ hand, pose, worldHand, handedness: handSide }, now);
    paintStatus(status, top);

    const dt = now - lastFrame;
    lastFrame = now;
    if (dt > 0) fpsEma = fpsEma ? fpsEma * 0.9 + (1000 / dt) * 0.1 : 1000 / dt;
    if (hud) {
      const ph = phrase?.scores?.length
        ? phrase.scores.slice(0, 3).map(([k, s]) => `${k} ${(s * 100).toFixed(0)}`).join('  ')
        : '—';
      hud.textContent =
        `fps ${fpsEma.toFixed(0)}\n` +
        `state ${status.state}\n` +
        `top ${top ? `${top.label} ${(top.confidence * 100).toFixed(0)}% (${top.source})` : '—'}\n` +
        `phrase ${ph}\n` +
        `body ${pose ? 'yes' : 'no'}  personal ${recognizer.knn.size}`;
    }
  }

  function paintStatus(status, top) {
    setState(status.state === 'idle' && !top ? 'idle' : status.state);
    holdFill.style.width = `${Math.round((status.progress || 0) * 100)}%`;

    if (top) {
      const pct = Math.round(top.confidence * 100);
      confText.textContent = `${pct}%`;
      confWrap.classList.toggle('conf--low', top.confidence < thresholdFor(app.settings));
      heroCandidate.textContent = !assembler.pendingWord && status.state === 'candidate' ? top.label : '';
    } else {
      confText.textContent = status.state === 'gesturing' ? (status.label ?? '') : '—';
      heroCandidate.textContent = '';
    }
  }

  function drawOverlay(landmarks, pose) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const W = canvas.width, H = canvas.height;
    if (pose) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      for (const [a, b] of POSE_CONNECTIONS) {
        if (!pose[a] || !pose[b]) continue;
        ctx.beginPath();
        ctx.moveTo(pose[a].x * W, pose[a].y * H);
        ctx.lineTo(pose[b].x * W, pose[b].y * H);
        ctx.stroke();
      }
    }
    if (!landmarks) return;
    ctx.strokeStyle = 'rgba(41,142,245,0.95)';
    ctx.lineWidth = 3;
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(landmarks[a].x * W, landmarks[a].y * H);
      ctx.lineTo(landmarks[b].x * W, landmarks[b].y * H);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (const p of landmarks) {
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function renderCameraBlocked(info) {
    clear(stage);
    stage.classList.add('stage__blocked');
    stage.append(
      el('div', { class: 'card', style: 'max-width:480px;text-align:center;display:grid;gap:12px' },
        el('h2', { style: 'font-size:var(--text-heading-sm)' }, info.title),
        el('p', { style: 'font-size:var(--text-reading)' }, info.body),
        info.code === 'denied'
          ? el('button', { class: 'btn', onclick: () => location.reload() }, 'I’ve allowed it — retry')
          : null,
      ),
    );
    // Reply side still works; focus it so the user isn't stuck.
    replyInput.focus();
  }

  boot();

  // ---- cleanup ----
  return function dispose() {
    disposed = true;
    cancelAnimationFrame(rafId);
    recognizer.removeEventListener('token', onToken);
    recognizer.removeEventListener('wordbreak', onWordBreak);
    recognizer.removeEventListener('sentencebreak', onSentenceBreak);
    speech?.stop();
    stopSpeaking();
    cam?.stop();
    try { landmarker?.close(); } catch { /* already gone */ }
    hud?.remove();
  };
}
