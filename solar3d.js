// solar3d.js — photorealistic 3D solar system view (three.js r187, vendored in ./vendor/three).
// גרוק ראשי = the Sun; the other agents are real planets/dwarf planets/moons ranked by usage share.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const host = window.GalaxyHost;
const stage = document.getElementById('stage');
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// bodies by usage rank (after the Sun)
const BODIES = [
  { key: 'jupiter', tex: 'jupiter', rings: false },
  { key: 'saturn', tex: 'saturn', rings: true },
  { key: 'neptune', tex: 'neptune' },
  { key: 'uranus', tex: 'uranus' },
  { key: 'earth', tex: 'earth_day', clouds: 'earth_clouds', night: 'earth_night' },
  { key: 'venus', tex: 'venus_atmosphere' },
  { key: 'mars', tex: 'mars' },
  { key: 'mercury', tex: 'mercury' },
  { key: 'moon', tex: 'moon' },
  { key: 'ceres', tex: 'ceres' },
  { key: 'eris', tex: 'eris' },
  { key: 'haumea', tex: 'haumea' },
  { key: 'makemake', tex: 'makemake' },
];
const SPIN = { jupiter: 0.25, saturn: 0.23, neptune: 0.16, uranus: 0.14, earth: 0.12, venus: -0.03, mars: 0.12, mercury: 0.02, moon: 0.02, ceres: 0.1, eris: 0.05, haumea: 0.3, makemake: 0.04 };
const TILT = { jupiter: 0.05, saturn: 0.47, neptune: 0.49, uranus: 1.71, earth: 0.41, venus: 3.09, mars: 0.44, mercury: 0.001, moon: 0.12, ceres: 0.07, eris: 0.5, haumea: 0.3, makemake: 0.5 };

function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
}

function fallback(msg) {
  const img = document.createElement('img');
  img.src = './assets/solar-fallback.jpg';
  img.alt = 'מערכת השמש של הסוכנים (תמונה סטטית)';
  img.className = 'solar-fallback';
  stage.appendChild(img);
  const old = document.getElementById('solar'); if (old) old.style.display = 'none';
  console.warn('solar3d fallback:', msg);
}

if (!host) { /* app.js missing */ }
else if (!webglAvailable()) fallback('no WebGL');
else start().catch((e) => { console.error(e); fallback(String(e)); });

