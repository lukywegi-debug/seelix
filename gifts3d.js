// 3D dárky: tři ručně modelované balíčky, jejich klidový pohyb a animace otevření.
// Pravidla hry (odpočet, výhra, admin) žijí v index.html – tady je jen to, co je vidět.
import * as THREE from './vendor/three/three.module.min.js';

const stage = document.getElementById('gifts');
const buttons = [...stage.querySelectorAll('.gift')];
const canvas = document.getElementById('giftCanvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const span = (t, a, b) => clamp((t - a) / (b - a));
const easeInOut = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - (1 - t) ** 3;
const backOut = t => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- Renderer, kamera, světla ---------- */

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const FOV = 20;
const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);

// Vlastní "fotostudio" pro odlesky: teplý softbox, studené hrany, tmavé pozadí.
const envMap = (() => {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x1b2748, side: THREE.BackSide })));
  const panel = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel('#fff0d2', 9, 9, 5, -6, 10, 7);
  panel('#ffffff', 5, 2, 11, 10, 3, 6);
  panel('#8fb8ff', 6, 3, 12, -12, 1, -2);
  panel('#ffcf8a', 4, 10, 2, 3, -3, 12);
  panel('#ffffff', 7, 12, 1.2, 0, 13, -4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(s, 0.025).texture;
  pmrem.dispose();
  return tex;
})();

scene.add(new THREE.HemisphereLight(0xbfd2ff, 0x1a1230, 0.5));
const key = new THREE.DirectionalLight(0xffe9c8, 2.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.025;
key.shadow.radius = 5;
scene.add(key, key.target);
const inner = new THREE.PointLight(0xffc860, 0, 7, 1.6); // světlo zevnitř krabice
scene.add(inner);

/* ---------- Textury kreslené do canvasu ---------- */

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function toTexture(c, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function star(g, x, y, r, points = 4, pinch = 0.2, rot = 0) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points - Math.PI / 2;
    const q = i % 2 ? r * pinch : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
}

const patterns = {
  // Art-deco vějíře
  fans(g, S) {
    const r = S / 4;
    for (let row = 9; row >= -1; row--) {
      for (let i = -1; i < 4; i++) {
        const x = (i + (row & 1 ? 0.5 : 0)) * r * 2 + r, y = S - row * r * 0.5 * 1.0;
        g.save();
        g.beginPath(); g.arc(x, y, r, 0, TAU);
        g.globalCompositeOperation = 'destination-out'; g.fill();
        g.globalCompositeOperation = 'source-over';
        for (const [k, w] of [[0.95, 7], [0.76, 3], [0.58, 3], [0.4, 3]]) {
          g.lineWidth = w * S / 512; g.beginPath(); g.arc(x, y, r * k, 0, TAU); g.stroke();
        }
        g.beginPath(); g.arc(x, y - r * 0.2, r * 0.09, 0, TAU); g.fill();
        g.restore();
      }
    }
  },
  // Stříbrné vločky
  flakes(g, S) {
    const flake = (x, y, r, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.lineCap = 'round';
      g.lineWidth = Math.max(2, r * 0.09);
      for (let i = 0; i < 6; i++) {
        g.rotate(TAU / 6);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r);
        for (const k of [0.45, 0.7]) {
          const b = r * (0.95 - k) * 0.75;
          g.moveTo(0, -r * k); g.lineTo(-b, -r * k - b);
          g.moveTo(0, -r * k); g.lineTo(b, -r * k - b);
        }
        g.stroke();
      }
      g.restore();
    };
    flake(S * 0.27, S * 0.27, S * 0.19, 0.1);
    flake(S * 0.75, S * 0.7, S * 0.2, 0.35);
    flake(S * 0.76, S * 0.22, S * 0.11, 0.2);
    flake(S * 0.24, S * 0.74, S * 0.12, 0);
    for (const [x, y, r] of [[.5, .48, 8], [.52, .09, 5], [.07, .5, 6], [.48, .9, 7], [.93, .45, 6], [.08, .93, 5], [.55, .3, 4], [.4, .58, 4], [.93, .93, 4]]) {
      g.beginPath(); g.arc(x * S, y * S, r * S / 512, 0, TAU); g.fill();
    }
  },
  // Noční obloha se souhvězdími
  stars(g, S) {
    const pts = [[.12, .2], [.3, .12], [.43, .27], [.62, .2], [.82, .33], [.72, .55], [.88, .78], [.55, .72], [.36, .86], [.2, .62], [.4, .5]];
    g.lineWidth = 2 * S / 512; g.setLineDash([S / 90, S / 70]);
    g.beginPath();
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 7], [7, 8], [8, 9], [5, 6], [2, 10]]) {
      g.moveTo(pts[a][0] * S, pts[a][1] * S); g.lineTo(pts[b][0] * S, pts[b][1] * S);
    }
    g.stroke(); g.setLineDash([]);
    pts.forEach(([x, y], i) => star(g, x * S, y * S, S * [0.055, 0.035, 0.075, 0.04][i % 4], 4, 0.18));
    for (let i = 0; i < 46; i++) {
      const x = (i * 0.6180339) % 1, y = (i * 0.7548776 + 0.13) % 1;
      g.beginPath(); g.arc(lerp(.02, .98, x) * S, lerp(.02, .98, y) * S, (i % 3 + 1.2) * S / 512, 0, TAU); g.fill();
    }
    g.beginPath(); g.arc(S * .13, S * .87, S * .06, 0, TAU);
    g.arc(S * .155, S * .855, S * .05, 0, TAU, true); g.fill('evenodd');
  },
};

