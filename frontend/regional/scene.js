// three.js backdrop for the regional themes. Loaded only when a regional theme is active and the
// device can afford it. Every model, texture and particle is built in code.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3,
  CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Fog, Group,
  HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, EdgesGeometry, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, Shape, ShapeGeometry,
  SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';
import {patternSvg, svgUri} from './patterns.js';

const TAU = Math.PI * 2;

// --- small helpers -------------------------------------------------------------------------
function standard(color, extra = {}) {
  return new MeshStandardMaterial({color, roughness: 0.85, metalness: 0.05, flatShading: true, ...extra});
}
function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}
function edges(object, color, opacity = 0.9) {
  const line = new LineSegments(new EdgesGeometry(object.geometry, 20), new LineBasicMaterial({color, transparent: true, opacity}));
  line.position.copy(object.position); line.rotation.copy(object.rotation); line.scale.copy(object.scale);
  return line;
}
// An SVG motif drawn onto a canvas so it can be used as a repeating texture.
function svgTexture(markup, repeatX = 1, repeatY = 1, background) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  const context = canvas.getContext('2d');
  if (background) {context.fillStyle = background;context.fillRect(0, 0, 256, 256);}
  texture.ready = new Promise(resolve => {
    const image = new Image();
    image.onload = () => {context.drawImage(image, 0, 0, 256, 256);texture.needsUpdate = true;resolve();};
    image.onerror = () => resolve();
    image.src = svgUri(markup);
  });
  return texture;
}
function gradientTexture(top, bottom, glow) {
  const canvas = document.createElement('canvas');
  canvas.width = 16; canvas.height = 256;
  const context = canvas.getContext('2d');
  const fill = context.createLinearGradient(0, 0, 0, 256);
  fill.addColorStop(0, top); fill.addColorStop(0.62, bottom); fill.addColorStop(1, glow);
  context.fillStyle = fill; context.fillRect(0, 0, 16, 256);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// A roof swept along x. `section(x)` gives the cross-section from the ridge (z = 0) out to the eave
// as [z, y] pairs; it is mirrored to the back. Saddle, horned and winged roofs all come from this.
export function sweptRoof({length, section, segments = 48, material, gableMaterial}) {
  const rows = [];
  for (let i = 0; i <= segments; i++) {
    const x = -length / 2 + (length * i) / segments;
    const half = section(x);
    rows.push([...half.slice(1).reverse().map(([z, y]) => [x, y, -z]), ...half.map(([z, y]) => [x, y, z])]);
  }
  const positions = [], uvs = [];
  const cols = rows[0].length;
  for (let i = 0; i < segments; i++) for (let j = 0; j < cols - 1; j++) {
    const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1];
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    const u0 = i / segments, u1 = (i + 1) / segments, v0 = j / (cols - 1), v1 = (j + 1) / (cols - 1);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeVertexNormals();
  const group = new Group();
  group.add(new Mesh(geometry, material));
  if (gableMaterial) for (const row of [rows[0], rows[segments]]) {
    // Fan from the ridge point down to every eave point, mapped onto the gable texture.
    const ridge = row[(cols - 1) / 2];
    const ys = row.map(p => p[1]), zs = row.map(p => p[2]);
    const minY = Math.min(...ys), maxY = Math.max(...ys), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const pos = [], uv = [];
    const map = p => [(p[2] - minZ) / (maxZ - minZ || 1), (p[1] - minY) / (maxY - minY || 1)];
    for (let j = 0; j < cols - 1; j++) {
      const a = row[j], b = row[j + 1];
      if (a === ridge || b === ridge) continue;
      pos.push(...ridge, ...a, ...b); uv.push(...map(ridge), ...map(a), ...map(b));
    }
    // Close the bottom of the gable between the two eaves.
    pos.push(...ridge, ...row[cols - 1], ...row[0]); uv.push(...map(ridge), ...map(row[cols - 1]), ...map(row[0]));
    const gable = new BufferGeometry();
    gable.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    gable.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    gable.computeVertexNormals();
    group.add(new Mesh(gable, gableMaterial));
  }
  // Trim along the ridge and both eaves.
  const trim = [];
  for (let i = 0; i < segments; i++) for (const j of [0, (cols - 1) / 2, cols - 1]) trim.push(...rows[i][j], ...rows[i + 1][j]);
  const trimGeometry = new BufferGeometry();
  trimGeometry.setAttribute('position', new BufferAttribute(new Float32Array(trim), 3));
  group.userData.trim = trimGeometry;
  group.userData.tips = [rows[0][(cols - 1) / 2], rows[segments][(cols - 1) / 2]];
  return group;
}
function addTrim(roof, color) {
  roof.add(new LineSegments(roof.userData.trim, new LineBasicMaterial({color})));
}
function posts(xs, zs, height, radius, material, y = 0) {
  const group = new Group();
  const geometry = new CylinderGeometry(radius, radius * 1.1, height, 6);
  for (const x of xs) for (const z of zs) group.add(mesh(geometry, material, x, y + height / 2, z));
  return group;
}
const range = (from, to, count) => Array.from({length: count}, (_, i) => from + ((to - from) * i) / (count - 1));

// --- landmarks -------------------------------------------------------------------------------
const builders = {
  // Jawa: a joglo pendopo with stacked hipped roofs, flanked by two gunungan.
  joglo(p, t) {
    const group = new Group();
    const stone = standard('#d8cbb3'), wood = standard('#5a3a22'), roof = standard(p.mid), gold = p.accent;
    group.add(mesh(new BoxGeometry(11, 0.35, 8.4), stone, 0, 0.18, 0), mesh(new BoxGeometry(10, 0.45, 7.4), stone, 0, 0.55, 0));
    group.add(posts(range(-4.2, 4.2, 4), [-3, 3], 2.9, 0.12, wood, 0.78), posts([-4.2, 4.2], [-1, 1], 2.9, 0.12, wood, 0.78));
    group.add(posts([-1.2, 1.2], [-1, 1], 4.3, 0.16, wood, 0.78));
    const tiers = [[3.0, 6.6, 1.2, 4.3], [1.9, 3.1, 1.1, 5.4], [0.25, 2.0, 2.3, 7.05]];
    for (const [top, bottom, height, y] of tiers) {
      const tier = mesh(new CylinderGeometry(top, bottom, height, 4, 1), roof, 0, y, 0);
      tier.rotation.y = Math.PI / 4; tier.scale.set(1.25, 1, 0.95);
      group.add(tier, edges(tier, gold));
    }
    const ridge = mesh(new BoxGeometry(1.0, 0.18, 0.18), standard(gold, {metalness: 0.6, roughness: 0.4}), 0, 8.25, 0);
    group.add(ridge);
    // Gunungan: the mountain-shaped leaf shown at the start and end of a wayang play.
    const outline = new Shape();
    outline.moveTo(-1.5, 0); outline.lineTo(1.5, 0);
    outline.bezierCurveTo(1.6, 1.4, 1.2, 2.6, 0, 4.4); outline.bezierCurveTo(-1.2, 2.6, -1.6, 1.4, -1.5, 0);
    const leaf = new ExtrudeGeometry(outline, {depth: 0.08, bevelEnabled: false});
    const face = svgTexture(patternSvg('kawung', p, 0.9), 2, 3, p.accent2);
    for (const side of [-1, 1]) {
      const g = new Group();
      const body = mesh(leaf, standard('#ffffff', {map: face, side: DoubleSide}));
      g.add(body, edges(body, gold));
      g.position.set(side * 7.4, 0.2, 1.8); g.rotation.y = -side * 0.5; g.userData.sway = side;
      group.add(g); t.swaying.push(g);
    }
    t.textures.push(face);
    return group;
  },
  // Sunda: a house on posts with a julang ngapak roof, its lower slopes spread like wings.
  julang(p, t) {
    const group = new Group();
    const wood = standard('#6b4a2c'), thatch = standard('#3b2f22', {side: DoubleSide});
    const bilik = svgTexture(patternSvg('bilik', {accent: '#5a4325'}, 0.9), 3, 2, '#d9b878');
    group.add(posts(range(-3, 3, 4), [-2, 0, 2], 1.0, 0.13, wood));
    group.add(mesh(new BoxGeometry(7.2, 0.22, 5), wood, 0, 1.1, 0));
    const walls = mesh(new BoxGeometry(6.4, 2.3, 4.2), standard('#ffffff', {map: bilik}), 0, 2.35, 0);
    group.add(walls, mesh(new BoxGeometry(1.0, 1.7, 0.08), standard('#2c1e12'), 0, 2.05, 2.12));
    const roof = sweptRoof({
      length: 7.6, segments: 8, material: thatch, gableMaterial: standard('#cfa86b', {side: DoubleSide}),
      section: () => [[0, 6.3], [2.1, 4.3], [4.3, 3.6]],
    });
    roof.rotation.y = Math.PI / 2; addTrim(roof, p.accent); group.add(roof);
    // Capit gunting: the crossed rafter ends above each gable.
    for (const z of [-3.8, 3.8]) for (const s of [-1, 1]) {
      const stick = mesh(new BoxGeometry(0.08, 1.3, 0.08), wood, s * 0.25, 6.4, z);
      stick.rotation.z = s * 0.5; group.add(stick);
    }
    // Bamboo clumps either side.
    const bamboo = standard(p.accent2);
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      const h = 6 + (i % 3) * 1.4;
      const stalk = mesh(new CylinderGeometry(0.07, 0.09, h, 5), bamboo, side * (6.6 + (i % 3) * 0.5), h / 2, -1.5 + i * 0.45);
      stalk.rotation.z = side * (0.05 + (i % 4) * 0.035); group.add(stalk);
    }
    t.textures.push(bilik);
    return group;
  },
  // Minangkabau: a rumah gadang whose roof rises to sharp gonjong horns, with a horned porch roof.
  gadang(p, t) {
    const group = new Group();
    const wood = standard('#3b2214'), roofMat = standard('#1d1a17', {side: DoubleSide});
    const carving = svgTexture(patternSvg('rebung', p, 1), 6, 2, p.accent2);
    group.add(posts(range(-4.4, 4.4, 6), [-1.6, 0, 1.6], 1.2, 0.13, wood));
    group.add(mesh(new BoxGeometry(9.6, 2.5, 3.8), standard('#ffffff', {map: carving}), 0, 2.45, 0));
    const horned = (length, base, rise, width) => ({
      length, material: roofMat,
      section: x => {
        const k = Math.abs((2 * x) / length);
        const ridge = base + rise * Math.pow(k, 3.4);
        return [[0, ridge], [width * (1 - Math.pow(k, 7)) + 0.04, ridge - 1.9 * (1 - Math.pow(k, 5))]];
      },
    });
    // Three staggered roof sections give the row of four gonjong seen along the house.
    const center = sweptRoof(horned(6.4, 5.7, 2.9, 2.7));
    const ends = [-1, 1].map(side => {
      const roof = sweptRoof(horned(4.6, 5.2, 2.4, 2.5));
      roof.position.x = side * 4.3; return roof;
    });
    const roofs = [center, ...ends];
    for (const roof of roofs) {addTrim(roof, p.accent);group.add(roof);}
    // Gilded finials on the visible horns.
    const finial = new ConeGeometry(0.09, 0.7, 6), goldMat = standard(p.accent, {metalness: 0.7, roughness: 0.35});
    const visible = [center.userData.tips[0], center.userData.tips[1], ends[0].userData.tips[0], ends[1].userData.tips[1]];
    for (const [roof, tip] of [[center, visible[0]], [center, visible[1]], [ends[0], visible[2]], [ends[1], visible[3]]]) {
      const v = new Vector3(...tip).applyEuler(roof.rotation).add(roof.position);
      group.add(mesh(finial, goldMat, v.x, v.y + 0.3, v.z));
    }
    t.textures.push(carving);
    return group;
  },
  // Batak Toba: a rumah bolon on tall posts, the roof rising high at both ends over gorga-painted gables.
  bolon(p, t) {
    const group = new Group();
    const wood = standard('#2a1a12');
    const gorga = svgTexture(patternSvg('gorga', {accent: '#c4302b', accent2: '#f2ece3'}, 1), 2, 1, '#151010');
    group.add(posts(range(-2.6, 2.6, 4), [-1.4, 1.4], 1.8, 0.2, wood));
    group.add(mesh(new BoxGeometry(6.4, 0.3, 3.6), wood, 0, 1.9, 0));
    group.add(mesh(new BoxGeometry(6.0, 1.3, 3.3), standard('#ffffff', {map: gorga}), 0, 2.7, 0));
    const gableArt = svgTexture(patternSvg('gorga', {accent: '#c4302b', accent2: '#f2ece3'}, 1), 3, 2, '#1a1212');
    const roof = sweptRoof({
      length: 9.6, material: standard('#2b2620', {side: DoubleSide}),
      gableMaterial: standard('#ffffff', {map: gableArt, side: DoubleSide}),
      section: x => {
        const k = Math.abs((2 * x) / 9.6);
        const ridge = 5.4 + 2.5 * Math.pow(k, 2.3);
        return [[0, ridge], [2.3 * (1 - 0.12 * k), ridge - 2.6 + 0.6 * k]];
      },
    });
    addTrim(roof, '#e9e1d4'); group.add(roof);
    // Lake Toba behind, with Samosir's hills.
    const lake = mesh(new CircleGeometry(36, 48), standard('#0f2230', {metalness: 0.4, roughness: 0.25, flatShading: false}), 0, 0.03, -42);
    lake.rotation.x = -Math.PI / 2; group.add(lake);
    t.textures.push(gorga, gableArt);
    return group;
  },
  // Bali: a candi bentar, the split temple gate, with two penjor bamboo poles.
  bentar(p, t) {
    const group = new Group();
    const brick = standard('#9c4a2f'), paras = standard('#d9cdb2');
    const gap = 1.5;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const w = 3.4 - i * 0.33, h = 0.78 - i * 0.04, d = 2.8 - i * 0.26;
        const y = 0.3 + range(0, 1, 8).slice(0, i).reduce((sum, _, j) => sum + (0.78 - j * 0.04), 0) + h / 2;
        const tier = mesh(new BoxGeometry(w, h, d), i % 2 ? paras : brick, side * (gap / 2 + w / 2), y, 0);
        group.add(tier, edges(tier, p.accent, 0.5));
      }
      group.add(mesh(new ConeGeometry(0.28, 0.8, 4), paras, side * (gap / 2 + 0.4), 6.3, 0));
      group.add(mesh(new BoxGeometry(6, 1.6, 0.6), brick, side * (gap / 2 + 3.4 + 3), 0.8, 0));
      // Penjor: a bamboo pole curving over at the top, hung with a palm-leaf ornament.
      const curve = new CatmullRomCurve3([
        new Vector3(0, 0, 0), new Vector3(0, 4, 0), new Vector3(side * 0.1, 7, 0.5), new Vector3(side * 0.3, 8.5, 1.7), new Vector3(side * 0.4, 8.1, 2.7),
      ]);
      const penjor = new Group();
      penjor.add(new Mesh(new TubeGeometry(curve, 40, 0.07, 6), standard('#c9a456')));
      const janur = standard(p.accent, {side: DoubleSide});
      for (let i = 3; i < 18; i++) {
        const point = curve.getPoint(i / 20);
        const leaf = mesh(new PlaneGeometry(0.1, 0.9), janur, point.x, point.y - 0.4, point.z);
        leaf.rotation.z = (i % 2 ? 1 : -1) * 0.4; penjor.add(leaf);
      }
      const end = curve.getPoint(1);
      penjor.add(mesh(new ConeGeometry(0.25, 0.9, 8), janur, end.x, end.y - 0.6, end.z));
      penjor.position.set(side * 4.6, 0, 2.2); penjor.userData.sway = side * 0.5;
      group.add(penjor); t.swaying.push(penjor);
    }
    group.add(mesh(new BoxGeometry(3.6, 0.3, 2.4), paras, 0, 0.15, 2.2), mesh(new BoxGeometry(2.8, 0.3, 1.6), paras, 0, 0.45, 2.0));
    return group;
  },
  // Bugis: a pinisi schooner with its seven sails, riding a low-poly sea under the moon.
  pinisi(p, t) {
    const group = new Group(), ship = new Group();
    const profile = new Shape();
    profile.moveTo(-4.6, 1.5); profile.quadraticCurveTo(-4.2, 0.2, -3, 0); profile.lineTo(3, 0);
    profile.quadraticCurveTo(4.4, 0.3, 5.4, 2.0); profile.lineTo(-4.6, 1.5);
    const hullGeometry = new ExtrudeGeometry(profile, {depth: 2.2, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.2, bevelSegments: 2});
    hullGeometry.translate(0, 0, -1.1);
    const hull = mesh(hullGeometry, standard('#6b3e1f'), 0, -0.4, 0);
    ship.add(hull, mesh(new BoxGeometry(9.6, 0.12, 2.5), standard(p.accent2), 0.2, 0.75, 0));
    const mast = standard('#3a2414'), sail = standard('#efe6d2', {side: DoubleSide, flatShading: false});
    for (const [x, h] of [[1.4, 8.6], [-1.8, 7.6]]) ship.add(mesh(new CylinderGeometry(0.07, 0.1, h, 6), mast, x, h / 2 + 0.8, 0));
    const bowsprit = mesh(new CylinderGeometry(0.05, 0.07, 3.2, 6), mast, 6.2, 2.6, 0);
    bowsprit.rotation.z = -1.15; ship.add(bowsprit);
    const sailShape = pts => {const s = new Shape();s.moveTo(...pts[0]);for (const q of pts.slice(1)) s.lineTo(...q);return new ShapeGeometry(s);};
    const sails = [
      [[1.5, 1.4], [1.5, 6.0], [-0.6, 5.2], [-1.1, 1.6]], [[-1.7, 1.4], [-1.7, 5.4], [-3.8, 4.6], [-4.2, 1.6]],
      [[1.5, 6.3], [1.5, 8.4], [0.2, 6.3]], [[-1.7, 5.7], [-1.7, 7.4], [-2.9, 5.7]],
      [[1.6, 7.6], [7.4, 3.4], [3.6, 2.0]], [[1.6, 6.4], [6.4, 3.0], [3.0, 1.6]], [[1.6, 5.2], [5.2, 2.6], [2.4, 1.4]],
    ];
    for (const pts of sails) ship.add(mesh(sailShape(pts), sail, 0, 0, 0.02));
    ship.rotation.y = -0.5; group.add(ship); t.boat = ship;
    // Sea: a grid whose heights move every frame.
    const sea = new PlaneGeometry(120, 120, t.lowPower ? 36 : 64, t.lowPower ? 36 : 64);
    sea.rotateX(-Math.PI / 2);
    const water = mesh(sea, standard('#123a5c', {metalness: 0.2, roughness: 0.55}), 0, 0, -20);
    group.add(water); t.sea = sea; t.seaBase = Float32Array.from(sea.attributes.position.array);
    return group;
  },
};

