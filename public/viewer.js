// 3D-просмотрщик фигуры на Three.js: вращение, выбор вершин/середин/рёбер, сечения, отрезки.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { makeFigure, resolvePoint, edgeKey, sub1, refOnEdge } from './geometry.js';

const cssVar = (name, fallback) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
};

export class Viewer {
  constructor(container, { onPickPoint, onPickEdge, onDragPoint } = {}) {
    this.container = container;
    this.onPickPoint = onPickPoint;
    this.onPickEdge = onPickEdge;
    this.onDragPoint = onDragPoint; // (index, newRef) — если задан, выбранные точки можно тянуть по рёбрам
    this.pickHits = [];
    this.mode = 'none'; // 'none' | 'points' | 'edges'
    this.showMids = false;
    this.edgeState = new Map(); // key -> 'selected' | 'good' | 'bad' | 'hint'
    this.pickedPoints = [];

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'labels';
    container.appendChild(this.labelRenderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 16;

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2);
    dl.position.set(3, -4, 6);
    this.scene.add(dl);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.overlay = new THREE.Group();
    this.root.add(this.overlay);
    this.pickGroup = new THREE.Group();
    this.root.add(this.pickGroup);

    this.raycaster = new THREE.Raycaster();
    this._bindPointer();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
    this._loop = this._loop.bind(this);
    this._running = true;
    requestAnimationFrame(this._loop);
  }

  colors() {
    return {
      edge: cssVar('--fig-edge', '#5b6b8c'),
      face: cssVar('--accent', '#f2762e'),
      accent: cssVar('--accent', '#f2762e'),
      good: cssVar('--good', '#22a06b'),
      bad: cssVar('--bad', '#e5484d'),
      section: cssVar('--section', '#14b8a6'),
    };
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this._running = false;
    this._ro.disconnect();
    this.renderer.dispose();
    this.container.innerHTML = '';
  }

  _loop() {
    if (!this._running) return;
    requestAnimationFrame(this._loop);
    if (document.hidden) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }

