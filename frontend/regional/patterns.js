// Textile and carving motifs drawn as SVG in code, used as CSS backgrounds and as 3D textures.
// Each motif is a simplified, decorative reading of a well-known regional pattern.

const round = n => Math.round(n * 100) / 100;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
export const svgUri = markup => `data:image/svg+xml,${encodeURIComponent(markup)}`;

// Points of an Archimedean spiral, used for gorga and patra curls.
export function spiral(cx, cy, turns, radius, start = 0, direction = 1, steps = 48) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = start + direction * t * turns * Math.PI * 2;
    const r = radius * (1 - t);
    points.push([round(cx + Math.cos(angle) * r), round(cy + Math.sin(angle) * r)]);
  }
  return points;
}
const path = points => 'M' + points.map(p => p.join(' ')).join(' L');

const motifs = {
  // Kawung: four palm-fruit ovals around a point, in a diagonal grid.
  kawung(c, o) {
    const group = (x, y) => [45, 135, 225, 315].map(a => {
      const rad = a * Math.PI / 180, d = 11;
      return `<ellipse cx="${round(x + Math.cos(rad) * d)}" cy="${round(y + Math.sin(rad) * d)}" rx="6" ry="11" transform="rotate(${a + 90} ${round(x + Math.cos(rad) * d)} ${round(y + Math.sin(rad) * d)})"/>`;
    }).join('') + `<circle cx="${x}" cy="${y}" r="2"/>`;
    return svg(60, 60, `<g fill="none" stroke="${c.accent}" stroke-opacity="${o}" stroke-width="1.4">${[[0, 0], [60, 0], [0, 60], [60, 60], [30, 30]].map(([x, y]) => group(x, y)).join('')}</g>`);
  },
  // Anyaman bilik: woven bamboo strips in a two-over-two twill.
  bilik(c, o) {
    let body = '';
    for (let r = 0; r < 4; r++) for (let col = 0; col < 4; col++) {
      const x = col * 10, y = r * 10;
      body += (col + r) % 4 < 2
        ? `<rect x="${x}" y="${y + 2}" width="10" height="6" rx="1"/>`
        : `<rect x="${x + 2}" y="${y}" width="6" height="10" rx="1"/>`;
    }
    return svg(40, 40, `<g fill="${c.accent}" fill-opacity="${o * 0.8}">${body}</g>`);
  },
  // Pucuk rebung: rows of bamboo-shoot triangles with an inner shoot and leaf lines.
  rebung(c, o) {
    return svg(48, 48, `<g fill="none" stroke="${c.accent}" stroke-opacity="${o}" stroke-width="1.3">
      <path d="M4 44 L24 4 L44 44 Z"/><path d="M12 44 L24 18 L36 44"/><path d="M24 18 V44"/>
      <path d="M18 32 Q24 28 30 32"/><path d="M0 46 H48"/></g>`);
  },
  // Gorga: paired counter-turning spirals, carved in red, white and black on Batak houses.
  gorga(c, o) {
    const a = path(spiral(18, 32, 1.6, 13, 0, 1)), b = path(spiral(46, 32, 1.6, 13, Math.PI, 1));
    return svg(64, 64, `<g fill="none" stroke-width="1.6" stroke-linecap="round">
      <path d="${a}" stroke="${c.accent}" stroke-opacity="${o}"/><path d="${b}" stroke="${c.accent2}" stroke-opacity="${o * 0.8}"/>
      <path d="M31 32 C31 20 33 20 33 32 S31 44 31 32" stroke="${c.accent2}" stroke-opacity="${o * 0.6}"/></g>`);
  },
  // Patra punggel: a curling fern tip with leaves, the base of Balinese carving.
  patra(c, o) {
    const curl = path(spiral(32, 30, 1.25, 16, Math.PI * 0.5, -1));
    return svg(64, 64, `<g fill="none" stroke="${c.accent}" stroke-opacity="${o}" stroke-width="1.4" stroke-linecap="round">
      <path d="${curl}"/><path d="M32 46 Q20 56 8 52"/><path d="M32 46 Q44 58 56 54"/>
      <ellipse cx="14" cy="50" rx="5" ry="2.4" transform="rotate(-20 14 50)"/><ellipse cx="50" cy="52" rx="5" ry="2.4" transform="rotate(20 50 52)"/></g>`);
  },
  // Lipa' sabbe: the small silk checks of a Bugis sarong.
  sabbe(c, o) {
    return svg(32, 32, `<g fill="none" stroke-width="2">
      <path d="M0 8 H32 M0 24 H32" stroke="${c.accent2}" stroke-opacity="${o}"/>
      <path d="M8 0 V32 M24 0 V32" stroke="${c.accent2}" stroke-opacity="${o}"/>
      <path d="M0 16 H32 M16 0 V32" stroke="${c.accent}" stroke-opacity="${o * 0.7}" stroke-width="1"/></g>`);
  },
};

export function patternSvg(name, colors, opacity = 0.18) {
  const motif = motifs[name];
  if (!motif) throw new Error(`Unknown pattern ${name}`);
  return motif(colors, opacity);
}

// A divider for headings: thin rules on both sides of the theme's motif.
export function ornamentSvg(name, colors) {
  const tile = patternSvg(name, colors, 1);
  const inner = tile.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const size = Number(/width="(\d+)"/.exec(tile)[1]);
  const scale = round(26 / size);
  return svg(240, 30, `<g stroke="${colors.accent}" stroke-width="1"><path d="M8 15 H96 M144 15 H232"/><circle cx="100" cy="15" r="1.6" fill="${colors.accent}"/><circle cx="140" cy="15" r="1.6" fill="${colors.accent}"/></g><g transform="translate(${round(120 - 13)} 2) scale(${scale})">${inner}</g>`);
}

export function themeImages(theme) {
  return {
    pattern: svgUri(patternSvg(theme.pattern, theme.palette)),
    band: svgUri(patternSvg(theme.pattern, theme.palette, 0.55)),
    ornament: svgUri(ornamentSvg(theme.pattern, theme.palette)),
  };
}