function paperMaterial(name, paper, foil) {
  const S = 1024;
  const [layer, lg] = makeCanvas(S, S);
  lg.fillStyle = lg.strokeStyle = '#fff';
  patterns[name](lg, S);
  const tinted = color => {
    const [c, g] = makeCanvas(S, S);
    g.fillStyle = color; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(layer, 0, 0);
    return c;
  };
  const [col, cg] = makeCanvas(S, S);
  cg.fillStyle = paper; cg.fillRect(0, 0, S, S); cg.drawImage(tinted(foil), 0, 0);
  const [orm, og] = makeCanvas(S, S); // G = drsnost, B = kovovost
  og.fillStyle = 'rgb(255,120,20)'; og.fillRect(0, 0, S, S); og.drawImage(tinted('rgb(255,62,255)'), 0, 0);
  const ormTex = toTexture(orm, false, true);
  return new THREE.MeshPhysicalMaterial({
    map: toTexture(col, true, true), roughnessMap: ormTex, metalnessMap: ormTex,
    roughness: 1, metalness: 1, clearcoat: 0.55, clearcoatRoughness: 0.22,
  });
}

function ribbonMaterial(color, edge, metalness) {
  const [c, g] = makeCanvas(256, 64);
  g.fillStyle = color; g.fillRect(0, 0, 256, 64);
  for (let y = 0; y < 64; y += 4) { g.fillStyle = y % 8 ? '#ffffff12' : '#00000014'; g.fillRect(0, y, 256, 2); }
  g.fillStyle = edge;
  for (const x of [10, 236]) g.fillRect(x, 0, 10, 64);
  return new THREE.MeshPhysicalMaterial({
    map: toTexture(c, true, true), side: THREE.DoubleSide, roughness: 0.34, metalness,
    sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(edge), clearcoat: 0.25, clearcoatRoughness: 0.4,
  });
}

const FONT = '"Arial Black","Segoe UI Black",Impact,system-ui,sans-serif';
function radialTexture(stops) {
  const [c, g] = makeCanvas(256, 256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([p, a]) => gr.addColorStop(p, `rgba(255,255,255,${a})`));
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return toTexture(c);
}
const glowTex = radialTexture([[0, 1], [0.18, 0.62], [0.45, 0.2], [0.75, 0.045], [1, 0]]);
const softTex = radialTexture([[0, 0.8], [0.4, 0.55], [0.75, 0.15], [1, 0]]);

// Čistě přičítací míchání: světlo se přidá ke stránce, aniž by ztmavilo její pozadí.
const additive = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

/* ---------- Geometrie ---------- */

// Obrys balíčku shora: zaoblený mnohoúhelník, nebo kruh (sides = 0).
function makeOutline(sides, a, r) {
  const pts = [];
  if (!sides) {
    for (let i = 0; i < 96; i++) {
      const t = (i / 96) * TAU;
      pts.push({ x: Math.cos(t) * a, z: Math.sin(t) * a, nx: Math.cos(t), nz: Math.sin(t) });
    }
  } else {
    const half = Math.PI / sides, d = (a - r) / Math.cos(half);
    for (let k = 0; k < sides; k++) {
      const c = Math.PI / 2 + half + k * half * 2;
      for (let i = 0; i <= 8; i++) {
        const t = c - half + (i / 8) * half * 2;
        pts.push({ x: Math.cos(c) * d + Math.cos(t) * r, z: Math.sin(c) * d + Math.sin(t) * r, nx: Math.cos(t), nz: Math.sin(t) });
      }
    }
  }
  pts.push({ ...pts[0] });
  let s = 0;
  pts.forEach((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.s = s; });
  pts.perimeter = s;
  return pts;
}

