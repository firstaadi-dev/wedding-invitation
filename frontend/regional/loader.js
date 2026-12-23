// Applies a regional theme: palette and code-generated patterns right away, then the three.js scene
// once its chunk has loaded. Low-memory phones and Data Saver keep the patterns without 3D.
import {regionalTheme} from './themes.js';
import {themeImages} from './patterns.js';

export function canRender3d(win = globalThis) {
  const nav = win.navigator || {};
  if ((nav.deviceMemory && nav.deviceMemory <= 2) || nav.connection?.saveData === true) return false;
  try {
    const canvas = win.document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function themeVariables(theme) {
  const p = theme.palette, images = themeImages(theme);
  return {
    '--r-deep': p.deep, '--r-mid': p.mid, '--r-accent': p.accent, '--r-accent2': p.accent2,
    '--r-light': p.light, '--r-ink': p.ink, '--r-button': p.button,
    '--r-pattern': `url("${images.pattern}")`, '--r-band': `url("${images.band}")`, '--r-ornament': `url("${images.ornament}")`,
  };
}

let mounted = null;
export function applyRegionalTheme(id, {doc = document, win = globalThis} = {}) {
  const theme = regionalTheme(id), root = doc.documentElement;
  if (!theme) {delete root.dataset.family;return null;}
  root.dataset.family = 'regional';
  for (const [name, value] of Object.entries(themeVariables(theme))) root.style.setProperty(name, value);
  if (mounted || !canRender3d(win)) return theme;
  const canvas = doc.createElement('canvas');
  canvas.className = 'regional-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  doc.body.prepend(canvas);
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const lowPower = (win.navigator?.hardwareConcurrency || 8) <= 4 || win.innerWidth < 700;
  mounted = import('./scene.js')
    .then(({mountScene}) => mountScene(canvas, theme, {reducedMotion, lowPower}))
    .then(scene => {
      root.dataset.scene = 'on';
      const update = () => {
        const max = Math.max(1, doc.documentElement.scrollHeight - win.innerHeight);
        scene.setProgress(win.scrollY / max);
      };
      win.addEventListener('scroll', update, {passive: true});
      update();
      return scene;
    })
    .catch(() => {canvas.remove();root.dataset.scene = 'off';});
  return theme;
}