// Builds a theme's landmark without a renderer, so tests and previews can inspect it.
export function buildLandmark(theme, {lowPower = false} = {}) {
  const t = {swaying: [], textures: [], lowPower};
  return {group: builders[theme.scene](theme.palette, t), state: t};
}

// --- particles ---------------------------------------------------------------------------------
function flower(petals, length, width) {
  const s = new Shape();
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU, b = a + Math.PI / petals;
    s.moveTo(0, 0);
    s.quadraticCurveTo(Math.cos(a - 0.5) * width, Math.sin(a - 0.5) * width, Math.cos(a) * length, Math.sin(a) * length);
    s.quadraticCurveTo(Math.cos(b - 0.1) * width, Math.sin(b - 0.1) * width, 0, 0);
  }
  return new ShapeGeometry(s, 3);
}
const particleKinds = {
  melati: {geometry: () => flower(5, 0.22, 0.12), colors: ['#fffaf0', '#f6efe0'], motion: 'fall'},
  daun: {geometry: () => {const s = new Shape();s.moveTo(0, -0.25);s.quadraticCurveTo(0.16, 0, 0, 0.25);s.quadraticCurveTo(-0.16, 0, 0, -0.25);return new ShapeGeometry(s, 4);}, colors: ['#9bb86a', '#d9b26b', '#6f9452'], motion: 'fall'},
  emas: {geometry: () => new CircleGeometry(0.05, 4), colors: ['#f3cf6a', '#ffe7a3'], motion: 'rise', glow: true},
  bara: {geometry: () => new CircleGeometry(0.05, 6), colors: ['#ff7a3d', '#ffb266', '#ffe2b8'], motion: 'rise', glow: true},
  kamboja: {geometry: () => flower(5, 0.26, 0.17), colors: ['#fff8ee', '#fbe7a6'], motion: 'fall'},
  bintang: {geometry: () => flower(4, 0.12, 0.02), colors: ['#ffffff', '#ffe9b0'], motion: 'twinkle', glow: true},
};
function particles(kind, count) {
  const spec = particleKinds[kind];
  const material = new MeshBasicMaterial({side: DoubleSide, transparent: true, opacity: 0.9, depthWrite: false, fog: false, ...(spec.glow ? {blending: AdditiveBlending} : {})});
  const field = new InstancedMesh(spec.geometry(), material, count);
  const color = new Color();
  const state = Array.from({length: count}, (_, i) => {
    field.setColorAt(i, color.set(spec.colors[i % spec.colors.length]));
    return {
      x: (Math.random() - 0.5) * 30, y: spec.motion === 'twinkle' ? 7 + Math.random() * 14 : Math.random() * 14,
      z: spec.motion === 'twinkle' ? -20 - Math.random() * 25 : (Math.random() - 0.5) * 16 + 2,
      speed: 0.25 + Math.random() * 0.5, phase: Math.random() * TAU, spin: (Math.random() - 0.5) * 2, scale: 0.7 + Math.random() * 0.8,
    };
  });
  const dummy = new Object3D();
  field.userData.update = (time, delta) => {
    state.forEach((s, i) => {
      if (spec.motion === 'fall') {s.y -= s.speed * delta;s.x += Math.sin(time * 0.6 + s.phase) * 0.25 * delta;if (s.y < -0.5) {s.y = 14;s.x = (Math.random() - 0.5) * 30;}}
      if (spec.motion === 'rise') {s.y += s.speed * 0.6 * delta;s.x += Math.sin(time + s.phase) * 0.15 * delta;if (s.y > 12) s.y = 0;}
      const twinkle = spec.motion === 'twinkle' ? 0.6 + 0.4 * Math.sin(time * 2 + s.phase) : 1;
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(time * s.spin * 0.5 + s.phase, time * s.spin + s.phase, s.phase);
      dummy.scale.setScalar(s.scale * twinkle * (spec.motion === 'twinkle' ? 2 : 1));
      dummy.updateMatrix(); field.setMatrixAt(i, dummy.matrix);
    });
    field.instanceMatrix.needsUpdate = true;
  };
  return field;
}