function geometry(pos, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Potáhne svislý profil [odsazení, výška] kolem obrysu.
function loft(outline, profile, uvScale, gradientV = false) {
  const pos = [], uv = [], idx = [], n = outline.length;
  let v = 0;
  profile.forEach(([off, y], j) => {
    if (j) v += Math.hypot(off - profile[j - 1][0], y - profile[j - 1][1]);
    for (const p of outline) {
      pos.push(p.x + p.nx * off, y, p.z + p.nz * off);
      uv.push(-p.s * uvScale, gradientV ? j / (profile.length - 1) : v * uvScale);
    }
    if (!j) return;
    for (let i = 0; i < n - 1; i++) {
      const a = (j - 1) * n + i, b = a + n;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  const g = geometry(pos, uv, idx);
  const nor = g.attributes.normal; // vyhladit šev, kde obrys začíná a končí
  for (let j = 0; j < profile.length; j++) {
    const a = j * n, b = a + n - 1;
    const m = new THREE.Vector3().fromBufferAttribute(nor, a).add(new THREE.Vector3().fromBufferAttribute(nor, b)).normalize();
    nor.setXYZ(a, m.x, m.y, m.z); nor.setXYZ(b, m.x, m.y, m.z);
  }
  return g;
}
function cap(outline, off, y, uvScale) {
  const pos = [0, y, 0], uv = [0, 0], idx = [];
  outline.forEach((p, i) => {
    const x = p.x + p.nx * off, z = p.z + p.nz * off;
    pos.push(x, y, z); uv.push(x * uvScale, -z * uvScale);
    if (i) idx.push(0, i + 1, i);
  });
  return geometry(pos, uv, idx);
}

// Sbírá pruhy stuhy do jediné geometrie.
class Ribbon {
  pos = []; uv = []; idx = [];
  strip(rows, cols, length, fn) {
    const base = this.pos.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const p = fn(j / rows, i / cols - 0.5);
      this.pos.push(p.x, p.y, p.z);
      this.uv.push(i / cols, (j / rows) * length);
      if (j && i) {
        const b = base + j * (cols + 1) + i, a = b - cols - 1;
        this.idx.push(a - 1, b - 1, a, a, b - 1, b);
      }
    }
    return this;
  }
  build() { return geometry(this.pos, this.uv, this.idx); }
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function bowLoop(rb, { yaw, pitch, len, belly, width, twist = 0 }) {
  const dir = V(Math.cos(yaw), 0, Math.sin(yaw)), side = V(-Math.sin(yaw), 0, Math.cos(yaw));
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  rb.strip(36, 6, len * 3, (s, v) => {
    const x = len * Math.sin(Math.PI * s) ** 0.85, y = belly * Math.sin(TAU * s) * (0.55 + 0.45 * Math.sin(Math.PI * s));
    const w = width * (0.35 + 0.65 * Math.sin(Math.PI * s)) * v;
    const cup = Math.abs(v) ** 2 * width * 0.28; // lehké prohnutí, ať stuha chytá světlo
    const px = x - cup;
    return dir.clone().multiplyScalar(px * cp - y * sp)
      .add(V(0, px * sp + y * cp + w * twist, 0)).addScaledVector(side, w);
  });
}
function bowTail(rb, { yaw, points, width }) {
  const dir = V(Math.cos(yaw), 0, Math.sin(yaw)), side = V(-Math.sin(yaw), 0, Math.cos(yaw));
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => V(r, y, 0)));
  rb.strip(26, 6, 3, (s, v) => {
    const p = curve.getPoint(s * (1 - 0.13 * (1 - Math.abs(v) * 2))); // vlaštovčí zakončení
    return dir.clone().multiplyScalar(p.x).add(V(0, p.y, 0)).addScaledVector(side, width * v * (0.5 + 0.5 * easeOut(s)));
  });
}

/* ---------- Tři balíčky ---------- */

const SPECS = [
  { // rubínová krychle, zlatá pompon mašle
    sides: 4, a: 0.82, r: 0.07, h: 1.36, tiles: 5, yaw: 0.52, bands: [0, 1], bandW: 0.32,
    paper: ['fans', '#8d0f2c', '#f0b95c'], ribbon: ['#eeb244', '#fff0b8', 0.62], glow: '#ff8f74', lining: '#5c0c20',
    bow(rb) {
      for (let i = 0; i < 8; i++) bowLoop(rb, { yaw: i * TAU / 8 + 0.2, pitch: 0.2, len: 0.66, belly: 0.17, width: 0.27 });
      for (let i = 0; i < 7; i++) bowLoop(rb, { yaw: i * TAU / 7, pitch: 0.68, len: 0.58, belly: 0.17, width: 0.26 });
      for (let i = 0; i < 4; i++) bowLoop(rb, { yaw: i * TAU / 4 + 0.5, pitch: 1.18, len: 0.5, belly: 0.16, width: 0.24 });
    },
  },
  { // safírová klobouková krabice, velká perlová mašle
    sides: 0, a: 0.94, r: 0, h: 1.12, tiles: 5, yaw: 0.3, bands: [0, 1], bandW: 0.34,
    paper: ['flakes', '#0d3f95', '#e4f1ff'], ribbon: ['#e9f0fb', '#9fc3ee', 0.12], glow: '#7cc4ff', lining: '#0a2558',
    bow(rb) {
      const y = 0.3; // vyrovná natočení krabice, aby mašle mířila do kamery
      for (const s of [0, Math.PI]) {
        bowLoop(rb, { yaw: y + s, pitch: 0.42, len: 0.98, belly: 0.33, width: 0.5 });
        bowLoop(rb, { yaw: y + s + 0.12, pitch: 0.62, len: 0.62, belly: 0.22, width: 0.4 });
      }
      bowTail(rb, { yaw: y + 0.75, width: 0.34, points: [[0, 0.06], [0.45, 0.13], [0.95, 0.06], [1.12, -0.2], [1.16, -0.62]] });
      bowTail(rb, { yaw: y + Math.PI - 0.75, width: 0.34, points: [[0, 0.06], [0.45, 0.15], [0.94, 0.06], [1.13, -0.16], [1.2, -0.5]] });
    },
  },
  { // ametystový šestihran, hvězdicová mašle z růžového zlata
    sides: 6, a: 0.86, r: 0.05, h: 1.24, tiles: 5, yaw: -0.34, bands: [0, 1, 2], bandW: 0.24,
    paper: ['stars', '#43189a', '#ffcdb4'], ribbon: ['#f3a9a4', '#ffe6d8', 0.5], glow: '#b893ff', lining: '#2a0e63',
    bow(rb) {
      for (let i = 0; i < 6; i++) bowLoop(rb, { yaw: i * TAU / 6 + Math.PI / 6, pitch: 0.12, len: 0.8, belly: 0.13, width: 0.25 });
      for (let i = 0; i < 6; i++) bowLoop(rb, { yaw: i * TAU / 6, pitch: 0.52, len: 0.64, belly: 0.14, width: 0.25 });
      for (let i = 0; i < 5; i++) bowLoop(rb, { yaw: i * TAU / 5, pitch: 1.0, len: 0.5, belly: 0.14, width: 0.23 });
    },
  },
];

function cardGeometry(w, h, r, hole) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r * 2); s.lineTo(x + w - r * 2, y + h); s.lineTo(x + r * 2, y + h);
  s.lineTo(x, y + h - r * 2); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  if (hole) s.holes.push(new THREE.Path().absarc(0, y + h - hole * 2.2, hole, 0, TAU, true));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 10 });
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

const shared = {
  string: new THREE.MeshStandardMaterial({ color: 0xe9c46a, roughness: 0.4, metalness: 0.7, envMap }),
};
const beamGeo = new THREE.CylinderGeometry(1.75, 0.72, 3.6, 64, 1, true).translate(0, 1.8, 0);

