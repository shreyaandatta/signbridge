import { el } from '../lib/dom.js';
import { isSpeechSupported, isCloudSpeech } from '../speech/engine.js';

export function renderSettings(app, view) {
  view.className = 'screen';
  const s = app.settings;

  function toggleRow(title, desc, key) {
    const btn = el('button', {
      class: 'switch', role: 'switch',
      'aria-checked': String(s[key]),
      'aria-label': title,
      onclick: () => {
        const next = !(app.settings[key]);
        app.update({ [key]: next });
        btn.setAttribute('aria-checked', String(next));
      },
    });
    return el('div', { class: 'row' },
      el('div', { class: 'row__label' }, el('b', {}, title), el('small', {}, desc)),
      btn,
    );
  }

  function sliderRow(title, desc, key, { min, max, step, format }) {
    const out = el('span', { class: 'sign-item__meta' }, format(s[key]));
    const input = el('input', {
      type: 'range', min, max, step, value: String(s[key]),
      'aria-label': title,
      oninput: (e) => {
        const v = parseFloat(e.target.value);
        app.update({ [key]: v });
        out.textContent = format(v);
      },
    });
    return el('div', { class: 'row' },
      el('div', { class: 'row__label' }, el('b', {}, title), el('small', {}, desc)),
      out, input,
    );
  }

  const speechStatus = !isSpeechSupported()
    ? 'Not available in this browser — replies are typed.'
    : isCloudSpeech()
      ? 'Active: browser speech service (may process audio in the cloud). Typing stays on-device.'
      : 'Active: your device’s built-in dictation.';

  view.append(
    el('h1', { style: 'font-size:var(--text-heading);margin-bottom:20px' }, 'Settings'),
    el('div', { class: 'rows' },
      el('div', { class: 'row' },
        el('div', { class: 'row__label' }, el('b', {}, 'Sign language'), el('small', {}, 'ASL fingerspelling. More packs coming.')),
        el('select', { class: 'input', style: 'width:auto', disabled: '' }, el('option', {}, 'ASL · fingerspelling')),
      ),
      sliderRow('Recognition sensitivity', 'Higher = accepts less-certain signs faster.', 'sensitivity',
        { min: 0, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%` }),
      sliderRow('Hold time', 'How long to hold a sign before it’s accepted.', 'holdMs',
        { min: 250, max: 1200, step: 50, format: (v) => `${v} ms` }),
      toggleRow('Phrase gestures (full-body)', 'Recognize dynamic phrases (YES/NO/WHY/WHO/WHAT) and the motion letters J/Z using head-and-shoulders tracking. Heavier — turn off for max frame rate or if still letters are enough.', 'phraseGestures'),
      toggleRow('Grammar cleanup', 'Capitalize and punctuate assembled sentences (rules only, on-device).', 'grammarCleanup'),
      toggleRow('Show confidence', 'Display how sure the recognizer is for each sign.', 'showConfidence'),
      toggleRow('Auto-speak sent text', 'Read each sentence aloud when you send it to the transcript, using your device’s speech voices. The Speak button works regardless.', 'autoSpeak'),
    ),

    el('h2', { style: 'font-size:var(--text-heading-sm);margin:32px 0 12px' }, 'Accessibility'),
    el('div', { class: 'rows' },
      sliderRow('Text size', 'Scales all reading text.', 'textScale',
        { min: 1, max: 2, step: 0.1, format: (v) => `${Math.round(v * 100)}%` }),
      toggleRow('High contrast', 'Darker canvas and stronger text contrast.', 'highContrast'),
      toggleRow('Reduce motion', 'Stops pulsing and transitions.', 'reduceMotion'),
    ),

    el('h2', { style: 'font-size:var(--text-heading-sm);margin:32px 0 12px' }, 'Privacy'),
    el('section', { class: 'card card--haze', style: 'display:grid;gap:8px' },
      el('p', {}, el('b', {}, 'Camera: '), 'Read on this device only. Video never leaves it.'),
      el('p', {}, el('b', {}, 'Speech: '), speechStatus),
      el('p', {}, el('b', {}, 'Your taught signs: '), 'Stored on this device (IndexedDB). Export a backup from the Teach screen.'),
    ),
  );

  return () => {};
}
