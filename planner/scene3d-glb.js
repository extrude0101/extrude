/* ==========================================================================
   EXTRUDE — Real-Time WebGL / Three.js PBR 3D Viewer (100% Local & Offline)
   Loads curated CC0 Kenney Furniture Kit .glb models on demand from
   ../assets/kenney-furniture/, normalizes origin/axes, and scales EVERY mesh
   to the item's exact canonical millimeter dimensions (w × d × h).
   Zero CDN/hotlinking. Falls back cleanly to Canvas2D if WebGL unavailable.
   ========================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from './vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from './vendor/three/examples/jsm/controls/OrbitControls.js';

const loader = new GLTFLoader();
const modelCache = new Map();   // path -> Promise<THREE.Group>

let renderer = null;
let scene = null;
let camera = null;
let controls = null;
let rootGroup = null;
let canvasEl = null;
let lastSig = '';
let rafId = null;
let active = false;
let sunLight = null;
let hemiLight = null;
let loadedCount = 0;

function getBounds(plan) {
  const pts = [];
  (plan.walls || []).forEach((w) => pts.push([w.x1, w.y1], [w.x2, w.y2]));
  (plan.items || []).forEach((i) => pts.push([i.x, i.y], [i.x + i.w, i.y + i.d]));
  if (!pts.length) return { minX: 0, minY: 0, maxX: 6000, maxY: 4500, w: 6000, h: 4500, cx: 3000, cy: 2250 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: Math.max(1000, maxX - minX), h: Math.max(1000, maxY - minY), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function kelvinToHex(k) {
  if (k >= 4800) return 0xdceaff;
  if (k >= 3800) return 0xf8f0de;
  if (k >= 2900) return 0xf5d6a6;
  return 0xf4bc7e;
}

function init(el) {
  if (renderer) return true;
  canvasEl = el;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    console.warn('[EXTRUDE GLB3D] WebGL unavailable, keeping Canvas2D 3D:', err);
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141315);
  scene.fog = new THREE.Fog(0x141315, 22, 48);

  camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  camera.position.set(7.5, 6.8, 9.2);

  controls = new OrbitControls(camera, el);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 2.0;
  controls.maxDistance = 32;
  controls.target.set(0, 0.8, 0);

  // Studio architectural lighting
  hemiLight = new THREE.HemisphereLight(0xf6f0ea, 0x2b2629, 0.92);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
  sunLight.position.set(9, 14, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 42;
  const sc = 11;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const rim = new THREE.DirectionalLight(0xbc7183, 0.35);
  rim.position.set(-10, 6, -8);
  scene.add(rim);

  rootGroup = new THREE.Group();
  scene.add(rootGroup);
  return true;
}

function loadModel(path) {
  if (!modelCache.has(path)) {
    modelCache.set(path, new Promise((resolve, reject) => {
      loader.load(path, (gltf) => resolve(gltf.scene), undefined, (err) => reject(err));
    }));
  }
  return modelCache.get(path);
}

function clearGroup(grp) {
  while (grp.children.length) {
    const ch = grp.children.pop();
    grp.remove(ch);
  }
}

function addWallBox(parent, cx, cz, y0, y1, len, thick, yaw, mat) {
  const h = Math.max(0.02, y1 - y0);
  const geo = new THREE.BoxGeometry(len, h, thick);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(cx, y0 + h * 0.5, cz);
  m.rotation.y = -yaw;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
}

function buildFloorMesh(floorData, bounds, yBase, ceilingMm, wallMat, floorMat, glassMat, isGhostTop, eveningMood) {
  const fGroup = new THREE.Group();
  fGroup.position.y = yBase;
  const chM = (ceilingMm || 2700) * 0.001;
  const fw = bounds.w * 0.001 + 0.32;
  const fd = bounds.h * 0.001 + 0.32;

  // Floor slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.14, fd), floorMat);
  slab.position.set(0, -0.07, 0);
  slab.receiveShadow = true;
  fGroup.add(slab);

  // Subtle architectural drafting grid underneath
  if (yBase === 0) {
    const grid = new THREE.GridHelper(32, 32, 0x3b3538, 0x242123);
    grid.position.y = -0.145;
    fGroup.add(grid);
  }

  // Walls with TRUE window & door cutouts (sill + header + solid piers)
  const opsByWall = new Map();
  for (const op of floorData.openings || []) {
    if (!opsByWall.has(op.wallId)) opsByWall.set(op.wallId, []);
    opsByWall.get(op.wallId).push(op);
  }

  for (const w of floorData.walls || []) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const lenMm = Math.hypot(dx, dy);
    if (lenMm < 50) continue;
    const yaw = Math.atan2(dy, dx);
    const tM = Math.max(0.1, (w.t || 160) * 0.001);
    const ops = (opsByWall.get(w.id) || []).sort((a, b) => a.tPos - b.tPos);
    // Keep front-facing exterior wall slightly cut down for crisp doll-house visibility
    const isFront = w.isExterior && Math.abs(dy) < 200 && ((w.y1 + w.y2) * 0.5 > bounds.maxY - 260);
    const effCh = isFront && !isGhostTop ? Math.min(chM, 0.92) : chM;

    const pt = (t) => [
      ((w.x1 + dx * t) - bounds.cx) * 0.001,
      ((w.y1 + dy * t) - bounds.cy) * 0.001
    ];

    let cursor = 0;
    for (const op of ops) {
      const halfT = (op.width * 0.5) / lenMm;
      const t0 = Math.max(cursor, op.tPos - halfT);
      const t1 = Math.min(1, op.tPos + halfT);
      if (t0 > cursor + 0.01) {
        const [cx, cz] = pt((cursor + t0) * 0.5);
        addWallBox(fGroup, cx, cz, 0, effCh, (t0 - cursor) * lenMm * 0.001, tM, yaw, wallMat);
      }
      const [ocx, ocz] = pt((t0 + t1) * 0.5);
      const opLenM = (t1 - t0) * lenMm * 0.001;
      const sillM = Math.min(effCh, (op.sill || 0) * 0.001);
      const headM = Math.min(effCh, ((op.sill || 0) + (op.height || 2060)) * 0.001);
      if (sillM > 0.04) addWallBox(fGroup, ocx, ocz, 0, sillM, opLenM, tM, yaw, wallMat);
      if (headM < effCh - 0.04) addWallBox(fGroup, ocx, ocz, headM, effCh, opLenM, tM, yaw, wallMat);
      if (op.type === 'window' && headM > sillM + 0.1) {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(opLenM, headM - sillM, 0.025), glassMat);
        pane.position.set(ocx, sillM + (headM - sillM) * 0.5, ocz);
        pane.rotation.y = -yaw;
        fGroup.add(pane);
      }
      cursor = Math.max(cursor, t1);
    }
    if (cursor < 0.99) {
      const [cx, cz] = pt((cursor + 1) * 0.5);
      addWallBox(fGroup, cx, cz, 0, effCh, (1 - cursor) * lenMm * 0.001, tM, yaw, wallMat);
    }
  }

  // Real CC0 Kenney .glb furniture models (scaled to EXACT item mm dimensions!)
  const catalog = window.EXTRUDE_CATALOG;
  const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x8f837f, roughness: 0.65, metalness: 0.05 });
  const wineMat = new THREE.MeshStandardMaterial({ color: 0xa3556a, roughness: 0.6, metalness: 0.05 });

  for (const it of floorData.items || []) {
    if (it.hidden) continue;
    const cx = (it.x + it.w * 0.5 - bounds.cx) * 0.001;
    const cz = (it.y + it.d * 0.5 - bounds.cy) * 0.001;
    const wM = Math.max(0.08, it.w * 0.001);
    const dM = Math.max(0.08, it.d * 0.001);
    const hM = Math.max(0.02, (it.h || 500) * 0.001);
    const rotRad = -((it.rot || 0) * Math.PI) / 180;

    // Live PointLight for turned-on lighting fixtures!
    if ((it.isLight || /^light/.test(it.type)) && it.lightOn !== false && eveningMood) {
      const pl = new THREE.PointLight(kelvinToHex(it.kelvin || 2900), (it.intensity ?? 0.85) * 4.5, (it.spreadMm || 2200) * 0.0022);
      pl.position.set(cx, Math.min(chM - 0.15, hM + 0.55), cz);
      fGroup.add(pl);
    }

    const catEntry = catalog && (catalog.getItemById(it.catalogId) || catalog.ITEMS.find((x) => x.type === it.type));
    const modelPath = catEntry && catEntry.modelPath;

    if (modelPath) {
      const holder = new THREE.Group();
      holder.position.set(cx, it.type === 'light-ceiling' ? chM - hM : (it.z || 0) * 0.001, cz);
      holder.rotation.y = rotRad;
      fGroup.add(holder);

      loadModel(modelPath).then((proto) => {
        const clone = proto.clone(true);
        clone.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = it.type !== 'rug';
            node.receiveShadow = true;
            if (node.material) {
              node.material = node.material.clone();
              // Subtle studio warmth so Kenney CC0 models blend into EXTRUDE palette
              node.material.roughness = Math.max(0.55, node.material.roughness ?? 0.72);
            }
          }
        });
        // Normalize bottom-center origin & scale EXACTLY to canonical mm dims
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        clone.position.set(-center.x, -box.min.y, -center.z);
        const inner = new THREE.Group();
        inner.add(clone);
        const sx = size.x > 0.001 ? wM / size.x : 1;
        const sy = size.y > 0.001 ? hM / size.y : 1;
        const sz = size.z > 0.001 ? dM / size.z : 1;
        inner.scale.set(it.mirror ? -sx : sx, sy, sz);
        holder.add(inner);
        loadedCount++;
      }).catch(() => {
        // Honest geometric fallback if a single GLB fails to load
        const fb = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, dM), it.type === 'sofa' ? wineMat : fallbackMat);
        fb.position.y = hM * 0.5;
        fb.castShadow = true;
        fb.receiveShadow = true;
        holder.add(fb);
      });
    } else {
      // Honest procedural box/stair fallback for items without GLB
      const fb = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, dM), it.type === 'rug' ? wineMat : fallbackMat);
      fb.position.set(cx, hM * 0.5, cz);
      fb.rotation.y = rotRad;
      fb.castShadow = it.type !== 'rug';
      fb.receiveShadow = true;
      fGroup.add(fb);
    }
  }

  return fGroup;
}

function syncPlan(plan, opts = {}) {
  if (!scene || !rootGroup) return;
  const light = Boolean(opts.lightPaper);
  const evening = Boolean(opts.eveningMood);
  const stack = Boolean(opts.stackFloors);

  const sig = JSON.stringify({
    light, evening, stack,
    ch: plan.ceilingHeight,
    fi: plan.activeFloorIdx,
    fl: (plan.floors || []).map((f) => ({ w: (f.walls || []).length, i: (f.items || []).length })),
    w: (plan.walls || []).map((w) => [w.x1, w.y1, w.x2, w.y2, w.t]),
    o: (plan.openings || []).map((o) => [o.wallId, o.type, o.tPos, o.width, o.sill, o.height]),
    i: (plan.items || []).map((i) => [i.id, i.x, i.y, i.w, i.d, i.h, i.rot, i.mirror, i.hidden, i.lightOn])
  });
  if (sig === lastSig) return;
  lastSig = sig;
  loadedCount = 0;

  // Mood lighting
  const bgHex = light ? 0xf4f0ec : (evening ? 0x100e11 : 0x141315);
  scene.background.setHex(bgHex);
  scene.fog.color.setHex(bgHex);
  hemiLight.intensity = evening ? 0.38 : (light ? 1.05 : 0.92);
  sunLight.intensity = evening ? 0.42 : (light ? 1.5 : 1.85);

  const wallMat = new THREE.MeshStandardMaterial({
    color: light ? 0xe7e1da : 0xded7d1,
    roughness: 0.88,
    metalness: 0.02
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: light ? 0xd9d1c7 : 0x262225,
    roughness: 0.92,
    metalness: 0.04
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xa8cce8,
    roughness: 0.08,
    metalness: 0.0,
    transparent: true,
    opacity: 0.28
  });

  clearGroup(rootGroup);
  const b = getBounds(plan);
  const chM = (plan.ceilingHeight || 2700) * 0.001;

  if (stack && Array.isArray(plan.floors) && plan.floors.length > 1) {
    plan.floors.forEach((fl, idx) => {
      const fData = idx === plan.activeFloorIdx ? plan : fl;
      rootGroup.add(buildFloorMesh(fData, b, idx * chM, plan.ceilingHeight, wallMat, floorMat, glassMat, idx > 0, evening));
    });
  } else {
    rootGroup.add(buildFloorMesh(plan, b, 0, plan.ceilingHeight, wallMat, floorMat, glassMat, false, evening));
  }
}

function resize() {
  if (!renderer || !canvasEl || !camera) return;
  const parent = canvasEl.parentElement;
  const w = parent ? parent.clientWidth : window.innerWidth;
  const h = parent ? parent.clientHeight : window.innerHeight;
  if (w <= 0 || h <= 0) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function tick() {
  if (!active || !renderer) { rafId = null; return; }
  controls && controls.update();
  renderer.render(scene, camera);
  rafId = requestAnimationFrame(tick);
}

function setPreset(name) {
  if (!camera || !controls) return;
  if (name === 'top') { camera.position.set(0.01, 14, 0.01); controls.target.set(0, 0, 0); }
  else if (name === 'axon' || name === 'reset') { camera.position.set(7.8, 7.0, 9.2); controls.target.set(0, 0.8, 0); }
  else if (name === 'room') { camera.position.set(4.5, 4.2, 5.4); controls.target.set(-0.5, 0.7, 0); }
  else if (name === 'eye') { camera.position.set(-2.6, 1.65, 1.6); controls.target.set(1.8, 1.35, -0.8); }
  controls.update();
}

function show(el, plan, opts) {
  if (!init(el)) return false;
  el.hidden = false;
  active = true;
  resize();
  syncPlan(plan, opts);
  if (!rafId) tick();
  return true;
}

function hide() {
  active = false;
  if (canvasEl) canvasEl.hidden = true;
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
}

window.EXTRUDE_GLB3D = {
  show,
  hide,
  syncPlan,
  resize,
  setPreset,
  getLoadedCount: () => loadedCount,
  isAvailable: () => true
};