function shaderGlow(color, fragment, extra = {}) {
  return new THREE.ShaderMaterial({
    ...additive, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 0 }, uTime: { value: 0 }, ...extra },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      void main(){ vUv=uv; vN=normalMatrix*normal; vec4 p=modelViewMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*p; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPower,uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      void main(){ float a; ${fragment} gl_FragColor=vec4(uColor,clamp(a*uPower,0.,1.)); }`,
  });
}

function buildGift(spec, i) {
  const { sides, a, h, bandW } = spec, h2 = h / 2;
  const outline = makeOutline(sides, a, spec.r), k = spec.tiles / outline.perimeter;
  const paper = paperMaterial(...spec.paper);
  const ribbon = ribbonMaterial(...spec.ribbon);
  const lining = new THREE.MeshStandardMaterial({ color: spec.lining, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffb84a, emissiveIntensity: 0 });

  const slot = new THREE.Group(), rig = new THREE.Group(), spin = new THREE.Group(), lid = new THREE.Group();
  scene.add(slot); slot.add(rig); rig.add(spin);
  const mesh = (geo, mat, parent) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Tělo
  mesh(loft(outline, [[-0.045, -h2], [-0.013, -h2 + 0.013], [0, -h2 + 0.045], [0, h2 - 0.02], [-0.012, h2]], k), paper, spin);
  mesh(loft(outline, [[-0.012, h2], [-0.05, h2], [-0.05, -h2 + 0.06]], k), lining, spin);
  mesh(cap(outline, -0.05, -h2 + 0.06, k), lining, spin);

  // Víko – počátek je uprostřed, aby se hezky přetáčelo
  const lidY = h2 - 0.08, lo = -0.22, hi = 0.15, over = 0.055;
  lid.position.y = lidY;
  spin.add(lid);
  mesh(loft(outline, [[over, lo], [over, hi - 0.05], [over - 0.014, hi - 0.015], [over - 0.05, hi]], k), paper, lid);
  mesh(cap(outline, over - 0.05, hi, k), paper, lid);
  mesh(loft(outline, [[0.02, hi - 0.04], [0.02, lo], [over, lo]], k), lining, lid);
  mesh(cap(outline, 0.02, hi - 0.04, k), lining, lid);

  // Stuha napříč balíčkem
  const reach = t => (sides ? a : Math.sqrt(a * a - t * t));
  const bodyBand = new Ribbon(), lidBand = new Ribbon();
  const count = sides || 4;
  for (let b = 0; b < count; b++) {
    const ang = Math.PI / 2 + (b * TAU) / count, lift = 0.016 + (b % spec.bands.length) * 0.007;
    const d = V(Math.cos(ang), 0, Math.sin(ang)), t = V(-Math.sin(ang), 0, Math.cos(ang));
    const at = (dist, y, v) => d.clone().multiplyScalar(dist).addScaledVector(t, v * bandW).setY(y);
    const puff = v => (Math.abs(v) > 0.49 ? 0.002 : lift);
    bodyBand.strip(4, 8, h, (s, v) => at(reach(v * bandW) + puff(v), lerp(-h2 + 0.02, h2 - 0.24, s), v));
    const path = [[1, over, lo], [1, over, hi - 0.05], [1, over - 0.014, hi - 0.012], [1, over - 0.05, hi], [0.5, 0, hi], [0, 0, hi]];
    lidBand.strip(path.length - 1, 8, 1.4, (s, v) => {
      const j = Math.round(s * (path.length - 1)), [f, off, y] = path[j], up = clamp((j - 1) / 2);
      return at((reach(v * bandW) + off + puff(v) * (1 - up)) * f, y + puff(v) * up, v);
    });
  }
  mesh(bodyBand.build(), ribbon, spin);
  mesh(lidBand.build(), ribbon, lid);

  // Mašle
  const bow = new THREE.Group();
  bow.position.y = hi + 0.03;
  lid.add(bow);
  const loops = new Ribbon();
  spec.bow(loops);
  mesh(loops.build(), ribbon, bow);
  const knot = mesh(new THREE.SphereGeometry(0.13, 24, 16), ribbon, bow);
  knot.scale.set(1, 0.72, 1);
  knot.position.y = i === 1 ? 0.12 : 0.06;

  // Visačka s číslem
  const [tc, tg] = makeCanvas(256, 352);
  tg.fillStyle = '#fbf1d8'; tg.fillRect(0, 0, 256, 352);
  tg.strokeStyle = '#c8973c'; tg.lineWidth = 7; tg.strokeRect(20, 92, 216, 240);
  tg.fillStyle = spec.paper[1]; tg.font = `900 190px ${FONT}`; tg.textAlign = 'center'; tg.textBaseline = 'middle';
  tg.fillText(String(i + 1), 128, 222);
  const tagMat = new THREE.MeshStandardMaterial({ map: toTexture(tc), roughness: 0.6 });
  const tag = new THREE.Group();
  tag.position.set(-0.37, lo + 0.13, a + 0.1);
  tag.add(mesh(cardGeometry(0.36, 0.495, 0.04, 0.034).translate(0, -0.21, 0), tagMat, tag));
  const cord = new THREE.CatmullRomCurve3([V(0, -0.04, 0.02), V(0.02, 0.1, 0.01), V(0.1, 0.27, -0.08), V(0.25, 0.32, -0.45), V(0.35, 0.36, -a)]);
  tag.add(mesh(new THREE.TubeGeometry(cord, 32, 0.009, 6), shared.string, tag));
  lid.add(tag);

  // Světlo ve škvíře pod víkem, kužel paprsků a záře
  const seam = new THREE.Mesh(loft(outline, [[0.03, lidY + lo + 0.03], [0.42, lidY + lo - 0.1]], k, true),
    shaderGlow('#ffd98a', 'a=pow(1.-vUv.y,2.4);'));
  spin.add(seam);
  const beam = new THREE.Mesh(beamGeo, shaderGlow('#ffd37a', `
    float edge=pow(abs(dot(normalize(vN),normalize(-vP))),1.6);
    float u=vUv.x*6.28318;
    float rays=.55+.25*sin(u*9.+uTime*.7)+.2*sin(u*17.-uTime*1.1);
    a=pow(1.-vUv.y,1.7)*edge*rays;`));
  beam.position.y = h2 - 0.25;
  rig.add(beam);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: spec.glow, opacity: 0, ...additive }));
  halo.scale.setScalar(5); halo.position.z = -1.6;
  slot.add(halo);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe2a0, opacity: 0, depthTest: false, ...additive }));
  flash.position.y = h2 + 0.1;
  rig.add(flash);

  // Stín a barevný odlesk pod balíčkem
  const floor = (tex, color, size, opacity, mode) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: tex, color, opacity, transparent: true, depthWrite: false, toneMapped: false, ...mode }));
    m.rotation.x = -Math.PI / 2; m.position.y = -h2 - 0.2; m.renderOrder = -1;
    slotFloor.add(m);
    return m;
  };
  const slotFloor = new THREE.Group();
  slotFloor.rotation.x = 0.3;
  slot.add(slotFloor);
  const pool = floor(glowTex, spec.glow, 5.2, 0.34, additive);
  const shade = floor(softTex, 0x03050d, 2.9, 0.8);

  const mats = [paper, ribbon, tagMat, lining];
  mats.forEach(m => { m.envMap = envMap; m.userData.base = m.color.clone(); });

  return {
    i, spec, h2, slot, rig, spin, lid, bow, tag, lidY, seam, beam, halo, flash, pool, shade, mats, lining,
    home: V(0, 0, 0), pos: V(0, 0, 0), scale: 1, dim: 1, focus: 0, hover: 0, knock: 0, hop: 1, open: 0, glow: 0,
    phase: i * 2.1, opened: false, placed: false,
  };
}

const gifts = SPECS.map(buildGift);

/* ---------- Obsah dárků ---------- */

const prize = new THREE.Group();
{
  const S = 512, face = (bump) => {
    const [c, g] = makeCanvas(S, S);
    if (bump) g.fillStyle = '#555';
    else {
      const gr = g.createLinearGradient(0, 0, S, S);
      gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.5, '#f0ad35'); gr.addColorStop(1, '#ffd873');
      g.fillStyle = gr;
    }
    g.fillRect(0, 0, S, S);
    const ink = bump ? '#fff' : '#7a4306';
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 9; g.beginPath(); g.arc(256, 256, 214, 0, TAU); g.stroke();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      g.beginPath(); g.arc(256 + Math.cos(a) * 234, 256 + Math.sin(a) * 234, 5, 0, TAU); g.fill();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 176px ${FONT}`; g.fillText('100', 256, 232, 370);
    g.font = `900 66px ${FONT}`; g.fillText('KICKS', 256, 348, 250);
    star(g, 256, 118, 30, 5, 0.42);
    return toTexture(c, !bump);
  };
  const gold = { roughness: 0.24, metalness: 0.92, envMap, envMapIntensity: 1.25 };
  const faceMat = new THREE.MeshStandardMaterial({ map: face(false), bumpMap: face(true), bumpScale: 3, ...gold });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf2b544, ...gold });
  const disc = new THREE.CircleGeometry(0.66, 72);
  const front = new THREE.Mesh(disc, faceMat), back = new THREE.Mesh(disc, faceMat);
  front.position.z = 0.055; back.position.z = -0.055; back.rotation.y = Math.PI;
  const side = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.11, 72, 1, true).rotateX(Math.PI / 2), edgeMat);
  prize.add(front, back, side);
  for (const z of [-0.055, 0.055]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.03, 12, 72), edgeMat);
    rim.position.z = z; prize.add(rim);
  }
}
const blank = new THREE.Group();
{
  const [c, g] = makeCanvas(512, 400);
  g.fillStyle = '#e8edf8'; g.fillRect(0, 0, 512, 400);
  g.strokeStyle = '#8fa0c4'; g.lineWidth = 6; g.strokeRect(24, 24, 464, 352);
  g.fillStyle = '#3b4a70'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 200px ${FONT}`; g.fillText('0', 256, 170);
  g.font = `900 64px ${FONT}`; g.fillText('KICKS', 256, 312);
  blank.add(new THREE.Mesh(cardGeometry(1.15, 0.9, 0.05), new THREE.MeshStandardMaterial({ map: toTexture(c), roughness: 0.65, envMap })));
}
for (const p of [prize, blank]) { p.visible = false; scene.add(p); }
const prizeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffc24d, opacity: 0, ...additive }));
prizeGlow.scale.setScalar(4.2);
scene.add(prizeGlow);

// Výbuch drobných předmětů s jednoduchou fyzikou.
class Burst {
  constructor(geo, mat, count, colors) {
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.parts = Array.from({ length: count }, () => ({ p: V(0, 0, 0), v: V(0, 0, 0), r: new THREE.Euler(), w: V(0, 0, 0), s: 1, d: 0 }));
    if (colors) this.parts.forEach((_, i) => this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length])));
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }
  fire(origin, { up, side, gravity, drag, delay, life }) {
    Object.assign(this, { gravity, drag, life, t: 0 });
    this.mesh.visible = true;
    for (const q of this.parts) {
      const a = rand(0, TAU), r = Math.sqrt(Math.random());
      q.p.copy(origin).add(V(Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.35));
      q.v.set(Math.cos(a) * r * side, rand(...up), Math.sin(a) * r * side * 0.7 + 0.6);
      q.r.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
      q.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      q.s = rand(0.7, 1.25); q.d = rand(0, delay);
    }
  }
  update(dt) {
    if (!this.mesh.visible) return;
    this.t += dt;
    const o = this.dummy;
    this.parts.forEach((q, i) => {
      const age = this.t - q.d;
      if (age > 0) {
        q.v.y -= this.gravity * dt;
        q.v.multiplyScalar(Math.exp(-this.drag * dt));
        q.p.addScaledVector(q.v, dt);
        q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
      }
      o.position.copy(q.p); o.rotation.copy(q.r);
      o.scale.setScalar(age > 0 ? q.s * (1 - easeInOut(span(age, this.life * 0.7, this.life))) : 0);
      o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.t > this.life + 1) this.mesh.visible = false;
  }
}
const coins = new Burst(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 26),
  new THREE.MeshStandardMaterial({ color: 0xf7b93f, roughness: 0.22, metalness: 0.95, envMap, envMapIntensity: 1.4 }), 90);
const flecks = new Burst(new THREE.PlaneGeometry(0.1, 0.15),
  new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.3, metalness: 0.5, envMap }), 170,
  ['#ffd76a', '#fff1c4', '#e63e62', '#4fa8ff', '#a77bff', '#ffd76a']);

const smoke = Array.from({ length: 14 }, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xa9b8dc, opacity: 0, transparent: true, depthWrite: false }));
  s.visible = false; scene.add(s);
  return { s, v: V(0, 0, 0), t: 9 };
});
function puff(origin) {
  smoke.forEach((q, i) => {
    const a = (i / smoke.length) * TAU;
    q.t = -rand(0, 0.15); q.s.position.copy(origin); q.s.visible = true;
    q.v.set(Math.cos(a) * rand(0.4, 1.3), rand(0.5, 1.7), Math.sin(a) * 0.5);
  });
}

// Třpyt, který z dárků stoupá, jakmile jsou odemčené.
const DUST = 46;
const dust = (() => {
  const g = new THREE.BufferGeometry(), n = DUST * 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, Math.random), 4));
  g.setAttribute('gift', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => i % 3), 1));
  const m = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { uTime: { value: 0 }, uPx: { value: 100 }, uPos: { value: gifts.map(() => new THREE.Vector4()) } },
    vertexShader: `attribute vec4 seed; attribute float gift; uniform float uTime,uPx; uniform vec4 uPos[3]; varying float vA;
      void main(){ vec4 g=uPos[int(gift+.5)]; float l=fract(seed.x+uTime*(.05+.07*seed.y)); float an=seed.z*6.283+uTime*.25;
        float r=(.9+.7*seed.w)*(1.-.25*l);
        vec3 p=g.xyz+vec3(cos(an)*r,-1.+l*2.9,sin(an)*r*.8);
        float tw=pow(.5+.5*sin(uTime*(2.+3.*seed.y)+seed.z*40.),3.);
        vA=g.w*sin(l*3.1416)*(.2+.8*tw);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); gl_PointSize=uPx*(.07+.13*seed.w)*(.6+.6*tw); }`,
    fragmentShader: `varying float vA; void main(){ vec2 p=gl_PointCoord-.5; float d=length(p);
      float s=smoothstep(.5,0.,d)*.35+max(0.,1.-abs(p.x)*abs(p.y)*260.-d*2.1)*.9;
      gl_FragColor=vec4(1.,.88,.6,clamp(s*vA,0.,1.)); }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false; scene.add(p);
  return m.uniforms;
})();