  // ---------- фигура ----------
  setFigure(type, params) {
    this.fig = makeFigure(type, params);
    this._clearGroup(this.root, [this.overlay, this.pickGroup]);
    this._clearGroup(this.overlay);
    this._clearGroup(this.pickGroup);
    this.pickHits = [];
    this.edgeState.clear();
    this.pickedPoints = [];

    const verts = Object.values(this.fig.verts);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const v of verts) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], v[i]); max[i] = Math.max(max[i], v[i]); }
    const center = min.map((m, i) => (m + max[i]) / 2);
    const size = Math.max(...max.map((m, i) => m - min[i]));
    this.scale = 2.6 / size;
    this.center = center;
    this.root.scale.setScalar(this.scale);
    this.root.position.set(-center[0] * this.scale, -center[1] * this.scale, -center[2] * this.scale);
    this.unit = 1 / this.scale; // толщины в «мировых» единицах фигуры

    const c = this.colors();
    // грани
    const faceMat = new THREE.MeshBasicMaterial({ color: c.face, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false });
    for (const f of this.fig.faces) {
      const pts = f.map((n) => this.fig.verts[n]);
      this.root.add(new THREE.Mesh(fanGeometry(pts), faceMat));
    }
    // рёбра
    this.edgeMeshes = new Map();
    this.edgeHits = [];
    for (const [u, v] of this.fig.edges) {
      const key = edgeKey(u, v);
      const a = this.fig.verts[u], b = this.fig.verts[v];
      const mesh = cylinder(a, b, 0.016 * this.unit, new THREE.MeshBasicMaterial({ color: c.edge }));
      this.root.add(mesh);
      this.edgeMeshes.set(key, mesh);
      const hit = cylinder(a, b, 0.09 * this.unit, new THREE.MeshBasicMaterial({ visible: false }));
      hit.userData.edge = key;
      this.root.add(hit);
      this.edgeHits.push(hit);
    }
    // вершины и подписи
    this.pointHits = [];
    for (const [name, p] of Object.entries(this.fig.verts)) {
      this._addPointHit(name, p, true);
      const div = document.createElement('div');
      div.className = 'vlabel';
      div.textContent = sub1(name);
      const lbl = new CSS2DObject(div);
      const out = vec3(p).sub(new THREE.Vector3(...center)).normalize().multiplyScalar(0.28 * this.unit);
      lbl.position.copy(vec3(p).add(out));
      this.root.add(lbl);
    }
    for (const [u, v] of this.fig.edges) {
      this._addPointHit('mid:' + edgeKey(u, v), resolvePoint(this.fig, 'mid:' + edgeKey(u, v)), false);
    }
    this._applyModeVisibility();
    this.resetView();
  }

  _addPointHit(ref, p, isVertex) {
    const c = this.colors();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045 * this.unit, 16, 12),
      new THREE.MeshBasicMaterial({ color: isVertex ? c.edge : c.accent, transparent: true, opacity: isVertex ? 0.9 : 0.55 }));
    dot.position.copy(vec3(p));
    dot.userData = { ref, isVertex };
    this.root.add(dot);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.16 * this.unit, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(vec3(p));
    hit.userData = { ref, isVertex, dot };
    this.root.add(hit);
    this.pointHits.push(hit);
  }

  resetView() { this.setView('iso'); }

  // 'iso' — исходный вид, 'top' — сверху, 'front' — спереди
  setView(kind = 'iso') {
    // на узком экране отодвигаем камеру, чтобы фигура помещалась по ширине
    const k = Math.max(1, 0.95 / (this.camera.aspect || 1));
    const d = 9.9 * k;
    if (kind === 'top') this.camera.position.set(0, -0.02, d);
    else if (kind === 'front') this.camera.position.set(0, -d, 0.6);
    else this.camera.position.set(5.2 * k, -7.4 * k, 4.2 * k);
    this.view = kind;
    this.controls.maxDistance = 16 * k;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  setMode(mode) { this.mode = mode; this._applyModeVisibility(); }
  setShowMids(v) { this.showMids = v; this._applyModeVisibility(); }

  _applyModeVisibility() {
    if (!this.pointHits) return;
    for (const h of this.pointHits) {
      const { dot, isVertex } = h.userData;
      dot.visible = isVertex || (this.mode === 'points' && this.showMids);
    }
    this.renderer.domElement.style.cursor = this.mode === 'none' ? 'grab' : 'pointer';
  }

  // Выбранные точки: крупные оранжевые маркеры с подписями (labels[i]); их можно тянуть, если задан onDragPoint
  setPickedPoints(refs, labels = []) {
    this.pickedPoints = [...refs];
    this._clearGroup(this.pickGroup);
    this.pickHits = [];
    if (!this.fig) return;
    const c = this.colors();
    refs.forEach((ref, i) => {
      const p = resolvePoint(this.fig, ref);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.085 * this.unit, 18, 14), new THREE.MeshBasicMaterial({ color: c.accent }));
      dot.position.copy(vec3(p));
      this.pickGroup.add(dot);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.22 * this.unit, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.copy(vec3(p));
      hit.userData = { index: i, ref };
      this.pickGroup.add(hit);
      this.pickHits.push(hit);
      const name = labels[i];
      if (name && !this.fig.verts[ref]) {
        const div = document.createElement('div');
        div.className = 'vlabel vlabel-accent';
        div.textContent = sub1(name);
        const lbl = new CSS2DObject(div);
        const out = vec3(p).sub(new THREE.Vector3(...this.center)).normalize().multiplyScalar(0.3 * this.unit);
        lbl.position.copy(vec3(p).add(out));
        this.pickGroup.add(lbl);
      }
    });
    this._applyModeVisibility();
  }

  setEdgeStates(map) {
    this.edgeState = new Map(Object.entries(map || {}));
    const c = this.colors();
    for (const [key, mesh] of this.edgeMeshes) {
      const st = this.edgeState.get(key);
      const color = st === 'selected' ? c.accent : st === 'good' ? c.good : st === 'bad' ? c.bad : st === 'hint' ? c.section : c.edge;
      mesh.material.color.set(color);
      mesh.scale.set(st ? 2.2 : 1, 1, st ? 2.2 : 1);
    }
  }

  // ---------- наложения ----------
  clearOverlay() { this._clearGroup(this.overlay); }

  addPolygon(pts, color) {
    if (pts.length < 3) return;
    const c = color || this.colors().section;
    const mesh = new THREE.Mesh(fanGeometry(pts), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    this.overlay.add(mesh);
    for (let i = 0; i < pts.length; i++) {
      this.overlay.add(cylinder(pts[i], pts[(i + 1) % pts.length], 0.024 * this.unit, new THREE.MeshBasicMaterial({ color: c })));
    }
  }

  addSegment(a, b, { color, dashed = false, width = 0.022 } = {}) {
    const c = color || this.colors().accent;
    if (!dashed) {
      this.overlay.add(cylinder(a, b, width * this.unit, new THREE.MeshBasicMaterial({ color: c })));
      return;
    }
    const n = Math.max(4, Math.round(new THREE.Vector3(...a).distanceTo(new THREE.Vector3(...b)) / (0.18 * this.unit)));
    for (let i = 0; i < n; i += 2) {
      const p = lerp(a, b, i / n), q = lerp(a, b, Math.min(1, (i + 1) / n));
      this.overlay.add(cylinder(p, q, width * this.unit, new THREE.MeshBasicMaterial({ color: c })));
    }
  }

  addPoint(p, label, color, size = 0.075) {
    const c = color || this.colors().accent;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(size * this.unit, 16, 12), new THREE.MeshBasicMaterial({ color: c }));
    dot.position.copy(vec3(p));
    this.overlay.add(dot);
    if (label) {
      const div = document.createElement('div');
      div.className = 'vlabel vlabel-accent';
      div.textContent = label;
      const lbl = new CSS2DObject(div);
      lbl.position.copy(vec3(p).add(new THREE.Vector3(0, 0, 0.25 * this.unit)));
      this.overlay.add(lbl);
    }
  }

  // ---------- ввод ----------
  _bindPointer() {
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY };
      if (this.onDragPoint && this.mode === 'points' && this.pickHits.length) {
        this._setRay(e);
        const hits = this.raycaster.intersectObjects(this.pickHits, false);
        if (hits.length) {
          this.drag = { index: hits[0].object.userData.index, ref: hits[0].object.userData.ref };
          this.controls.enabled = false;
          el.setPointerCapture?.(e.pointerId);
        }
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this._setRay(e);
      const ref = this._nearestEdgeRef();
      if (ref && ref !== this.drag.ref && !this.pickedPoints.includes(ref)) {
        this.drag.ref = ref;
        this.onDragPoint(this.drag.index, ref);
      }
    });
    const end = (e) => {
      const wasDrag = this.drag;
      this.drag = null;
      this.controls.enabled = true;
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (wasDrag || moved > 6 || this.mode === 'none') return;
      this._pick(e);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => { this.drag = null; this.controls.enabled = true; down = null; });
  }

  _setRay(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  // Ближайшая к лучу точка на рёбрах фигуры → ссылка вида 'pt:A-B:0.25'
  _nearestEdgeRef() {
    const m = this.root.matrixWorld;
    let best = null;
    const onRay = new THREE.Vector3(), onSeg = new THREE.Vector3();
    for (const [u, v] of this.fig.edges) {
      const a = vec3(this.fig.verts[u]).applyMatrix4(m), b = vec3(this.fig.verts[v]).applyMatrix4(m);
      const d = this.raycaster.ray.distanceSqToSegment(a, b, onRay, onSeg);
      if (!best || d < best.d) best = { d, u, v, t: onSeg.distanceTo(a) / a.distanceTo(b) };
    }
    if (!best || best.d > 0.09) return null;
    return refOnEdge(best.u, best.v, best.t);
  }

  _pick(e) {
    this._setRay(e);
    if (this.mode === 'points') {
      const targets = this.pointHits.filter((h) => h.userData.isVertex || this.showMids);
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length) {
        // при нескольких попаданиях берём ближайшую к лучу точку
        hits.sort((a, b) => this.raycaster.ray.distanceSqToPoint(a.object.position.clone().applyMatrix4(this.root.matrixWorld))
          - this.raycaster.ray.distanceSqToPoint(b.object.position.clone().applyMatrix4(this.root.matrixWorld)));
        this.onPickPoint?.(hits[0].object.userData.ref);
      }
    } else if (this.mode === 'edges') {
      const hits = this.raycaster.intersectObjects(this.edgeHits, false);
      if (hits.length) this.onPickEdge?.(hits[0].object.userData.edge);
    }
  }

  _clearGroup(group, keep = []) {
    for (const child of [...group.children]) {
      if (keep.includes(child)) continue;
      group.remove(child);
      child.traverse?.((o) => {
        o.geometry?.dispose?.();
        if (o.element) o.element.remove();
      });
      if (child.element) child.element.remove();
    }
  }
}

// ---------- помощники ----------
function vec3(p) { return new THREE.Vector3(p[0], p[1], p[2]); }
function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

function fanGeometry(pts) {
  const pos = [];
  for (let i = 1; i < pts.length - 1; i++) pos.push(...pts[0], ...pts[i], ...pts[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function cylinder(a, b, r, mat) {
  const A = vec3(a), B = vec3(b);
  const len = A.distanceTo(B);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10, 1), mat);
  mesh.position.copy(A.clone().add(B).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}
