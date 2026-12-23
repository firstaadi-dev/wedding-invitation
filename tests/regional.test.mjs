import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalThemes, colorThemes, themeIds, regionalTheme} from '../frontend/regional/themes.js';
import {patternSvg, ornamentSvg, themeImages, spiral} from '../frontend/regional/patterns.js';
import {applyRegionalTheme, canRender3d, themeVariables} from '../frontend/regional/loader.js';

test('every regional theme has a full palette, a motif, a scene and particles', () => {
  assert.deepEqual(regionalThemes.map(t => t.id), ['jawa', 'sunda', 'minang', 'batak', 'bali', 'bugis']);
  assert.equal(new Set(themeIds).size, themeIds.length);
  assert.equal(themeIds.length, regionalThemes.length + colorThemes.length);
  for (const theme of regionalThemes) {
    for (const key of ['deep', 'mid', 'accent', 'accent2', 'light', 'ink', 'button']) assert.match(theme.palette[key], /^#[0-9a-f]{6}$/i, `${theme.id} ${key}`);
    assert.ok(theme.name && theme.note && theme.scene && theme.petals);
  }
  assert.equal(regionalTheme('bali').scene, 'bentar');
  assert.equal(regionalTheme('joglo'), null);
});

test('motifs are self-contained SVG that tile and carry no scripts or links', () => {
  for (const theme of regionalThemes) {
    const tile = patternSvg(theme.pattern, theme.palette);
    assert.match(tile, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d+" height="\d+"/);
    assert.doesNotMatch(tile, /<script|href|NaN|undefined/);
    assert.match(ornamentSvg(theme.pattern, theme.palette), /width="240" height="30"/);
    const images = themeImages(theme);
    for (const uri of Object.values(images)) assert.ok(uri.startsWith('data:image/svg+xml,'));
  }
  assert.throws(() => patternSvg('unknown', regionalThemes[0].palette));
  const points = spiral(0, 0, 1, 10, 0, 1, 8);
  assert.equal(points.length, 9);
  assert.deepEqual(points[0], [10, 0]);
  assert.deepEqual(points.at(-1), [0, 0]);
});

function fakeDocument() {
  const properties = {}, root = {dataset: {}, style: {setProperty: (k, v) => {properties[k] = v;}}, scrollHeight: 2000};
  const added = [];
  return {
    properties, added,
    doc: {documentElement: root, body: {prepend: el => added.push(el)}, createElement: () => ({getContext: () => null, setAttribute() {}, remove() {}})},
  };
}

test('applying a regional theme sets its variables and skips 3D on low-memory phones', () => {
  const {doc, properties, added} = fakeDocument();
  const win = {navigator: {deviceMemory: 2}, document: doc, matchMedia: () => ({matches: false})};
  assert.equal(canRender3d(win), false);
  assert.equal(applyRegionalTheme('minang', {doc, win}).id, 'minang');
  assert.equal(doc.documentElement.dataset.family, 'regional');
  assert.equal(properties['--r-accent'], regionalTheme('minang').palette.accent);
  assert.match(properties['--r-pattern'], /^url\("data:image\/svg\+xml,/);
  assert.equal(added.length, 0);
  assert.equal(applyRegionalTheme('joglo', {doc, win}), null);
  assert.equal(doc.documentElement.dataset.family, undefined);
  assert.deepEqual(Object.keys(themeVariables(regionalTheme('bugis'))).sort(), ['--r-accent', '--r-accent2', '--r-band', '--r-button', '--r-deep', '--r-ink', '--r-light', '--r-mid', '--r-ornament', '--r-pattern']);
});

test('without WebGL the theme still applies, as patterns only', () => {
  const {doc, added} = fakeDocument();
  const win = {navigator: {}, document: doc};
  assert.equal(canRender3d(win), false);
  applyRegionalTheme('bali', {doc, win});
  assert.equal(added.length, 0);
});

test('every landmark builds into finite geometry of a sensible size', async () => {
  globalThis.document ??= {createElement: () => ({getContext: () => ({fillRect() {}, drawImage() {}, createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}})})})};
  globalThis.Image ??= class {set src(v) {setTimeout(() => this.onerror?.(), 0);}};
  const {buildLandmark} = await import('../frontend/regional/scene.js');
  const {Box3, Vector3} = await import('../frontend/node_modules/three/build/three.module.js');
  for (const theme of regionalThemes) {
    const {group} = buildLandmark(theme, {lowPower: true});
    group.updateMatrixWorld(true);
    let triangles = 0;
    group.traverse(o => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position.array;
      assert.ok(pos.every(Number.isFinite), `${theme.id} has a non-finite vertex`);
      triangles += (o.geometry.index ? o.geometry.index.count : pos.length / 3) / 3;
    });
    const size = new Box3().setFromObject(group).getSize(new Vector3());
    assert.ok(triangles > 200 && triangles < 20000, `${theme.id}: ${triangles} triangles`);
    assert.ok(size.y > 6 && size.y < 12, `${theme.id} height ${size.y}`);
  }
});

test('first-paint palettes in regional.css match the theme data', async () => {
  const {readFile} = await import('node:fs/promises');
  const css = await readFile(new URL('../frontend/regional.css', import.meta.url), 'utf8');
  for (const theme of regionalThemes) {
    const rule = new RegExp(`\\[data-theme="${theme.id}"\\] \\{([^}]+)\\}`).exec(css)?.[1];
    assert.ok(rule, theme.id);
    for (const [key, value] of Object.entries(theme.palette)) assert.ok(rule.includes(`--r-${key}:${value};`), `${theme.id} ${key}`);
  }
});