/* ---------- Rozvržení podle skutečné polohy tlačítek ---------- */

let PX = 100;
const centre = V(0, 0, 0);
function layout() {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const W = box.width, H = box.height;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  const rects = buttons.map(b => b.getBoundingClientRect());
  const label = buttons[0].querySelector('.gift-copy').getBoundingClientRect().height + 10;
  PX = Math.min(rects[0].width / 2.55, (rects[0].height - label) / 2.75);
  camera.aspect = W / H;
  camera.position.set(0, 0, (H / PX) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))));
  camera.near = Math.max(0.5, camera.position.z - 12); camera.far = camera.position.z + 14;
  camera.updateProjectionMatrix();
  const toWorld = (x, y) => V((x - box.left - W / 2) / PX, -(y - box.top - H / 2) / PX, 0);
  gifts.forEach((g, i) => {
    const r = rects[i];
    g.home.copy(toWorld(r.left + r.width / 2, r.top + (r.height - label) / 2)).add(V(0, -0.28, 0));
    if (!g.placed) { g.pos.copy(g.home); g.placed = true; }
  });
  const s = stage.getBoundingClientRect();
  centre.copy(toWorld(s.left + s.width / 2, s.top + s.height / 2)).add(V(0, -0.35, 0));
  const c = key.shadow.camera, ex = s.width / PX / 2 + 1, ey = s.height / PX / 2 + 2;
  c.left = -ex; c.right = ex; c.top = ey; c.bottom = -ey; c.near = 1; c.far = 34;
  c.updateProjectionMatrix();
  key.target.position.copy(centre);
  key.position.copy(centre).add(V(-5, 10, 11));
  dust.uPx.value = PX * renderer.getPixelRatio();
}
new ResizeObserver(layout).observe(stage);
addEventListener('resize', layout);
layout();

