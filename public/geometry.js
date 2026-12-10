// Геометрия: фигуры, точки, сечения, измерения. Координаты математические, ось z вверх.

export const vec = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};

const EPS = 1e-7;
const S3 = Math.sqrt(3);

export const FIGURES = {
  cube: { name: 'Куб', params: { a: 4 }, labels: { a: 'Ребро' } },
  box: { name: 'Параллелепипед', params: { a: 3, b: 4, c: 5 }, labels: { a: 'AB', b: 'AD', c: 'AA₁' } },
  prism3: { name: 'Призма', params: { a: 4, h: 5 }, labels: { a: 'Сторона основания', h: 'Высота' } },
  pyramid4: { name: 'Пирамида SABCD', params: { a: 4, h: 4 }, labels: { a: 'Сторона основания', h: 'Высота' } },
  pyramid3: { name: 'Пирамида SABC', params: { a: 4, h: 4 }, labels: { a: 'Сторона основания', h: 'Высота' } },
};

// Возвращает { type, verts: {имя: [x,y,z]}, edges: [[u,v]], faces: [[...имена]] }
export function makeFigure(type, params = {}) {
  const p = { ...FIGURES[type].params, ...params };
  let verts, edges, faces;
  if (type === 'cube' || type === 'box') {
    const a = p.a, b = type === 'cube' ? p.a : p.b, c = type === 'cube' ? p.a : p.c;
    verts = {
      A: [0, 0, 0], B: [a, 0, 0], C: [a, b, 0], D: [0, b, 0],
      A1: [0, 0, c], B1: [a, 0, c], C1: [a, b, c], D1: [0, b, c],
    };
    edges = [['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'A'], ['A1', 'B1'], ['B1', 'C1'], ['C1', 'D1'], ['D1', 'A1'],
      ['A', 'A1'], ['B', 'B1'], ['C', 'C1'], ['D', 'D1']];
    faces = [['A', 'B', 'C', 'D'], ['A1', 'B1', 'C1', 'D1'], ['A', 'B', 'B1', 'A1'], ['B', 'C', 'C1', 'B1'],
      ['C', 'D', 'D1', 'C1'], ['D', 'A', 'A1', 'D1']];
  } else if (type === 'prism3') {
    const { a, h } = p;
    verts = { A: [0, 0, 0], B: [a, 0, 0], C: [a / 2, a * S3 / 2, 0], A1: [0, 0, h], B1: [a, 0, h], C1: [a / 2, a * S3 / 2, h] };
    edges = [['A', 'B'], ['B', 'C'], ['C', 'A'], ['A1', 'B1'], ['B1', 'C1'], ['C1', 'A1'], ['A', 'A1'], ['B', 'B1'], ['C', 'C1']];
    faces = [['A', 'B', 'C'], ['A1', 'B1', 'C1'], ['A', 'B', 'B1', 'A1'], ['B', 'C', 'C1', 'B1'], ['C', 'A', 'A1', 'C1']];
  } else if (type === 'pyramid4') {
    const { a, h } = p;
    verts = { A: [0, 0, 0], B: [a, 0, 0], C: [a, a, 0], D: [0, a, 0], S: [a / 2, a / 2, h] };
    edges = [['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'A'], ['S', 'A'], ['S', 'B'], ['S', 'C'], ['S', 'D']];
    faces = [['A', 'B', 'C', 'D'], ['S', 'A', 'B'], ['S', 'B', 'C'], ['S', 'C', 'D'], ['S', 'D', 'A']];
  } else if (type === 'pyramid3') {
    const { a, h } = p;
    verts = { A: [0, 0, 0], B: [a, 0, 0], C: [a / 2, a * S3 / 2, 0], S: [a / 2, a * S3 / 6, h] };
    edges = [['A', 'B'], ['B', 'C'], ['C', 'A'], ['S', 'A'], ['S', 'B'], ['S', 'C']];
    faces = [['A', 'B', 'C'], ['S', 'A', 'B'], ['S', 'B', 'C'], ['S', 'C', 'A']];
  } else {
    throw new Error('Неизвестная фигура: ' + type);
  }
  return { type, params: p, verts, edges, faces };
}

export const edgeKey = (u, v) => [u, v].sort().join('-');

// Ссылки на точки: 'A' — вершина, 'mid:A-B' — середина ребра, 'pt:A-B:0.25' — точка на ребре AB, AX:AB = 0.25
export function resolvePoint(fig, ref) {
  if (fig.verts[ref]) return fig.verts[ref];
  if (ref.startsWith('mid:')) {
    const [u, v] = ref.slice(4).split('-');
    return vec.lerp(fig.verts[u], fig.verts[v], 0.5);
  }
  if (ref.startsWith('pt:')) {
    const [e, t] = ref.slice(3).split(':');
    const [u, v] = e.split('-');
    return vec.lerp(fig.verts[u], fig.verts[v], parseFloat(t));
  }
  throw new Error('Неизвестная точка: ' + ref);
}

export function pointLabel(ref) {
  const sub = (s) => s.replace(/1/g, '₁');
  if (!ref.includes(':')) return sub(ref);
  if (ref.startsWith('mid:')) {
    const [u, v] = ref.slice(4).split('-');
    return 'сер. ' + sub(u) + sub(v);
  }
  return sub(ref);
}

export const sub1 = (s) => s.replace(/1/g, '₁');

export function planeFrom3(p, q, r) {
  const n = vec.cross(vec.sub(q, p), vec.sub(r, p));
  if (vec.len(n) < 1e-9) return null;
  const nn = vec.norm(n);
  return { n: nn, d: vec.dot(nn, p) };
}

// Сечение выпуклого многогранника плоскостью: упорядоченный по обходу список точек
export function sectionPolygon(fig, plane) {
  const { n, d } = plane;
  const pts = [];
  const push = (p) => { if (!pts.some((q) => vec.dist(p, q) < 1e-6)) pts.push(p); };
  for (const [u, v] of fig.edges) {
    const a = fig.verts[u], b = fig.verts[v];
    const da = vec.dot(n, a) - d, db = vec.dot(n, b) - d;
    if (Math.abs(da) < EPS) push(a);
    if (Math.abs(db) < EPS) push(b);
    if (Math.abs(da) >= EPS && Math.abs(db) >= EPS && da * db < 0) push(vec.lerp(a, b, da / (da - db)));
  }
  if (pts.length < 3) return pts;
  const c = vec.mul(pts.reduce((s, p) => vec.add(s, p), [0, 0, 0]), 1 / pts.length);
  const u = vec.norm(vec.sub(pts[0], c));
  const w = vec.cross(n, u);
  pts.sort((p, q) => {
    const ap = Math.atan2(vec.dot(vec.sub(p, c), w), vec.dot(vec.sub(p, c), u));
    const aq = Math.atan2(vec.dot(vec.sub(q, c), w), vec.dot(vec.sub(q, c), u));
    return ap - aq;
  });
  return pts;
}

export function polygonArea(pts) {
  if (pts.length < 3) return 0;
  let s = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) s = vec.add(s, vec.cross(pts[i], pts[(i + 1) % pts.length]));
  return vec.len(s) / 2;
}

export function polygonPerimeter(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += vec.dist(pts[i], pts[(i + 1) % pts.length]);
  return s;
}

const near = (a, b, tol = 1e-6) => Math.abs(a - b) < tol * Math.max(1, Math.abs(a), Math.abs(b));
const parallel = (a, b) => vec.len(vec.cross(vec.norm(a), vec.norm(b))) < 1e-6;

// Название многоугольника по-русски
export function classifyPolygon(pts) {
  const n = pts.length;
  if (n < 3) return 'нет сечения';
  const sides = pts.map((p, i) => vec.sub(pts[(i + 1) % n], p));
  const L = sides.map(vec.len);
  const allEq = L.every((l) => near(l, L[0]));
  const rightAt = (i) => Math.abs(vec.dot(sides[i], sides[(i + 1) % n])) < 1e-6 * L[i] * L[(i + 1) % n];
  if (n === 3) {
    if (allEq) return 'правильный треугольник';
    if ([0, 1, 2].some(rightAt)) return 'прямоугольный треугольник';
    if (near(L[0], L[1]) || near(L[1], L[2]) || near(L[0], L[2])) return 'равнобедренный треугольник';
    return 'треугольник';
  }
  if (n === 4) {
    const p02 = parallel(sides[0], sides[2]), p13 = parallel(sides[1], sides[3]);
    if (p02 && p13) {
      const right = rightAt(0);
      if (right && allEq) return 'квадрат';
      if (right) return 'прямоугольник';
      if (allEq) return 'ромб';
      return 'параллелограмм';
    }
    if (p02 || p13) {
      const legs = p02 ? [L[1], L[3]] : [L[0], L[2]];
      return near(legs[0], legs[1]) ? 'равнобедренная трапеция' : 'трапеция';
    }
    return 'четырёхугольник';
  }
  const names = { 5: 'пятиугольник', 6: 'шестиугольник' };
  const base = names[n] || `${n}-угольник`;
  if (allEq) {
    const ang = (i) => vec.dot(vec.norm(sides[i]), vec.norm(sides[(i + 1) % n]));
    if (pts.every((_, i) => near(ang(i), ang(0)))) return 'правильный ' + base;
  }
  return base;
}

export function distPointPlane(p, plane) {
  return Math.abs(vec.dot(plane.n, p) - plane.d);
}

// Красивая запись числа: 4√6, 3√3/2, 12/5 …
const SQUAREFREE = [1, 2, 3, 5, 6, 7, 10, 11, 13, 14, 15, 17, 19, 21, 22, 23, 26, 29, 30, 31, 33, 34, 35, 37, 38, 39, 41, 42, 43, 46, 47, 51, 53, 55, 57, 58, 59, 61, 62, 65, 66, 67, 69, 70, 71, 73, 74, 77, 78, 79, 82, 83, 85, 86, 87, 89, 91, 93, 94, 95, 97];
export function niceNumber(v) {
  if (!isFinite(v)) return '—';
  const sign = v < 0 ? '−' : '';
  const x = Math.abs(v);
  if (x < 1e-9) return '0';
  for (const m of SQUAREFREE) {
    const k = x / Math.sqrt(m);
    for (let den = 1; den <= 12; den++) {
      const num = k * den;
      const r = Math.round(num);
      if (r > 0 && r <= 2000 && Math.abs(num - r) < 1e-7 * Math.max(1, num)) {
        const g = gcd(r, den);
        const nn = r / g, dd = den / g;
        const root = m === 1 ? '' : `√${m}`;
        const numStr = m === 1 ? String(nn) : (nn === 1 ? root : nn + root);
        return sign + (dd === 1 ? numStr : `${numStr}/${dd}`);
      }
    }
  }
  return sign + x.toFixed(3).replace(/\.?0+$/, '').replace('.', ',');
}
function gcd(a, b) { return b ? gcd(b, a % b) : a; }

// ---------- точки на рёбрах, отношения ----------
const SNAPS = [0, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 2 / 5, 1 / 2, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 5 / 6, 1];
// Ссылка на точку ребра u-v с параметром t (от первой вершины ключа ребра)
export function refOnEdge(u, v, t) {
  const [a, b] = [u, v].sort();
  if (a !== u) t = 1 - t;
  const snap = SNAPS.find((s) => Math.abs(s - t) < 0.03);
  if (snap !== undefined) t = snap; else t = Math.round(t * 100) / 100;
  if (t <= 0) return a;
  if (t >= 1) return b;
  if (Math.abs(t - 0.5) < 1e-9) return `mid:${a}-${b}`;
  return `pt:${a}-${b}:${+t.toFixed(4)}`;
}

function fraction(t) {
  for (let q = 2; q <= 12; q++) {
    const p = Math.round(t * q);
    if (Math.abs(t * q - p) < 1e-3) return [p, q];
  }
  return null;
}

// Где лежит точка: { kind: 'vertex', name } | { kind: 'edge', u, v, t }
export function locate(fig, p) {
  for (const [n, q] of Object.entries(fig.verts)) if (vec.dist(p, q) < 1e-6) return { kind: 'vertex', name: n };
  for (const [u, v] of fig.edges) {
    const a = fig.verts[u], b = fig.verts[v];
    const ab = vec.sub(b, a), ap = vec.sub(p, a);
    const L = vec.len(ab);
    if (vec.len(vec.cross(ab, ap)) / L > 1e-6) continue;
    const t = vec.dot(ap, ab) / (L * L);
    if (t > 1e-6 && t < 1 - 1e-6) {
      return vertexRank(u) <= vertexRank(v) ? { kind: 'edge', u, v, t } : { kind: 'edge', u: v, v: u, t: 1 - t };
    }
  }
  return { kind: 'other' };
}

// Порядок букв в названии ребра: S первой, затем по алфавиту, A раньше A₁
const vertexRank = (n) => (n === 'S' ? -1 : n.charCodeAt(0) * 2 + (n.includes('1') ? 1 : 0));
export const edgeName = (u, v) => (vertexRank(u) <= vertexRank(v) ? sub1(u) + sub1(v) : sub1(v) + sub1(u));

// «K — середина ребра AB», «L лежит на ребре BC, BL : LC = 1 : 2»
export function describePoint(fig, p, name) {
  const loc = locate(fig, p);
  if (loc.kind === 'vertex') return `${sub1(name)} — вершина`;
  if (loc.kind !== 'edge') return `${sub1(name)}`;
  const { u, v, t } = loc;
  const e = sub1(u) + sub1(v);
  if (Math.abs(t - 0.5) < 1e-6) return `${sub1(name)} — середина ребра ${e}`;
  const fr = fraction(t);
  const ratio = fr ? `${fr[0]} : ${fr[1] - fr[0]}` : `${fmtDecimal(t)} : ${fmtDecimal(1 - t)}`;
  return `${sub1(name)} на ребре ${e}, ${sub1(u)}${sub1(name)} : ${sub1(name)}${sub1(v)} = ${ratio}`;
}

export const faceName = (f) => f.map(sub1).join('');

export function facePlane(fig, f) {
  const pts = f.map((n) => fig.verts[n]);
  for (let i = 2; i < pts.length; i++) {
    const pl = planeFrom3(pts[0], pts[1], pts[i]);
    if (pl) return pl;
  }
  return null;
}

// Пересечение двух прямых (a1,b1) и (a2,b2), лежащих в одной плоскости
function lineIntersect(a1, b1, a2, b2) {
  const d1 = vec.sub(b1, a1), d2 = vec.sub(b2, a2);
  const n = vec.cross(d1, d2);
  const nn = vec.dot(n, n);
  if (nn < 1e-12) return null;
  const t = vec.dot(vec.cross(vec.sub(a2, a1), d2), n) / nn;
  return vec.add(a1, vec.mul(d1, t));
}

const LETTERS = ['K', 'L', 'M', 'N', 'P', 'Q', 'R', 'T', 'E', 'F', 'G', 'H'];
const AUX = ['X', 'Y', 'Z', 'W', 'U', 'V'];

// Имена выбранных точек: вершина — своё имя, остальные — K, L, M…
export function nameRefs(fig, refs) {
  const used = new Set(Object.keys(fig.verts));
  let li = 0;
  return refs.map((r) => {
    if (fig.verts[r]) return r;
    while (used.has(LETTERS[li])) li++;
    return LETTERS[li++];
  });
}

/*
  Пошаговое построение сечения через три точки на рёбрах.
  Возвращает { intro: [строки], steps: [{ text, rule, draw: { sides, aux, points } }], poly, names }.
  Порядок правил: соединяем точки одной грани → параллельные грани → метод следов → оставшиеся стороны.
*/
export function buildConstruction(fig, refs) {
  const P = refs.map((r) => resolvePoint(fig, r));
  const plane = planeFrom3(...P);
  if (!plane) return null;
  const poly = sectionPolygon(fig, plane);
  if (poly.length < 3) return null;
  const faces = fig.faces.map((f, i) => ({ i, names: f, name: faceName(f), pl: facePlane(fig, f) }));
  const onFace = (p, F) => Math.abs(vec.dot(F.pl.n, p) - F.pl.d) < 1e-6;
  const used = new Set(Object.keys(fig.verts));
  const initNames = nameRefs(fig, refs);
  initNames.forEach((n) => used.add(n));
  let li = 0, ai = 0;
  const known = [];
  const nameOf = (p) => known.find((k) => vec.dist(k.p, p) < 1e-6)?.name;
  const addKnown = (p, forced) => {
    const ex = nameOf(p);
    if (ex) return { name: ex, isNew: false };
    const loc = locate(fig, p);
    let name = forced;
    if (!name && loc.kind === 'vertex') name = loc.name;
    if (!name) { while (used.has(LETTERS[li])) li++; name = LETTERS[li++]; used.add(name); }
    known.push({ p, name });
    return { name, isNew: true };
  };
  const nextAux = () => { while (used.has(AUX[ai])) ai++; const n = AUX[ai++]; used.add(n); return n; };
  P.forEach((p, i) => addKnown(p, initNames[i]));

  const intro = P.map((p, i) => describePoint(fig, p, initNames[i]));
  const s1 = sub1;
  const where = (p) => {
    const loc = locate(fig, p);
    return loc.kind === 'edge' ? `на ребре ${s1(loc.u)}${s1(loc.v)}` : loc.kind === 'vertex' ? 'в вершине' : '';
  };

  // плоскость совпадает с гранью
  const same = faces.find((F) => vec.len(vec.cross(F.pl.n, plane.n)) < 1e-9 && onFace(P[0], F));
  const polyNames = () => poly.map((p) => s1(nameOf(p) || addKnown(p).name)).join('');
  if (same) {
    const sides = poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
    poly.forEach((p) => addKnown(p));
    return {
      intro, poly, names: initNames,
      steps: [{ rule: 'Плоскость совпадает с гранью', text: `Все три точки лежат в грани ${same.name}, значит сечение — сама эта грань: ${polyNames()}.`, draw: { sides, aux: [], points: [] } }],
    };
  }

  const sides = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return { a, b, faces: faces.filter((F) => onFace(a, F) && onFace(b, F)), drawn: false };
  });
  const sideIn = (F) => sides.find((s) => s.faces.includes(F));
  const knownIn = (F) => known.filter((k) => onFace(k.p, F));
  const steps = [];
  const markSide = (s, extra = {}) => {
    s.drawn = true;
    const ea = addKnown(s.a), eb = addKnown(s.b);
    const newPts = [ea, eb].filter((e) => e.isNew).map((e) => e.name);
    return {
      sides: [[s.a, s.b]], aux: extra.aux || [],
      points: [...(extra.points || []), ...[s.a, s.b].filter((p, i) => [ea, eb][i].isNew).map((p) => ({ p, name: nameOf(p) }))],
      newPts, label: s1(nameOf(s.a)) + s1(nameOf(s.b)),
    };
  };
  const newPtsText = (d) => {
    if (!d.newPts.length) return '';
    const vs = [], es = [];
    for (const n of d.newPts) {
      const loc = locate(fig, known.find((k) => k.name === n).p);
      if (loc.kind === 'vertex') vs.push(s1(n)); else es.push(`ребро ${s1(loc.u)}${s1(loc.v)} в точке ${s1(n)}`);
    }
    const parts = [];
    if (vs.length) parts.push(`проходит через ${vs.length > 1 ? 'вершины' : 'вершину'} ${vs.join(' и ')}`);
    if (es.length) parts.push(`пересекает ${es.join(' и ')}`);
    return ` Она ${parts.join(' и ')}.`;
  };

  for (let guard = 0; guard < 40 && sides.some((s) => !s.drawn); guard++) {
    let done = false;
    // 1. две известные точки в одной грани
    for (const F of faces) {
      const s = sideIn(F);
      if (!s || s.drawn) continue;
      const ks = knownIn(F);
      if (ks.length < 2) continue;
      const [k1, k2] = ks;
      const d = markSide(s);
      const direct = d.newPts.length === 0;
      steps.push({
        rule: 'Соединяем точки одной грани',
        text: direct
          ? `Точки ${s1(k1.name)} и ${s1(k2.name)} лежат в одной грани ${F.name}. Соединяем их: ${d.label} — сторона сечения.`
          : `Точки ${s1(k1.name)} и ${s1(k2.name)} лежат в грани ${F.name}. Проводим через них прямую.${newPtsText(d, s)} ${d.label} — сторона сечения.`,
        draw: d,
      });
      done = true;
      break;
    }
    if (done) continue;
    // 2. параллельные грани
    for (const F of faces) {
      const s = sideIn(F);
      if (!s || s.drawn) continue;
      const ks = knownIn(F);
      if (ks.length !== 1) continue;
      const G = faces.find((G) => G !== F && vec.len(vec.cross(G.pl.n, F.pl.n)) < 1e-9 && sideIn(G)?.drawn);
      if (!G) continue;
      const sg = sideIn(G);
      const gl = s1(nameOf(sg.a)) + s1(nameOf(sg.b));
      const d = markSide(s);
      steps.push({
        rule: 'Параллельные грани',
        text: `Грани ${F.name} и ${G.name} параллельны, поэтому секущая плоскость пересекает их по параллельным отрезкам. В грани ${F.name} известна точка ${s1(ks[0].name)}: проводим через неё прямую, параллельную ${gl}.${newPtsText(d, s)} ${d.label} — сторона сечения.`,
        draw: d,
      });
      done = true;
      break;
    }
    if (done) continue;
    // 3. метод следов
    outer: for (const F of faces) {
      const s = sideIn(F);
      if (!s || s.drawn) continue;
      const ks = knownIn(F);
      if (ks.length !== 1) continue;
      const M = ks[0];
      for (const H of faces) {
        if (H === F) continue;
        const sh = sideIn(H);
        if (!sh || !sh.drawn) continue;
        // общее ребро граней H и F
        for (let j = 0; j < H.names.length; j++) {
          const u = H.names[j], v = H.names[(j + 1) % H.names.length];
          if (!F.names.includes(u) || !F.names.includes(v)) continue;
          const X = lineIntersect(sh.a, sh.b, fig.verts[u], fig.verts[v]);
          if (!X) {
            // сторона параллельна общему ребру → секущая плоскость параллельна этому ребру
            const ed = vec.norm(vec.sub(fig.verts[v], fig.verts[u]));
            if (vec.len(vec.cross(ed, vec.norm(vec.sub(s.b, s.a)))) > 1e-6) continue;
            const shl = s1(nameOf(sh.a)) + s1(nameOf(sh.b));
            const el = edgeName(u, v);
            const d = markSide(s);
            steps.push({
              rule: 'Плоскость параллельна прямой',
              text: `Сторона ${shl} параллельна ребру ${el}: они лежат в одной грани ${H.name} и не пересекаются. Значит, секущая плоскость параллельна прямой ${el}. Грань ${F.name} проходит через ${el}, поэтому пересекает секущую плоскость по прямой, параллельной ${el}. Проводим её через точку ${s1(M.name)}.${newPtsText(d)} ${d.label} — сторона сечения.`,
              draw: d,
            });
            done = true;
            break outer;
          }
          if (vec.dist(X, M.p) < 1e-6) continue;
          // MX должна идти вдоль настоящей стороны
          const dir = vec.sub(X, M.p);
          if (vec.len(vec.cross(dir, vec.sub(s.b, s.a))) > 1e-6 * vec.len(dir) * vec.len(vec.sub(s.b, s.a))) continue;
          const xKnown = nameOf(X);
          const xName = xKnown || nextAux();
          const shl = s1(nameOf(sh.a)) + s1(nameOf(sh.b));
          const el = edgeName(u, v);
          const auxLines = [];
          const far = (p, q) => (vec.dist(p, X) > vec.dist(q, X) ? p : q);
          auxLines.push([far(sh.a, sh.b), X], [far(fig.verts[u], fig.verts[v]), X], [M.p, X]);
          const d = markSide(s, { aux: auxLines, points: xKnown ? [] : [{ p: X, name: xName, aux: true }] });
          steps.push({
            rule: 'Метод следов',
            text: `Продолжим сторону ${shl} и ребро ${el} — они лежат в одной грани ${H.name} — до пересечения: ${s1(xName)} = ${shl} ∩ ${el}. Точка ${s1(xName)} лежит и в секущей плоскости, и в плоскости грани ${F.name}. В этой грани уже есть точка ${s1(M.name)}: проводим прямую ${s1(M.name)}${s1(xName)}.${newPtsText(d, s)} ${d.label} — сторона сечения.`,
            draw: d,
          });
          done = true;
          break outer;
        }
      }
    }
    if (done) continue;
    // 4. запасной вариант
    const s = sides.find((x) => !x.drawn);
    const d = markSide(s);
    steps.push({ rule: 'Достраиваем', text: `Оставшаяся сторона сечения — ${d.label}.`, draw: d });
  }
  const start = Math.max(0, poly.findIndex((p) => vec.dist(p, P[0]) < 1e-6));
  const names = [...poly.slice(start), ...poly.slice(0, start)].map((p) => s1(nameOf(p))).join('');
  steps.push({
    rule: 'Готово',
    text: `${cap(classifyPolygon(poly))} ${names} — искомое сечение.`,
    draw: { sides: [], aux: [], points: [], fill: true },
  });
  return { intro, steps, poly, names: initNames };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function fmtDecimal(v, digits = 2) {
  return (Math.round(v * 10 ** digits) / 10 ** digits).toString().replace('.', ',');
}

// Разбор ответа пользователя: "4√6", "3√3/2", "2,4", "12/5", "sqrt(2)/2"
export function parseAnswer(str) {
  let s = String(str).trim().toLowerCase().replace(/,/g, '.').replace(/\s+/g, '')
    .replace(/sqrt|корень|кор/g, '√').replace(/[×·]/g, '*').replace(/[−–]/g, '-');
  if (!s || !/^[0-9.+\-*/()√]+$/.test(s)) return NaN;
  s = s.replace(/√(\d+(\.\d+)?)/g, 'Math.sqrt($1)').replace(/√\(/g, 'Math.sqrt(');
  if (s.includes('√')) return NaN;
  s = s.replace(/(\d|\))(?=Math|\()/g, '$1*').replace(/\)(?=\d)/g, ')*');
  try {
    // строка уже ограничена цифрами, скобками, операторами и Math.sqrt
    const v = Function('"use strict";return (' + s + ')')();
    return typeof v === 'number' ? v : NaN;
  } catch { return NaN; }
}

export function answersMatch(input, expected) {
  const v = parseAnswer(input);
  if (!isFinite(v)) return false;
  return Math.abs(v - expected) <= 1e-3 * Math.max(1, Math.abs(expected));
}