// --- scenery -------------------------------------------------------------------------------------
// Plants that frame the view in the foreground and fill the middle distance, like the forest
// layers of the default Joglo Hutan theme.
const leafy = (color) => standard(color, {flatShading: false, roughness: 0.95});
const plants = {
  tree(color) {
    const g = new Group();
    g.add(mesh(new CylinderGeometry(0.18, 0.3, 3.2, 7), standard('#2b1d14', {flatShading: false}), 0, 1.6, 0));
    const blob = new SphereGeometry(1, 10, 8), mat = leafy(color);
    for (const [x, y, z, r] of [[0, 3.8, 0, 1.6], [1.1, 3.4, 0.3, 1.1], [-1.0, 3.3, -0.2, 1.2], [0.3, 4.7, -0.3, 1.1], [-0.4, 4.3, 0.8, 0.9]]) {
      const b = mesh(blob, mat, x, y, z); b.scale.setScalar(r); g.add(b);
    }
    return g;
  },
  palm(color) {
    const g = new Group();
    const lean = 0.8;
    const trunk = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(lean * 0.3, 2.5, 0), new Vector3(lean, 5.2, 0.2), new Vector3(lean * 1.4, 6.6, 0.3)]);
    g.add(new Mesh(new TubeGeometry(trunk, 16, 0.14, 6), standard('#5a4632', {flatShading: false})));
    const top = trunk.getPoint(1), mat = leafy(color);
    mat.side = DoubleSide;
    for (let i = 0; i < 9; i++) {
      // A frond: a long strip bent down along its length.
      const frond = new PlaneGeometry(0.55, 3.2, 1, 8);
      const pos = frond.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const along = (pos.getY(v) + 1.6) / 3.2;
        pos.setXYZ(v, pos.getX(v) * (1 - along * 0.7), along * 3.2, -along * along * 1.6);
      }
      frond.computeVertexNormals();
      const leaf = new Mesh(frond, mat);
      leaf.position.copy(top); leaf.rotation.set(-0.9, (i / 9) * TAU, 0, 'YXZ');
      g.add(leaf);
    }
    return g;
  },
  pine(color) {
    const g = new Group();
    g.add(mesh(new CylinderGeometry(0.12, 0.2, 2, 6), standard('#2b1d14'), 0, 1, 0));
    const mat = leafy(color);
    for (const [y, r, h] of [[2.2, 1.6, 2.4], [3.4, 1.25, 2.0], [4.5, 0.85, 1.6]]) g.add(mesh(new ConeGeometry(r, h, 9), mat, 0, y, 0));
    return g;
  },
  bamboo(color) {
    const g = new Group(), mat = standard(color, {flatShading: false});
    const leafMat = leafy(new Color(color).multiplyScalar(0.8)); leafMat.side = DoubleSide;
    for (let i = 0; i < 6; i++) {
      const h = 6 + (i % 3) * 1.5, x = (i % 3) * 0.35 - 0.35, z = Math.floor(i / 3) * 0.4;
      const stalk = mesh(new CylinderGeometry(0.06, 0.08, h, 6), mat, x, h / 2, z);
      stalk.rotation.z = (i % 2 ? 1 : -1) * 0.06; g.add(stalk);
      for (let k = 0; k < 4; k++) {
        const leaf = mesh(new PlaneGeometry(0.18, 1.1), leafMat, x + (k % 2 ? 0.4 : -0.4), h * (0.55 + k * 0.1), z);
        leaf.rotation.set(0.3, k, (k % 2 ? -1 : 1) * 1.0); g.add(leaf);
      }
    }
    return g;
  },
  frangipani(color) {
    const g = plants.tree(color);
    const flowerMat = new MeshBasicMaterial({color: '#fff6e2'});
    const dot = new SphereGeometry(0.09, 6, 4);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 0.9 + (i % 5) * 0.2;
      g.add(mesh(dot, flowerMat, Math.cos(a) * r, 3.6 + (i % 7) * 0.22, Math.sin(a) * r));
    }
    return g;
  },
};
const sceneries = {
  joglo: {plants: ['tree', 'palm', 'tree'], ground: '#33402a'},
  julang: {plants: ['bamboo', 'tree', 'bamboo'], ground: '#2e4a30'},
  gadang: {plants: ['palm', 'tree', 'palm'], ground: '#3b4a22'},
  bolon: {plants: ['pine', 'pine', 'tree'], ground: '#28331f'},
  bentar: {plants: ['frangipani', 'palm', 'frangipani'], ground: '#3f3a24'},
  pinisi: {plants: ['palm', 'palm', 'palm'], ground: null},
};
// A soft round puff drawn on a canvas, for drifting mist.
function mistTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const fill = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, 'rgba(255,255,255,0.55)'); fill.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = fill; context.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
export function buildScenery(theme, {lowPower = false} = {}) {
  const p = theme.palette, spec = sceneries[theme.scene];
  const group = new Group();
  const near = new Color(p.deep).lerp(new Color('#1c3a24'), 0.35);
  const far = new Color(p.mid).lerp(new Color('#3f6a45'), 0.25);
  // Foreground framing on both sides, then a ring of plants in the middle distance.
  const spots = [[-10.5, 7.5, 1.5], [11, 6.5, 1.4], [-8, 1, 1.1], [8.5, -1, 1.1], [-13, -6, 1.2], [13, -8, 1.3], [-5, -11, 1], [6, -13, 1]];
  // At sea only the two foreground palms remain, each on a small sandbank.
  const used = theme.scene === 'pinisi' ? spots.slice(0, 2) : spots.slice(0, lowPower ? 5 : spots.length);
  used.forEach(([x, z, scale], i) => {
    const kind = spec.plants[i % spec.plants.length];
    const plant = plants[kind](i < 2 ? near : far);
    plant.position.set(x, 0, z); plant.scale.setScalar(scale); plant.rotation.y = i * 1.7;
    group.add(plant);
    if (theme.scene === 'pinisi') {
      const sand = mesh(new SphereGeometry(1, 14, 8), standard('#c9b48a', {flatShading: false}), x, -0.3, z);
      sand.scale.set(3.2, 0.9, 2.4); group.add(sand);
    }
  });
  if (spec.ground) {
    const ground = mesh(new CircleGeometry(60, 48), standard(new Color(spec.ground).lerp(new Color(p.deep), 0.35), {flatShading: false}));
    ground.rotation.x = -Math.PI / 2; group.add(ground);
    // Layered hills fading into the fog behind.
    for (const [x, z, r, h, tone] of [[-28, -40, 16, 12, 0.3], [20, -46, 20, 16, 0.45], [44, -36, 12, 9, 0.2], [-50, -28, 10, 7, 0.15], [0, -58, 26, 20, 0.6]]) {
      const hill = mesh(new SphereGeometry(1, 16, 10), standard(far.clone().lerp(new Color(p.deep), tone), {flatShading: false}), x, -0.5, z);
      hill.scale.set(r, h, r * 0.7); group.add(hill);
    }
  }
  const mist = new MeshBasicMaterial({map: mistTexture(), color: new Color(p.light), transparent: true, opacity: 0.22, depthWrite: false, fog: false});
  const puffs = [];
  for (let i = 0; i < (lowPower ? 6 : 12); i++) {
    const puff = mesh(new PlaneGeometry(18, 6), mist, (i - 6) * 5, 0.8 + (i % 3) * 0.6, -6 - (i % 4) * 7);
    puff.userData.speed = 0.15 + (i % 5) * 0.05; puffs.push(puff); group.add(puff);
  }
  group.userData.puffs = puffs;
  return group;
}