/* ---------- Ukazatel ---------- */

const pointer = { x: 0, y: 0, over: -1 };
function giftAt(e) {
  return buttons.findIndex(b => {
    const r = b.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  });
}
addEventListener('pointermove', e => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
}, { passive: true });
stage.addEventListener('pointermove', e => { pointer.over = giftAt(e); });
stage.addEventListener('pointerleave', () => { pointer.over = -1; });
stage.addEventListener('pointerdown', e => {
  const g = gifts[giftAt(e)];
  if (g && buttons[g.i].disabled && !act && !g.opened) { g.knock = 1; g.hop = 0; } // zamčený dárek aspoň zachrastí
});

/* ---------- Otevření ---------- */

const POP = reduced ? 0.35 : 1.75;
let act = null;      // právě běžící otevření
let revealed = null; // { g, item, t } – co se vznáší nad otevřeným dárkem
let closing = null;

function open(index, won) {
  return new Promise(resolve => {
    const start = () => {
      act = { g: gifts[index], won, t: 0, popped: false, resolve };
      stage.classList.add('opening');
    };
    const old = gifts.find(g => g.opened);
    if (!old) return start();
    closing = { g: old, t: 0, done: start }; // admin režim: předchozí dárek se nejdřív zavře
  });
}

function pop() {
  const { g, won } = act;
  const at = g.slot.position.clone().add(V(0, g.h2 * g.scale, 0.25));
  g.opened = true;
  if (won && !reduced) {
    coins.fire(at, { up: [3.4, 8.2], side: 2.7, gravity: 9.5, drag: 0.25, delay: 0.55, life: 2.6 });
    flecks.fire(at, { up: [4, 10], side: 4.4, gravity: 4.2, drag: 1.35, delay: 0.25, life: 3.6 });
  } else if (!won && !reduced) puff(at);
  const item = won ? prize : blank;
  item.visible = true;
  revealed = { g, item, won, t: 0 };
}

