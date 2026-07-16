/** Wires accessibility settings to the document (DESIGN §13). */
export function applyA11y(settings) {
  const root = document.documentElement;
  root.style.setProperty('--text-scale', String(settings.textScale));
  root.classList.toggle('high-contrast', settings.highContrast);
  root.classList.toggle('reduce-motion', settings.reduceMotion);
}
