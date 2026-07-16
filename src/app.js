import { loadSettings, saveSettings, onSettingsChange, thresholdFor } from './lib/settings.js';
import { applyA11y } from './a11y.js';
import { Transcript } from './lib/transcript.js';
import { Recognizer } from './vision/recognizer.js';
import { SignLibrary } from './teach/signLibrary.js';

/** Shared app state. Screens read/write through this. */
export class App {
  constructor() {
    this.settings = loadSettings();
    this.transcript = new Transcript();
    this.library = new SignLibrary();
    this.recognizer = new Recognizer({
      threshold: thresholdFor(this.settings),
      holdMs: this.settings.holdMs,
      phrasesEnabled: this.settings.phraseGestures,
    });
    this.hud = new URLSearchParams(location.search).get('hud') === '1';

    applyA11y(this.settings);
    onSettingsChange((s) => {
      applyA11y(s);
      this.recognizer.setOptions({ threshold: thresholdFor(s), holdMs: s.holdMs });
      this.recognizer.setPhrasesEnabled(s.phraseGestures);
    });
  }

  update(patch) {
    this.settings = saveSettings(patch);
  }

  async refreshPersonalSigns() {
    try {
      const signs = await this.library.list();
      this.recognizer.setPersonalSigns(signs);
      return signs;
    } catch {
      return [];
    }
  }
}