function updateAct(dt, time) {
  if (closing) {
    closing.t += dt;
    const q = span(closing.t, 0, 0.45), g = closing.g;
    g.open = Math.min(g.open, 1 - easeInOut(q));
    if (revealed) revealed.item.scale.setScalar(Math.max(0.001, 1 - q));
    if (q >= 1) {
      g.opened = false; g.open = 0;
      if (revealed) { revealed.item.visible = false; revealed = null; }
      const { done } = closing;
      closing = null; done();
    }
  }
  if (!act) return;
  act.t += dt;
  const { g, won } = act, t = act.t;
  const charge = reduced ? 0 : span(t, 0.4, POP);
  g.charge = t < POP ? charge : 0;
  if (t >= POP && !act.popped) { act.popped = true; pop(); }
  if (act.popped) g.open = reduced ? 1 : span(t, POP, POP + 1.05);
  const end = POP + (reduced ? 0.5 : won ? 2.0 : 1.6);
  g.focus = t < end ? 1 : 0;
  if (t >= end) {
    const { resolve } = act;
    act = null; g.charge = 0; g.open = 1;
    stage.classList.remove('opening');
    resolve();
  }
}

function poseLid(g, time) {
  const p = g.open, c = g.charge || 0, tease = g.hover * (buttons[g.i].disabled ? 0 : 1) * (1 - Math.min(1, p * 5));
  const jitter = c * c;
  // Víko vyletí, přetočí se a opře se vedle krabice.
  const x = easeInOut(span(p, 0.05, 1)), side = g.i === 0 ? 1 : g.i === 2 ? -1 : 1;
  const rest = V(side * 1.02, -g.h2 * 0.42, -0.62);
  const arc = Math.sin(Math.PI * Math.min(1, p)) * 2.5;
  const local = V(rest.x * x, lerp(g.lidY, rest.y, x) + arc, rest.z * x);
  local.applyAxisAngle(V(0, 1, 0), -g.spin.rotation.y);
  g.lid.position.copy(local);
  g.lid.position.y += tease * (0.07 + 0.012 * Math.sin(time * 9)) + jitter * (0.09 + 0.07 * Math.abs(Math.sin(time * 31)));
  g.lid.rotation.set(
    jitter * 0.07 * Math.sin(time * 43) + x * (-TAU + 0.35),
    -g.spin.rotation.y * x * 0.4,
    jitter * 0.08 * Math.sin(time * 37) + tease * 0.03 - side * x * 1.12);
  const squash = 1 + 0.16 * jitter * Math.sin(time * 26);
  g.bow.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
  g.bow.rotation.y = (reduced ? 0 : 0.05 * Math.sin(time * 0.9 + g.phase)) + jitter * 0.3 * Math.sin(time * 19);
}

/* ---------- Smyčka ---------- */