// --- scene ---------------------------------------------------------------------------------------
export async function mountScene(canvas, theme, {reducedMotion = false, lowPower = false} = {}) {
  const p = theme.palette;
  const renderer = new WebGLRenderer({canvas, antialias: !lowPower && devicePixelRatio < 2, powerPreference: 'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1 : 1.5));
  const scene = new Scene();
  const haze = new Color(p.mid).lerp(new Color(p.light), 0.12);
  scene.background = gradientTexture(p.deep, `#${haze.getHexString()}`, p.accent);
  scene.fog = new Fog(haze, 14, 62);
  const camera = new PerspectiveCamera(42, 1, 0.1, 200);
  scene.add(new HemisphereLight(new Color(p.light), new Color(p.deep), 0.9));
  // A low golden sun behind and to the side, as in the default theme's evening light.
  const sun = new DirectionalLight(new Color(p.accent), 2.0);
  sun.position.set(-12, 9, -10); scene.add(sun);
  const fill = new DirectionalLight(new Color(p.light), 0.7);
  fill.position.set(8, 10, 14); scene.add(fill);

  const {group: landmark, state: t} = buildLandmark(theme, {lowPower});
  scene.add(landmark);
  const scenery = buildScenery(theme, {lowPower});
  scene.add(scenery);
  const glow = mesh(new SphereGeometry(4, 24, 16), new MeshBasicMaterial({color: p.light, fog: false, transparent: true, opacity: 0.85}), -16, 14, -70);
  scene.add(glow);
  const field = particles(theme.petals, lowPower ? 45 : 90);
  scene.add(field);
  const burst = particles(theme.petals === 'bintang' ? 'emas' : theme.petals, 24);
  burst.userData.bursts = [];
  scene.add(burst);
  await Promise.all(t.textures.map(texture => texture.ready));

  // cover: 0..1 while the cover is pinned (the camera walks towards the landmark),
  // page: 0..1 over the rest of the page (a slow turn around it).
  let cover = 0, page = 0, lookX = 0, lookY = 0, frame = 0, last = 0, start = performance.now(), disposed = false;
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait phones need the camera further back to fit the landmark.
    camera.userData.distance = w / h < 0.8 ? 20 : 14.5;
    camera.updateProjectionMatrix();
  }
  function place(time) {
    const ease = cover * cover * (3 - 2 * cover);
    const angle = -0.25 + page * 0.8 + lookX * 0.18;
    const radius = camera.userData.distance + 8 * (1 - ease) + page * 5;
    camera.position.set(Math.sin(angle) * radius, 2.6 + (1 - ease) * 2.2 + page * 3 + lookY * 0.8, Math.cos(angle) * radius);
    camera.lookAt(0, 3.4 - page * 1.0, 0);
    for (const g of t.swaying) g.rotation.z = Math.sin(time * 0.8 + g.userData.sway) * 0.04;
    for (const puff of scenery.userData.puffs) {puff.position.x += puff.userData.speed * 0.016;if (puff.position.x > 34) puff.position.x = -34;puff.quaternion.copy(camera.quaternion);}
    if (t.boat) {t.boat.position.y = Math.sin(time * 1.1) * 0.18;t.boat.rotation.z = Math.sin(time * 0.7) * 0.04;t.boat.rotation.x = Math.sin(time * 0.9) * 0.03;}
    if (t.sea) {
      const pos = t.sea.attributes.position.array, base = t.seaBase;
      for (let i = 0; i < pos.length; i += 3) pos[i + 1] = Math.sin(base[i] * 0.25 + time) * 0.35 + Math.cos(base[i + 2] * 0.3 + time * 0.8) * 0.3;
      t.sea.attributes.position.needsUpdate = true; t.sea.computeVertexNormals();
    }
  }
  function draw(now) {
    if (disposed) return;
    frame = requestAnimationFrame(draw);
    if (document.hidden || now - last < 1000 / (lowPower ? 30 : 50)) return;
    const delta = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    const time = (now - start) / 1000;
    place(time); field.userData.update(time, delta); updateBursts(delta);
    renderer.render(scene, camera);
  }
  function still() {place(2);field.userData.update(2, 0);renderer.render(scene, camera);}
  // A tap scatters a handful of petals from where the finger landed.
  const dummy = new Object3D();
  function updateBursts(delta) {
    let i = 0;
    for (const b of burst.userData.bursts) for (const s of b.seeds) {
      if (i >= 24) break;
      s.life -= delta; s.x += s.vx * delta; s.y += s.vy * delta; s.vy -= 1.2 * delta; s.z += s.vz * delta;
      dummy.position.set(s.x, s.y, s.z); dummy.rotation.set(s.life * 3, s.life * 2, 0);
      dummy.scale.setScalar(Math.max(0, s.life) * 1.4); dummy.updateMatrix(); burst.setMatrixAt(i++, dummy.matrix);
    }
    for (; i < 24; i++) {dummy.scale.setScalar(0);dummy.updateMatrix();burst.setMatrixAt(i, dummy.matrix);}
    burst.userData.bursts = burst.userData.bursts.filter(b => b.seeds.some(s => s.life > 0));
    burst.instanceMatrix.needsUpdate = true;
  }
  const onTap = event => {
    if (event.target.closest?.('button,a,input,select,textarea,label,summary')) return;
    const point = new Vector3((event.clientX / innerWidth) * 2 - 1, -(event.clientY / innerHeight) * 2 + 1, 0.5).unproject(camera);
    const origin = camera.position.clone().lerp(point, 6 / camera.position.distanceTo(point));
    burst.userData.bursts = [{seeds: Array.from({length: 12}, () => ({x: origin.x, y: origin.y, z: origin.z, vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2.2, vz: (Math.random() - 0.5) * 3, life: 1.2 + Math.random() * 0.6}))}, ...burst.userData.bursts].slice(0, 2);
  };
  const onResize = () => {resize();if (reducedMotion) still();};
  const onPointer = event => {if (event.pointerType === 'mouse') {lookX = (event.clientX / innerWidth - 0.5) * 2;lookY = (event.clientY / innerHeight - 0.5) * -1;}};
  // Tilting the phone looks around (Android gives this without asking; iOS asks once on the first tap).
  const onTilt = event => {
    if (event.gamma == null) return;
    lookX = Math.max(-1, Math.min(1, event.gamma / 30));
    lookY = Math.max(-1, Math.min(1, (event.beta - 45) / 40)) * -0.6;
  };
  addEventListener('resize', onResize);
  if (!reducedMotion) {
    addEventListener('pointermove', onPointer, {passive: true});
    addEventListener('deviceorientation', onTilt, {passive: true});
    addEventListener('click', onTap);
  }
  resize();
  if (reducedMotion) still(); else frame = requestAnimationFrame(draw);
  return {
    setProgress(value) {
      if (typeof value === 'number') {page = Math.max(0, Math.min(1, value));cover = 1;}
      else {cover = Math.max(0, Math.min(1, value.cover ?? cover));page = Math.max(0, Math.min(1, value.page ?? page));}
      if (reducedMotion) still();
    },
    // iOS only reports tilt after a permission prompt, which must come from a tap.
    async requestTilt() {
      const ask = globalThis.DeviceOrientationEvent?.requestPermission;
      if (typeof ask === 'function') {try {await ask();} catch {}}
    },
    dispose() {
      disposed = true; cancelAnimationFrame(frame);
      for (const [type, fn] of [['resize', onResize], ['pointermove', onPointer], ['deviceorientation', onTilt], ['click', onTap]]) removeEventListener(type, fn);
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
