import { el, clear } from '../lib/dom.js';
import { isSpeechSupported, isCloudSpeech } from '../speech/engine.js';

/** 3-step onboarding that sets honest expectations + the privacy disclosure (DESIGN §7, §8.1). */
export function renderOnboarding(app, root, done) {
  let step = 0;

  const speechLine = !isSpeechSupported()
    ? 'Your browser doesn’t offer speech recognition, so you’ll type replies — everything else works.'
    : isCloudSpeech()
      ? 'Speech captions use your browser’s speech service, which may process audio in the cloud. You can always type instead.'
      : 'Speech captions use your device’s built-in dictation. You can always type instead.';

  const steps = [
    {
      kicker: 'hello',
      title: 'A bridge for conversation',
      body: 'Signbridge turns signs into on-screen text, and turns speech into captions back — a two-way way to talk when one person signs and the other doesn’t.',
      fine: 'Built as an accessible, on-device communication aid.',
      cta: 'Next',
    },
    {
      kicker: 'honest',
      title: 'An aid, not a translator',
      body: 'It recognizes a set vocabulary — the ASL fingerspelling alphabet plus signs you teach it — and builds them into text. It does not translate free-flowing signing, and it’s not for medical, legal, or emergency use.',
      fine: 'You can grow what it knows on the Teach screen — your signs stay on this device.',
      cta: 'Next',
    },
    {
      kicker: 'private',
      title: 'Camera stays on your device',
      body: `The camera is read on this device only and the video never leaves it. ${speechLine}`,
      fine: 'We’ll ask for camera (and microphone, if you use speech) access next.',
      cta: 'Start',
    },
  ];

  const container = el('div', { class: 'onboard' });
  root.append(container);

  function draw() {
    clear(container);
    const s = steps[step];
    container.append(
      el('div', { class: 'card onboard__card' },
        el('div', { class: 'onboard__steps', role: 'progressbar', 'aria-valuenow': String(step + 1), 'aria-valuemin': '1', 'aria-valuemax': '3', 'aria-label': `Step ${step + 1} of 3` },
          ...steps.map((_, i) => el('span', { class: `onboard__step ${i <= step ? 'onboard__step--on' : ''}` })),
        ),
        el('div', { class: 'onboard__kicker' }, s.kicker),
        el('h1', { class: 'onboard__title' }, s.title),
        el('p', { class: 'onboard__body' }, s.body),
        el('p', { class: 'onboard__fineprint' }, s.fine),
        el('div', { class: 'onboard__actions' },
          step > 0
            ? el('button', { class: 'btn btn--quiet', onclick: () => { step--; draw(); } }, 'Back')
            : null,
          el('button', {
            class: 'btn btn--primary',
            onclick: () => {
              if (step < steps.length - 1) { step++; draw(); }
              else { app.update({ onboarded: true }); done(); }
            },
          }, s.cta),
        ),
      ),
    );
  }

  draw();
  return () => clear(container);
}