const clock = new THREE.Clock();
let nextHop = 2.5, visible = true, time = 0, last = null;
const tmpColor = new THREE.Color();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (!visible && !act && !closing) return;
  time += dt;
  updateAct(dt, time);

  // Občas se v některém balíčku něco pohne.
  if (!reduced && !act && !closing && time > nextHop) {
    const idle = gifts.filter(g => !g.opened && g.i !== last);
    const g = idle[Math.floor(Math.random() * idle.length)];
    if (g) { g.hop = 0; g.knock = Math.max(g.knock, 0.55); last = g.i; }
    nextHop = time + rand(2.6, 5);
  }

  for (const g of gifts) {
    const locked = buttons[g.i].disabled, other = act && act.g !== g;
    const focusedByKey = buttons[g.i].matches(':focus-visible');
    g.hover = damp(g.hover, !act && !g.opened && (pointer.over === g.i || focusedByKey) ? 1 : 0, 9, dt);
    g.f = damp(g.f || 0, g.focus, 5, dt);
    g.back = damp(g.back || 0, other ? 1 : 0, 5, dt);
    g.knock *= Math.exp(-3.2 * dt);
    g.hop = Math.min(1, g.hop + dt * 2.4);
    g.shown = damp(g.shown ?? (reduced ? 1 : -0.25 * g.i - 0.2), 1, 3.2, dt);
    const inT = backOut(clamp(g.shown));

    // poloha a velikost
    const floatY = reduced ? 0 : Math.sin(time * 1.15 + g.phase) * 0.055;
    g.pos.copy(g.home).lerp(centre, g.f * 0.92);
    const charge = g.charge || 0, shake = reduced ? 0 : charge * charge;
    g.slot.position.copy(g.pos);
    g.slot.position.z = g.f * 1.7 - g.back * 2.4;
    g.rig.position.set(
      shake * 0.045 * Math.sin(time * 47),
      floatY + g.hover * 0.12 + Math.sin(Math.PI * g.hop) * 0.17 + (1 - inT) * 1.6 + shake * 0.03 * Math.sin(time * 53), 0);
    g.scale = (0.98 + g.hover * 0.06 + g.f * 0.2 - g.back * 0.14) * lerp(0.4, 1, clamp(inT, 0, 1.1));
    if (act?.g === g && act.popped) g.scale *= 1 + 0.09 * Math.exp(-(act.t - POP) * 7) * Math.cos((act.t - POP) * 22);
    g.slot.scale.setScalar(Math.max(0.001, g.scale));

    // natočení: klidové houpání + pohled za kurzorem
    g.rx = damp(g.rx || 0, reduced ? 0 : pointer.y * 0.09 * (0.5 + g.hover), 5, dt);
    g.ry = damp(g.ry || 0, reduced ? 0 : pointer.x * 0.2 * (0.5 + g.hover), 5, dt);
    g.rig.rotation.x = 0.34 + g.rx;
    g.rig.rotation.z = g.knock * 0.11 * Math.sin(time * 36) + shake * 0.06 * Math.sin(time * 41);
    g.spin.rotation.y = g.spec.yaw + g.ry + (reduced ? 0 : 0.16 * Math.sin(time * 0.55 + g.phase)) + (1 - clamp(inT)) * 3;
    g.tag.rotation.z = -0.12 + (reduced ? 0 : 0.05 * Math.sin(time * 1.4 + g.phase)) + g.knock * 0.3 * Math.sin(time * 24) + shake * 0.35 * Math.sin(time * 29);
    poseLid(g, time);

    // světlo
    const openGlow = g.open > 0 ? (revealed?.g === g && revealed.won ? 1 : 0.16 + 0.5 * Math.exp(-(revealed?.t ?? 9) * 2.2)) * clamp(g.open * 6) : 0;
    g.glow = damp(g.glow, Math.max(openGlow, charge * charge, g.hover * (locked ? 0 : 0.35)), 10, dt);
    g.dim = damp(g.dim, other ? 0.34 : locked && !g.opened && !act ? 0.86 : 1, 5, dt);
    for (const m of g.mats) {
      m.color.copy(tmpColor.copy(m.userData.base).multiplyScalar(g.dim));
      m.envMapIntensity = (m === g.lining ? 0.4 : 1.05) * g.dim;
    }
    g.lining.emissiveIntensity = g.glow * 0.9;
    g.seam.material.uniforms.uPower.value = g.open > 0.02 ? 0 : g.glow * 1.3;
    g.beam.material.uniforms.uPower.value = clamp(g.open * 5) * g.glow * 0.62;
    g.beam.material.uniforms.uTime.value = time;
    g.beam.visible = g.open > 0;
    g.halo.material.opacity = (0.2 + g.hover * 0.14 + g.f * 0.14) * (1 - g.back * 0.7) * (locked && !act ? 0.75 : 1);
    g.pool.material.opacity = 0.3 * g.dim;
    const lift = clamp(1 - (g.rig.position.y - 0.05) * 0.9, 0.3, 1);
    g.shade.material.opacity = 0.8 * lift;
    g.shade.scale.setScalar(1.12 - lift * 0.12);
    const since = act?.g === g && act.popped ? act.t - POP : 9;
    g.flash.material.opacity = reduced ? 0 : Math.max(Math.exp(-since * 4.5), charge ** 3 * 0.45);
    g.flash.scale.setScalar(2.4 + easeOut(clamp(since * 2)) * 5);
    dust.uPos.value[g.i].set(g.slot.position.x, g.slot.position.y, g.slot.position.z, (locked && !g.opened ? 0.28 : 0.9) * (1 - g.back) * (reduced ? 0 : 1));
  }

  const lit = act?.g || revealed?.g || gifts[Math.max(0, pointer.over)];
  inner.position.copy(lit.slot.position).add(V(0, lit.h2 * 0.35 * lit.scale, 0.1));
  inner.intensity = lit.glow * (lit.open > 0 ? 9 : 5);

  // výhra (nebo prázdná kartička) nad otevřenou krabicí
  if (revealed) {
    revealed.t += dt;
    const { g, item, t } = revealed;
    const q = reduced ? 1 : span(t, 0.12, 1.15), k = backOut(q);
    const height = lerp(-0.2, item === prize ? 1.18 : 0.98, k) + g.h2;
    item.position.copy(g.slot.position).add(V(0, (height + (reduced ? 0 : 0.05 * Math.sin(time * 1.6))) * g.scale, 0.35 * q));
    if (!closing) item.scale.setScalar(Math.max(0.001, lerp(0.15, 1, easeOut(q)) * g.scale));
    const turns = (1 - easeOut(span(t, 0.12, 1.9))) * (item === prize ? 5 : 1) * TAU;
    item.rotation.set(0.05, (reduced ? 0 : turns + 0.38 * Math.sin(time * 1.1) * span(t, 1.6, 2.6)), item === blank ? -0.07 + 0.05 * Math.sin(time * 0.9) : 0);
    prizeGlow.position.copy(item.position).add(V(0, 0, -0.5));
    prizeGlow.material.opacity = item === prize ? 0.55 * q * (closing ? 1 - span(closing.t, 0, 0.45) : 1) : 0;
  } else prizeGlow.material.opacity = 0;

  coins.update(dt); flecks.update(dt);
  for (const q of smoke) {
    if (!q.s.visible) continue;
    q.t += dt;
    if (q.t < 0) continue;
    q.s.position.addScaledVector(q.v, dt); q.v.multiplyScalar(Math.exp(-1.6 * dt));
    q.s.scale.setScalar(0.5 + easeOut(clamp(q.t / 1.5)) * 1.5);
    q.s.material.opacity = 0.42 * span(q.t, 0, 0.1) * (1 - span(q.t, 0.2, 1.6));
    if (q.t > 1.6) q.s.visible = false;
  }
  dust.uTime.value = time;
  renderer.render(scene, camera);
}

new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
renderer.compile(scene, camera);
renderer.setAnimationLoop(frame);

canvas.addEventListener('webglcontextlost', () => window.useSimpleGifts?.());
canvas.addEventListener('webglcontextrestored', () => { stage.dataset.mode = '3d'; window.gifts3d = api; });
const api = { open };
window.gifts3d = api;
stage.dataset.mode = '3d';