async function start() {
  const oldCanvas = document.getElementById('solar');
  if (oldCanvas) oldCanvas.remove();
  const legend = document.getElementById('legend'); if (legend) legend.remove();

  const isSmall = () => stage.clientWidth < 700;
  const lowRes = isSmall() || (navigator.deviceMemory && navigator.deviceMemory <= 2);
  const texDir = lowRes ? './assets/textures/1k/' : './assets/textures/2k/';

  const renderer = new THREE.WebGLRenderer({ antialias: !lowRes, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.id = 'solar3d';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'מערכת שמש תלת־ממדית של הסוכנים');
  stage.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'solar-labels';
  stage.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 4000);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 18;
  controls.maxDistance = 220;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = Math.PI * 0.5 - 0.04;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.06;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.8;
  let userActive = false, idleTimer = 0;
  controls.addEventListener('start', () => { userActive = true; controls.autoRotate = false; clearTimeout(idleTimer); });
  controls.addEventListener('end', () => { idleTimer = setTimeout(() => { userActive = false; if (!reduceMotion) controls.autoRotate = true; }, 6000); });

  // background: milky way skybox (equirectangular)
  const loader = new THREE.TextureLoader();
  const loadTex = (name, srgb = true) => new Promise((res, rej) => loader.load(texDir + name + (name === 'saturn_ring' ? '.png' : '.jpg'), (t) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); res(t); }, undefined, rej));

  const names = ['sun', 'jupiter', 'saturn', 'saturn_ring', 'neptune', 'uranus', 'earth_day', 'earth_clouds', 'earth_night', 'venus_atmosphere', 'mars', 'mercury', 'moon', 'ceres', 'eris', 'haumea', 'makemake', 'stars'];
  const T = {};
  await Promise.all(names.map(async (n) => { T[n] = await loadTex(n, n !== 'saturn_ring'); }));
  T.stars.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = T.stars;
  scene.backgroundIntensity = 2.4;

  // lights: the Sun is a point light; a faint ambient keeps night sides barely readable
  const sunLight = new THREE.PointLight(0xfff4e6, 4.2, 0, 0);
  sunLight.decay = 0;
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x3a4468, 0.22));
  scene.add(new THREE.HemisphereLight(0x8f9cc8, 0x1a1a2a, 0.28));

  // sun
  const SUN_R = 5.6;
  const ORBIT_START = 15.5, ORBIT_STEP = 4.3, ORBIT_STEP_C = 4.1;
  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 64, 48), new THREE.MeshBasicMaterial({ map: T.sun, color: new THREE.Color(1.6, 1.45, 1.2) }));
  scene.add(sunMesh);
  // corona sprite
  const coronaTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,236,190,1)');
    grd.addColorStop(0.22, 'rgba(255,196,110,0.75)');
    grd.addColorStop(0.45, 'rgba(255,140,50,0.22)');
    grd.addColorStop(0.75, 'rgba(255,110,30,0.05)');
    grd.addColorStop(1, 'rgba(255,100,20,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: coronaTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
  corona.scale.set(SUN_R * 4.2, SUN_R * 4.2, 1);
  scene.add(corona);

  // postprocessing: bloom for the sun
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- bodies ----------
  const START_ANGLES = [-125, -62, 180, -25, 214, 8, -98, 142, -40, 192, -150, 30, 160].map((d) => d * Math.PI / 180);
  const planets = []; // {agent, body, group, mesh, orbitR, angle, speed, label, radius}
  const orbitLines = [];
  let mappingKey = '';

  function earthMaterial() {
    const m = new THREE.MeshPhongMaterial({ map: T.earth_day, specular: new THREE.Color(0x222222), shininess: 12 });
    if (T.earth_night) {
      m.onBeforeCompile = (shader) => {
        shader.uniforms.nightMap = { value: T.earth_night };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D nightMap;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{\n  float ndl = dot(normalize(vNormal), normalize(vViewPosition - vViewPosition + vec3(0.0)));\n}');
      };
    }
    return m;
  }

  // Earth with night lights: custom mix using light direction in view space
  function makeEarth() {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        dayMap: { value: T.earth_day },
        nightMap: { value: T.earth_night },
        sunDirView: { value: new THREE.Vector3() },
      },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'uniform sampler2D dayMap; uniform sampler2D nightMap; uniform vec3 sunDirView;',
        'varying vec2 vUv; varying vec3 vN;',
        'vec3 toLinear(vec3 c){ return pow(c, vec3(2.2)); }',
        'void main(){',
        '  vec3 n = normalize(vN);',
        '  float d = dot(n, normalize(sunDirView));',
        '  float day = smoothstep(-0.12, 0.22, d);',
        '  vec3 dayC = toLinear(texture2D(dayMap, vUv).rgb) * (0.04 + 0.96 * max(d, 0.0));',
        '  vec3 nightC = toLinear(texture2D(nightMap, vUv).rgb) * 1.2 + toLinear(texture2D(dayMap, vUv).rgb) * 0.5;',
        '  gl_FragColor = vec4(mix(nightC, dayC, day), 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
    });
    return mat;
  }

  function makeClouds() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { cloudMap: { value: T.earth_clouds }, sunDirView: { value: new THREE.Vector3() } },
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'uniform sampler2D cloudMap; uniform vec3 sunDirView;',
        'varying vec2 vUv; varying vec3 vN;',
        'void main(){',
        '  float c = texture2D(cloudMap, vUv).r;',
        '  float d = dot(normalize(vN), normalize(sunDirView));',
        '  float lit = smoothstep(-0.2, 0.25, d);',
        '  gl_FragColor = vec4(vec3(pow(c, 2.2)) * lit, c * 0.9);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
    });
    return mat;
  }

  function makeRing(inner, outer) {
    const geo = new THREE.RingGeometry(inner, outer, 180, 1);
    // remap UVs so u runs along the radius (ring texture is a radial strip)
    const pos = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5);
    }
    const mat = new THREE.MeshBasicMaterial({ map: T.saturn_ring, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  function makeOrbit(r) {
    const pts = [];
    for (let i = 0; i <= 256; i++) { const a = (i / 256) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color: 0xa8b4d8, transparent: true, opacity: 0.16, depthWrite: false });
    return new THREE.Line(g, m);
  }

  function clearBodies() {
    planets.forEach((p) => { scene.remove(p.group); if (p.label) p.label.element.remove(); });
    orbitLines.forEach((l) => { scene.remove(l); l.geometry.dispose(); });
    planets.length = 0; orbitLines.length = 0;
  }

  function labelText(a) { return host.shareText(a); }

  function build() {
    const data = host.getData(); if (!data) return;
    clearBodies();
    const sunAgent = data.agents.find((a) => a.k === 'main');
    sunMesh.userData.agentId = sunAgent ? sunAgent.id : null;
    if (sunAgent && !sunLabel) {
      sunLabel = makeLabel(sunAgent, true);
      sunLabel.center.set(0.5, 0);
      sunLabel.position.set(0, 0, SUN_R + 1.0);
      scene.add(sunLabel);
    }
    const others = data.agents.filter((a) => a.k !== 'main');
    // angles: 0 = +x, PI/2 = toward camera (+z), -PI/2 = far side
    const dg = Math.PI / 180;
    // rank by usage share desc, stable by dashboard order for ties
    const uOrder = ((data.usage && data.usage.agents) || []).map((x) => x.name);
    const uIdx = (a) => { const k = uOrder.indexOf(a.name); return k < 0 ? 999 : k; };
    const ranked = others.map((a, i) => ({ a, i, s: host.shareOf(a) })).sort((p, q) => q.s - p.s || uIdx(p.a) - uIdx(q.a) || p.i - q.i);
    const compact = stage.clientWidth < 640;
    ranked.forEach((rk, idx) => {
      const body = BODIES[idx] || BODIES[BODIES.length - 1];
      const share = rk.s;
      let radius = 1.75 + 4.3 * Math.sqrt(Math.min(share, 50) / 41);
      if (share === 0) radius = 1.6;
      const orbitR = ORBIT_START + idx * (compact ? ORBIT_STEP_C : ORBIT_STEP);
      const group = new THREE.Group();
      const tilt = new THREE.Group();
      tilt.rotation.z = TILT[body.key] || 0;
      group.add(tilt);
      let mesh;
      if (body.key === 'earth') {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.MeshStandardMaterial({ map: T.earth_day, roughness: 0.85, metalness: 0, emissive: new THREE.Color(0xffffff), emissiveMap: T.earth_day, emissiveIntensity: 0.16 }));
        const clouds = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.018, 64, 48), makeClouds());
        clouds.userData.agentId = rk.a.id;
        tilt.add(clouds);
        group.userData.clouds = clouds;
      } else {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.MeshStandardMaterial({ map: T[body.tex], roughness: 0.92, metalness: 0, emissive: new THREE.Color(0xffffff), emissiveMap: T[body.tex], emissiveIntensity: 0.07 }));
      }
      mesh.userData.agentId = rk.a.id;
      tilt.add(mesh);
      if (body.rings) {
        const ring = makeRing(radius * 1.25, radius * 2.35);
        ring.userData.agentId = rk.a.id;
        tilt.add(ring);
      }
      const angle = START_ANGLES[idx] !== undefined ? START_ANGLES[idx] : (idx * 2.39996);
      group.position.set(Math.cos(angle) * orbitR, 0, Math.sin(angle) * orbitR);
      scene.add(group);
      const orbit = makeOrbit(orbitR);
      scene.add(orbit); orbitLines.push(orbit);
      const label = makeLabel(rk.a, false);
      label.position.set(0, 0, 0);
      group.add(label);
      planets.push({ agent: rk.a, body, group, mesh, orbitR, angle, speed: (2 * Math.PI) / (900 + idx * 160), label, radius, share });
    });
  }
  let sunLabel = null;

  function makeLabel(a, isSun) {
    const div = document.createElement('div');
    div.className = 'p-label' + (isSun ? ' sun' : '');
    div.dir = 'rtl';
    const n = document.createElement('span'); n.className = 'p-name'; n.textContent = a.name; // full name; shortened on small screens below
    const inner = document.createElement('div'); inner.className = 'p-inner';
    inner.appendChild(n);
    { const s2 = document.createElement('span'); s2.className = 'p-short'; s2.textContent = a.short || a.name; div.appendChild(s2); }
    const s = document.createElement('span'); s.className = 'p-share'; s.dir = 'ltr'; s.textContent = host.shareText(a);
    inner.appendChild(s);
    div.appendChild(inner);
    const obj = new CSS2DObject(div);
    obj.center.set(0.5, 1); // anchor the label's bottom at its point, so it floats above the body
    obj.userData.agentId = a.id;
    return obj;
  }

  // ---------- sizing / camera ----------
  let W = 0, H = 0;
  function resize() {
    const w = stage.clientWidth;
    const compact = w < 640;
    const h = compact ? Math.round(Math.min(640, Math.max(460, w * 1.25))) : Math.round(Math.min(720, Math.max(540, w * 0.6)));
    if (w === W && h === H) return false;
    const first = W === 0;
    W = w; H = h;
    renderer.setSize(W, H, false);
    renderer.domElement.style.width = W + 'px'; renderer.domElement.style.height = H + 'px';
    composer.setSize(W, H);
    labelRenderer.setSize(W, H);
    camera.aspect = W / H;
    // fit outer orbit
    const outer = ORBIT_START + 12 * (compact ? ORBIT_STEP_C : ORBIT_STEP);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = (outer * 1.08) / Math.tan(Math.min(vfov, hfov) / 2);
    camera.fov = compact ? 48 : 42;
    camera.updateProjectionMatrix();
    if (first || !userActive) {
      const d2 = (outer * 1.0) / Math.tan(Math.min(vfov, hfov) / 2) * (compact ? 1.06 : 0.78);
      if (compact) camera.position.set(0, d2 * 0.80, d2 * 0.60);
      else camera.position.set(0, d2 * 0.62, d2 * 0.78);
      controls.target.set(0, 0, 0);
    }
    controls.maxDistance = dist * 1.6;
    return true;
  }

  // ---------- interaction ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down = null;
  function pick(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const objs = [sunMesh];
    planets.forEach((p) => { objs.push(p.mesh); p.group.traverse((o) => { if (o.isMesh && o !== p.mesh) objs.push(o); }); });
    const hits = raycaster.intersectObjects(objs, false);
    if (hits.length) return hits[0].object.userData.agentId || null;
    // generous pick for small bodies: nearest projected center within 18px
    let best = null, bd = 20;
    const cand = planets.map((p) => ({ id: p.agent.id, obj: p.group, r: p.radius })).concat([{ id: sunMesh.userData.agentId, obj: sunMesh, r: SUN_R }]);
    cand.forEach((c) => {
      const v = new THREE.Vector3(); c.obj.getWorldPosition(v); v.project(camera);
      const sx = (v.x + 1) / 2 * rect.width, sy = (1 - v.y) / 2 * rect.height;
      const d = Math.hypot(sx - (ev.clientX - rect.left), sy - (ev.clientY - rect.top));
      if (d < bd) { bd = d; best = c.id; }
    });
    return best;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, Date.now()]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]);
    down = null;
    if (moved > 8) return;
    host.select(pick(e));
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const id = pick(e);
    renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
    host.hover(id);
  });
  renderer.domElement.addEventListener('pointerleave', () => host.hover(null));

  // ---------- animation ----------
  const clock = new THREE.Timer();
  let running = false, simT = 0;
  const sunDirView = new THREE.Vector3();
  function update(dt) {
    if (!reduceMotion) simT += dt;
    sunMesh.rotation.y += reduceMotion ? 0 : dt * 0.02;
    planets.forEach((p) => {
      p.angle += reduceMotion ? 0 : dt * p.speed;
      p.group.position.set(Math.cos(p.angle) * p.orbitR, 0, Math.sin(p.angle) * p.orbitR);
      if (!reduceMotion) {
        p.mesh.rotation.y += dt * (SPIN[p.body.key] || 0.1);
        if (p.group.userData.clouds) p.group.userData.clouds.rotation.y += dt * 0.15;
      }
    });
    controls.update();
    { const upL = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      planets.forEach((p) => { const k = p.radius * (p.body.rings ? 1.75 : 1.12) + 0.35; p.label.position.copy(upL).multiplyScalar(k); }); }
    if (sunLabel) { const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1); sunLabel.position.copy(up).multiplyScalar(-(SUN_R + 0.9)); }
    // sun direction in view space for earth shaders
    const sunView = new THREE.Vector3(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
    planets.forEach((p) => {
      if (p.body.key !== 'earth') return;
      const pos = new THREE.Vector3(); p.group.getWorldPosition(pos); pos.applyMatrix4(camera.matrixWorldInverse);
      sunDirView.copy(sunView).sub(pos).normalize();
      if (p.mesh.material.uniforms && p.mesh.material.uniforms.sunDirView) p.mesh.material.uniforms.sunDirView.value.copy(sunDirView);
      if (p.group.userData.clouds) p.group.userData.clouds.material.uniforms.sunDirView.value.copy(sunDirView);
    });
    updateLabels();
    composer.render();
    labelRenderer.render(scene, camera);
    separateLabels();
  }
  // push overlapping labels apart vertically (screen space), keeping them near their body
  function separateLabels() {
    const sr = stage.getBoundingClientRect();
    const items = [];
    const els = [sunLabel].concat(planets.map((p) => p.label)).filter(Boolean);
    els.forEach((l) => {
      const inner = l.element.querySelector('.p-inner') || l.element.firstChild;
      inner.style.transform = 'translateY(0px)';
    });
    els.forEach((l) => {
      const inner = l.element.querySelector('.p-inner') || l.element.firstChild;
      const r = inner.getBoundingClientRect();
      if (r.width === 0) return;
      items.push({ inner, x1: r.left, x2: r.right, y1: r.top, y2: r.bottom, dy: 0, fixed: l === sunLabel });
    });
    for (let iter = 0; iter < 6; iter++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
        if (ox > 2 && oy > 0) {
          const push = oy + 2;
          const aUp = (a.y1 + a.y2) <= (b.y1 + b.y2);
          const top = aUp ? a : b, bot = aUp ? b : a;
          if (top.fixed) { bot.y1 += push; bot.y2 += push; bot.dy += push; }
          else if (bot.fixed) { top.y1 -= push; top.y2 -= push; top.dy -= push; }
          else { top.y1 -= push / 2; top.y2 -= push / 2; top.dy -= push / 2; bot.y1 += push / 2; bot.y2 += push / 2; bot.dy += push / 2; }
          moved = true;
        }
      }
      if (!moved) break;
    }
    items.forEach((it) => {
      let dx = 0;
      if (it.x1 < sr.left + 4) dx = sr.left + 4 - it.x1;
      else if (it.x2 > sr.right - 4) dx = sr.right - 4 - it.x2;
      it.inner.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + it.dy.toFixed(1) + 'px)';
    });
  }

  function updateLabels() {
    const sel = host.getSelected(), hov = host.getHovered();
    const camDist = camera.position.distanceTo(controls.target);
    const all = planets.map((p) => ({ label: p.label, id: p.agent.id, a: p.agent, obj: p.group })).concat(sunLabel ? [{ label: sunLabel, id: sunMesh.userData.agentId, a: null, obj: sunMesh }] : []);
    all.forEach((l) => {
      const elx = l.label.element;
      const wp = new THREE.Vector3(); l.obj.getWorldPosition(wp);
      const d = camera.position.distanceTo(wp);
      let op = THREE.MathUtils.clamp(1.35 - (d / camDist) * 0.45, 0.35, 1);
      const agent = host.getAgent(l.id);
      if (agent && !host.matches(agent)) op *= 0.2;
      if (sel && sel !== l.id) op *= 0.55;
      elx.style.opacity = op.toFixed(2);
      elx.classList.toggle('sel', sel === l.id || hov === l.id);
      const share = elx.querySelector('.p-share');
      if (share && agent) share.textContent = host.shareText(agent);
    });
  }
  function loop() {
    if (!running) return;
    const dt = Math.min(0.05, (clock.update(), clock.getDelta()));
    if (!document.hidden) update(dt);
    requestAnimationFrame(loop);
  }
  function requestRender() { if (reduceMotion) { update(0); } }

  function refresh() {
    if (!host.getData()) return;
    resize();
    const data = host.getData();
    const key = data.agents.map((a) => a.id + ':' + host.shareOf(a)).join('|') + '|' + (stage.clientWidth < 640);
    if (key !== mappingKey) { mappingKey = key; build(); }
    update(0);
  }


  window.GalaxySolar = { refresh, requestRender };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (resize()) { mappingKey = ''; refresh(); } }).observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) (clock.update(), clock.getDelta()); });
  refresh();
  running = true;
  if (reduceMotion) { running = false; update(0); /* re-render on interaction */ 
    controls.addEventListener('change', () => update(0));
  } else loop();
  stage.classList.add('solar-ready');
  window.dispatchEvent(new Event('galaxy-solar-ready'));
}
