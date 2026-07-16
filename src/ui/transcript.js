import { el, clear } from '../lib/dom.js';

const WHO = { sign: 'Signed', voice: 'Spoken', typed: 'Typed' };

export function renderTranscript(app, view) {
  view.className = 'screen';

  const listEl = el('div', { class: 'transcript__list', 'aria-live': 'polite', 'aria-label': 'Conversation transcript' });
  const copyBtn = el('button', { class: 'btn btn--primary' }, 'Copy');
  const clearBtn = el('button', { class: 'btn btn--quiet' }, 'Clear');

  const card = el('section', { class: 'card transcript' },
    el('div', { style: 'display:flex;align-items:center;gap:12px;margin-bottom:12px' },
      el('h1', { style: 'font-size:var(--text-heading-sm);flex:1' }, 'Transcript'),
      copyBtn, clearBtn,
    ),
    listEl,
    el('p', { class: 'onboard__fineprint', style: 'margin-top:12px' },
      'This conversation lives only in this session — nothing is saved unless you copy it.'),
  );
  view.append(card);

  function draw() {
    clear(listEl);
    if (!app.transcript.lines.length) {
      listEl.append(el('p', { class: 'transcript__empty' }, 'Nothing yet. Signed words and spoken replies will appear here.'));
      copyBtn.disabled = true;
      clearBtn.disabled = true;
      return;
    }
    copyBtn.disabled = false;
    clearBtn.disabled = false;
    for (const line of app.transcript.lines) {
      listEl.append(el('div', { class: `line line--${line.who}` },
        el('span', { class: 'line__who' }, WHO[line.who] ?? line.who),
        el('span', { class: 'line__text' }, line.text),
      ));
    }
    listEl.scrollTop = listEl.scrollHeight;
  }

  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(app.transcript.toText());
      copyBtn.textContent = 'Copied';
      setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
    } catch {
      copyBtn.textContent = 'Copy failed';
    }
  };
  clearBtn.onclick = () => app.transcript.clear();

  const onChange = () => draw();
  app.transcript.addEventListener('change', onChange);
  draw();

  return () => app.transcript.removeEventListener('change', onChange);
}
