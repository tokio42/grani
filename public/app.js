import { Viewer } from './viewer.js';
import * as CONTENT_RU from './content.js';
import * as CONTENT_UK from './content.uk.js';
import { t, lang, LANGS, setLang } from './i18n.js';
import {
  FIGURES, makeFigure, resolvePoint, planeFrom3, sectionPolygon, polygonArea, polygonPerimeter,
  classifyPolygon, distPointPlane, niceNumber, answersMatch, pointLabel, vec,
  buildConstruction, nameRefs, describePoint, sub1,
} from './geometry.js';

const { MODULES, PROBLEMS } = lang === 'uk' ? CONTENT_UK : CONTENT_RU;

// Рисует построение сечения: шаги 0..upto; текущий шаг выделен акцентом
function drawConstruction(viewer, cons, upto) {
  const c = viewer.colors();
  viewer.clearOverlay();
  for (let i = 0; i <= upto && i < cons.steps.length; i++) {
    const d = cons.steps[i].draw;
    const current = i === upto;
    for (const [a, b] of d.aux || []) viewer.addSegment(a, b, { dashed: true, color: current ? c.accent : c.edge, width: 0.012 });
    for (const [a, b] of d.sides || []) viewer.addSegment(a, b, { color: current ? c.accent : c.section, width: 0.03 });
    for (const pt of d.points || []) viewer.addPoint(pt.p, sub1(pt.name), pt.aux ? c.edge : c.section, pt.aux ? 0.05 : 0.07);
    if (d.fill) viewer.addPolygon(cons.poly);
  }
}

function consCardHtml(cons, i, { prevId, nextId, closeId } = {}) {
  const st = cons.steps[i];
  const last = i === cons.steps.length - 1;
  return `
    <div class="cons">
      <div class="cons-head"><span class="badge">${t('cons.step', { i: i + 1, n: cons.steps.length })}</span><b>${esc(st.rule)}</b></div>
      <p>${esc(st.text)}</p>
      <div class="cons-nav">
        ${prevId ? `<button class="btn ghost" id="${prevId}" ${i === 0 ? 'disabled' : ''}>${t('back')}</button>` : ''}
        ${nextId ? `<button class="btn" id="${nextId}" ${last ? 'disabled' : ''}>${last ? t('done') : t('next')}</button>` : ''}
      </div>
      ${closeId ? `<button class="link-btn" id="${closeId}">${t('cons.close')}</button>` : ''}
    </div>`;
}

// ================= Telegram =================
const tg = window.Telegram?.WebApp;
const inTelegram = !!(tg && tg.initData);
const versionAtLeast = (v) => !!tg?.isVersionAtLeast?.(v);

function applyTheme() {
  const scheme = tg?.colorScheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = scheme;
  if (tg && versionAtLeast('6.1')) {
    try { tg.setHeaderColor('secondary_bg_color'); tg.setBackgroundColor('secondary_bg_color'); } catch {}
  }
}
if (tg) {
  tg.ready();
  tg.expand();
  if (versionAtLeast('7.7')) tg.disableVerticalSwipes(); // чтобы вращение фигуры не сворачивало приложение
  tg.onEvent('themeChanged', () => { applyTheme(); refreshViewerColors(); });
}
applyTheme();

const haptic = {
  ok: () => tg?.HapticFeedback?.notificationOccurred('success'),
  err: () => tg?.HapticFeedback?.notificationOccurred('error'),
  tap: () => tg?.HapticFeedback?.selectionChanged(),
};

// Кнопка «назад» Telegram: стек обработчиков
const backStack = [];
function pushBack(fn) {
  backStack.push(fn);
  if (tg && versionAtLeast('6.1')) tg.BackButton.show();
}
function popBack() {
  backStack.pop();
  if (!backStack.length && tg && versionAtLeast('6.1')) tg.BackButton.hide();
}
if (tg && versionAtLeast('6.1')) tg.BackButton.onClick(() => backStack[backStack.length - 1]?.());

// ================= прогресс =================
const KEY = 'grani_progress_v1';
let progress = { lessons: {}, problems: {}, days: [] };

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
async function loadProgress() {
  const local = loadLocal();
  if (local) progress = { ...progress, ...local };
  if (inTelegram && versionAtLeast('6.9')) {
    await new Promise((resolve) => {
      tg.CloudStorage.getItem(KEY, (err, value) => {
        if (!err && value) {
          try {
            const cloud = JSON.parse(value);
            progress.lessons = { ...cloud.lessons, ...progress.lessons };
            progress.problems = { ...cloud.problems, ...progress.problems };
            progress.days = [...new Set([...(cloud.days || []), ...progress.days])].sort();
          } catch {}
        }
        resolve();
      });
    });
  }
}
function saveProgress() {
  progress.days = progress.days.slice(-60);
  const json = JSON.stringify(progress);
  try { localStorage.setItem(KEY, json); } catch {}
  if (inTelegram && versionAtLeast('6.9')) tg.CloudStorage.setItem(KEY, json, () => {});
}
function markActiveToday() {
  const d = new Date().toISOString().slice(0, 10);
  if (!progress.days.includes(d)) progress.days.push(d);
}
function streak() {
  const set = new Set(progress.days);
  let n = 0;
  const d = new Date();
  if (!set.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (set.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ================= утилиты =================
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let toastTimer;
function toast(text) {
  const box = $('#toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 2200);
}
// Переключатель языка: RU / UA
function langSwitchHtml() {
  return `<div class="seg lang-seg">${Object.entries(LANGS).map(([k, name]) =>
    `<button data-lang="${k}" class="${k === lang ? 'active' : ''}">${name}</button>`).join('')}</div>`;
}
function bindLangSwitch(root) {
  root.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => { haptic.tap(); setLang(b.dataset.lang); }));
}
// Подписи вкладок и заголовок страницы
document.title = t('doc.title');
for (const [tab, key] of [['course', 'tab.course'], ['sandbox', 'tab.lab'], ['ege', 'tab.ege'], ['profile', 'tab.profile']]) {
  const span = document.querySelector(`#tabbar [data-tab="${tab}"] span`);
  if (span) span.textContent = t(key);
}

const allLessons = MODULES.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m })));

const ICONS = {
  cube: '<path d="M12 4l14 6v14l-14 6-14-6V10z" transform="translate(5 1)"/><path d="M5 11l14 6 14-6M19 17v14"/>',
  planes: '<path d="M4 14l14-6 14 6-14 6z"/><path d="M10 26l14-6 6 3-14 6z" opacity=".7"/><path d="M18 8v20"/>',
  prism: '<path d="M8 10l10-4 12 4-10 4zM8 10v16l12 4V14M30 10v16l-10 4"/>',
  hex: '<path d="M10 9h16l6 9-6 9H10l-6-9z"/><path d="M4 18h28" opacity=".5"/>',
  pyramid: '<path d="M18 4L5 26l13 6 13-6zM18 4v28"/><path d="M18 26h3v3" />',
  angle: '<path d="M5 28h26M5 28L25 8"/><path d="M14 28a9 9 0 0 0-2.6-6.4"/>',
  ruler: '<path d="M6 26L26 6M6 26l-1 4 4-1M26 6l1-4-4 1"/><path d="M11 19l3 3M15 15l3 3M19 11l3 3"/>',
};
const iconSvg = (name) => `<svg viewBox="0 0 36 36">${ICONS[name] || ICONS.cube}</svg>`;

const viewers = new Set();
function refreshViewerColors() {
  for (const v of viewers) if (v.fig) v.setFigure(v.fig.type, v.fig.params);
}

// ================= табы =================
const tabs = { course: renderCourse, sandbox: renderSandbox, ege: renderEge, profile: renderProfile };
let currentTab = 'course';
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  showTab(b.dataset.tab);
});
function showTab(name) {
  haptic.tap();
  currentTab = name;
  for (const b of document.querySelectorAll('#tabbar button')) b.classList.toggle('active', b.dataset.tab === name);
  for (const key of Object.keys(tabs)) $('#tab-' + key).hidden = key !== name;
  tabs[name]();
}

// ================= Курс =================
function nextLesson() { return allLessons.find((l) => !progress.lessons[l.id]) || allLessons[0]; }

function renderCourse() {
  const el = $('#tab-course');
  const done = allLessons.filter((l) => progress.lessons[l.id]).length;
  const next = nextLesson();
  const allDone = done === allLessons.length;
  el.innerHTML = `
    <div class="lang-top">${langSwitchHtml()}</div>
    <div class="card hero">
      <svg class="art" viewBox="0 0 120 120" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round">
        <path d="M60 14l38 20v44L60 98 22 78V34z" opacity=".9"/><path d="M22 34l38 20 38-20M60 54v44" opacity=".9"/>
        <path d="M22 56l76-22v24L60 98z" fill="var(--section)" fill-opacity=".35" stroke="var(--section)"/>
      </svg>
      <div class="content">
        <div class="eyebrow">${t(allDone ? 'course.done' : done ? 'course.continue' : 'course.first')}</div>
        <h1>${esc(next.title)}</h1>
        <p>${esc(next.module.title)}</p>
      </div>
      <button class="btn" id="startNext">${t(allDone ? 'course.repeat' : done ? 'course.go' : 'course.start')}</button>
      <div style="margin-top:14px" class="progress"><i style="width:${(done / allLessons.length) * 100}%"></i></div>
      <div class="hint">${t('course.count', { d: done, n: allLessons.length })}</div>
    </div>
    <h2>${t('course.program')}</h2>
    ${MODULES.map((m) => {
      const d = m.lessons.filter((l) => progress.lessons[l.id]).length;
      return `
      <div class="card module">
        <div class="module-head">
          <div class="module-icon">${iconSvg(m.icon)}</div>
          <div><div class="module-title">${esc(m.title)}</div><div class="module-sub">${t('course.modCount', { d, n: m.lessons.length })}</div></div>
        </div>
        <div class="lessons">
          ${m.lessons.map((l, i) => `
            <button class="lesson-row ${progress.lessons[l.id] ? 'done' : ''}" data-lesson="${l.id}">
              <span class="num">${progress.lessons[l.id] ? '✓' : i + 1}</span>
              <span class="t">${esc(l.title)}</span><span class="go">›</span>
            </button>`).join('')}
        </div>
      </div>`;
    }).join('')}
  `;
  $('#startNext', el).onclick = () => openLesson(next.id);
  bindLangSwitch(el);
  el.querySelectorAll('[data-lesson]').forEach((b) => (b.onclick = () => openLesson(b.dataset.lesson)));
}

// ================= Урок =================
let L = null; // состояние открытого урока

function openLesson(id) {
  const lesson = allLessons.find((l) => l.id === id);
  const ov = $('#lesson');
  ov.hidden = false;
  ov.innerHTML = `
    <div class="lesson-head">
      <button class="icon-btn" id="lessonClose" aria-label="${t('close')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <div class="progress"><i id="lessonBar" style="width:0"></i></div>
    </div>
    <div class="stage" id="lessonStage"></div>
    <div class="lesson-card" id="lessonCard"></div>`;
  const viewer = new Viewer($('#lessonStage'), {
    onPickEdge: (key) => lessonPickEdge(key),
    onPickPoint: (ref) => lessonPickPoint(ref),
  });
  viewers.add(viewer);
  L = { lesson, idx: 0, viewer };
  $('#lessonClose').onclick = closeLesson;
  pushBack(closeLesson);
  renderStep();
}

function closeLesson() {
  if (!L) return;
  viewers.delete(L.viewer);
  L.viewer.dispose();
  L = null;
  $('#lesson').hidden = true;
  $('#lesson').innerHTML = '';
  popBack();
  if (currentTab === 'course') renderCourse();
}

function setupScene(viewer, spec) {
  const fig = viewer.fig;
  if (!fig || fig.type !== spec.figure || JSON.stringify(fig.params) !== JSON.stringify({ ...FIGURES[spec.figure].params, ...(spec.params || {}) })) {
    viewer.setFigure(spec.figure, spec.params);
  }
  viewer.clearOverlay();
  viewer.setEdgeStates(spec.edges || {});
  viewer.setPickedPoints([]);
  const f = viewer.fig;
  if (spec.plane) {
    const pl = planeFrom3(...spec.plane.map((r) => resolvePoint(f, r)));
    if (pl) viewer.addPolygon(sectionPolygon(f, pl));
  }
  for (const [a, b] of spec.segments || []) viewer.addSegment(resolvePoint(f, a), resolvePoint(f, b), { dashed: false });
  for (const p of spec.points || []) {
    const [ref, label] = Array.isArray(p) ? p : [p, ''];
    viewer.addPoint(resolvePoint(f, ref), label);
  }
}

function renderStep() {
  const { lesson, idx, viewer } = L;
  const step = lesson.steps[idx];
  $('#lessonBar').style.width = `${(idx / lesson.steps.length) * 100}%`;
  L.selected = new Set();
  L.picked = [];
  L.solved = step.type === 'theory';
  L.tries = 0;
  setupScene(viewer, step);
  if (step.type === 'construct') {
    L.cons = buildConstruction(viewer.fig, step.points);
    L.ci = -1;
    viewer.setPickedPoints(step.points, nameRefs(viewer.fig, step.points));
  }
  viewer.setMode(step.type === 'edges' ? 'edges' : step.type === 'section' ? 'points' : 'none');
  viewer.setShowMids(!!step.mids);
  drawStepCard();
}

function drawStepCard(feedback) {
  const { lesson, idx } = L;
  const step = lesson.steps[idx];
  const card = $('#lessonCard');
  const last = idx === lesson.steps.length - 1;
  let body = '';
  if (step.type === 'theory') body = `<div class="theory">${esc(step.text)}</div>`;
  else body = `<div class="prompt">${esc(step.prompt)}</div>`;

  if (step.type === 'choice') {
    body += `<div class="options">${step.options.map((o, i) => {
      const cls = L.choice === i ? (i === step.correct ? 'good' : 'bad') : (L.solved && i === step.correct ? 'good' : '');
      return `<button class="option ${cls}" data-opt="${i}" ${L.solved ? 'disabled' : ''}>${esc(o)}</button>`;
    }).join('')}</div>`;
  }
  if (step.type === 'section') {
    body += `<div class="slots" style="margin-bottom:14px">${[0, 1, 2].map((i) => L.picked[i]
      ? `<span class="slot filled">${esc(pointLabel(L.picked[i]))}</span>` : '<span class="slot">?</span>').join('')}</div>`;
  }
  if (step.type === 'construct') {
    body += `<div class="descr">${L.cons.intro.map((d) => `<div>${esc(d)}</div>`).join('')}</div>`;
    if (L.ci >= 0) body += consCardHtml(L.cons, L.ci);
  }
  if (step.type === 'number') {
    body += `<input class="input" id="numInput" inputmode="text" placeholder="${t('l.placeholder')}" autocomplete="off" ${L.solved ? 'disabled' : ''}>
             <div class="input-help">${t('l.inputHelp')}</div>`;
  }
  if (feedback) {
    body += `<div class="feedback ${feedback.ok ? 'good' : 'bad'}">${esc(feedback.text)}${feedback.ex ? `<span class="ex">${esc(feedback.ex)}</span>` : ''}</div>`;
  }

  let btn;
  if (L.solved) btn = `<button class="btn ${step.type === 'theory' ? '' : 'good'}" id="nextBtn">${last ? t('l.finish') : t('next')}</button>`;
  else if (step.type === 'edges') btn = `<button class="btn" id="checkBtn" ${L.selected.size ? '' : 'disabled'}>${t('check')}</button>`;
  else if (step.type === 'number') btn = `<button class="btn" id="checkBtn">${t('check')}</button>${L.tries >= 2 ? `<button class="btn ghost" id="revealBtn" style="margin-top:8px">${t('l.reveal')}</button>` : ''}`;
  else if (step.type === 'construct') btn = `<button class="btn" id="consStep">${t(L.ci < 0 ? 'l.firstStep' : 'l.nextStep')}</button>`;
  else btn = '';
  card.innerHTML = body + btn;

  card.querySelectorAll('[data-opt]').forEach((b) => (b.onclick = () => lessonChoose(+b.dataset.opt)));
  $('#nextBtn', card)?.addEventListener('click', nextStep);
  $('#checkBtn', card)?.addEventListener('click', lessonCheck);
  $('#consStep', card)?.addEventListener('click', () => {
    L.ci++;
    haptic.tap();
    drawConstruction(L.viewer, L.cons, L.ci);
    if (L.ci >= L.cons.steps.length - 1) { L.solved = true; haptic.ok(); }
    drawStepCard();
    card.scrollTop = card.scrollHeight;
  });
  $('#revealBtn', card)?.addEventListener('click', () => {
    L.solved = true;
    drawStepCard({ ok: true, text: t('l.answer', { a: step.display }), ex: step.explain });
  });
  const inp = $('#numInput', card);
  if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') lessonCheck(); });
}

function lessonPickEdge(key) {
  if (L.solved) return;
  haptic.tap();
  if (L.selected.has(key)) L.selected.delete(key); else L.selected.add(key);
  L.viewer.setEdgeStates(Object.fromEntries([...L.selected].map((k) => [k, 'selected'])));
  drawStepCard();
}

function samePlane(f, refsA, refsB) {
  const pl = planeFrom3(...refsA.map((r) => resolvePoint(f, r)));
  if (!pl) return false;
  return refsB.every((r) => distPointPlane(resolvePoint(f, r), pl) < 1e-6);
}

function lessonPickPoint(ref) {
  const step = L.lesson.steps[L.idx];
  if (L.solved || step.type !== 'section') return;
  haptic.tap();
  if (L.picked.length >= 3) { L.picked = []; L.viewer.clearOverlay(); }
  if (L.picked.includes(ref)) L.picked = L.picked.filter((r) => r !== ref);
  else L.picked.push(ref);
  L.viewer.setPickedPoints(L.picked);
  if (L.picked.length < 3) return drawStepCard();

  const f = L.viewer.fig;
  const pl = planeFrom3(...L.picked.map((r) => resolvePoint(f, r)));
  if (!pl) {
    haptic.err();
    L.picked.pop();
    L.viewer.setPickedPoints(L.picked);
    return drawStepCard({ ok: false, text: t('l.collinear') });
  }
  const poly = sectionPolygon(f, pl);
  if (samePlane(f, L.picked, step.target)) {
    L.viewer.addPolygon(poly);
    L.solved = true;
    haptic.ok();
    drawStepCard({ ok: true, text: t('l.sectionOk', { p: classifyPolygon(poly) }) });
  } else {
    L.viewer.addPolygon(poly, getComputedStyle(document.documentElement).getPropertyValue('--bad').trim());
    haptic.err();
    drawStepCard({ ok: false, text: t('l.otherPlane') });
  }
}

function lessonChoose(i) {
  const step = L.lesson.steps[L.idx];
  L.choice = i;
  if (i === step.correct) {
    L.solved = true;
    haptic.ok();
    drawStepCard({ ok: true, text: t('l.right'), ex: step.explain });
  } else {
    haptic.err();
    drawStepCard({ ok: false, text: t('l.tryAgain') });
  }
}

function lessonCheck() {
  const step = L.lesson.steps[L.idx];
  if (step.type === 'edges') {
    const ans = new Set(step.answer);
    const states = {};
    let wrong = 0;
    for (const k of L.selected) { const ok = ans.has(k); states[k] = ok ? 'good' : 'bad'; if (!ok) wrong++; }
    const missing = step.answer.filter((k) => !L.selected.has(k)).length;
    L.viewer.setEdgeStates(states);
    if (!wrong && !missing) {
      L.solved = true;
      haptic.ok();
      drawStepCard({ ok: true, text: t('l.right') });
    } else {
      haptic.err();
      for (const k of [...L.selected]) if (!ans.has(k)) L.selected.delete(k);
      const parts = [];
      if (wrong) parts.push(t('l.extra', { n: wrong }));
      if (missing) parts.push(t('l.missing', { n: missing }));
      drawStepCard({ ok: false, text: t('l.almost', { x: parts.join(', ') }) });
      L.viewer.setEdgeStates({ ...Object.fromEntries([...L.selected].map((k) => [k, 'selected'])), ...Object.fromEntries(Object.entries(states).filter(([, v]) => v === 'bad')) });
    }
  } else if (step.type === 'number') {
    const val = $('#numInput').value;
    if (answersMatch(val, step.value)) {
      L.solved = true;
      haptic.ok();
      drawStepCard({ ok: true, text: t('l.rightAnswer', { a: step.display }), ex: step.explain });
    } else {
      L.tries++;
      haptic.err();
      drawStepCard({ ok: false, text: val.trim() ? t('l.wrong') : t('l.enter') });
      $('#numInput').value = val;
    }
  }
}

function nextStep() {
  L.choice = null;
  if (L.idx < L.lesson.steps.length - 1) {
    L.idx++;
    renderStep();
    return;
  }
  progress.lessons[L.lesson.id] = true;
  markActiveToday();
  saveProgress();
  haptic.ok();
  $('#lessonBar').style.width = '100%';
  const next = nextLesson();
  const hasNext = !progress.lessons[next.id];
  $('#lessonStage').style.display = 'none';
  $('#lessonCard').outerHTML = `
    <div class="done-screen"><div>
      <div class="big">🎉</div>
      <h1>${t('l.passed')}</h1>
      <p class="muted">${esc(L.lesson.title)}</p>
      <div style="display:grid;gap:10px;margin-top:20px;min-width:260px">
        ${hasNext ? `<button class="btn" id="goNext">${esc(t('l.nextLesson', { t: next.title }))}</button>` : ''}
        <button class="btn secondary" id="goHome">${t('l.toProgram')}</button>
      </div>
    </div></div>`;
  $('#goHome').onclick = closeLesson;
  if (hasNext) $('#goNext').onclick = () => { closeLesson(); openLesson(next.id); };
}

// ================= 3D-лаборатория =================
const S = { figure: 'cube', params: {}, mode: 'section', picked: [], mids: false, viewer: null, showParams: false };
const MODES = { section: { n: 3, title: t('lab.section') }, dist: { n: 2, title: t('lab.dist') }, pdist: { n: 4, title: t('lab.pdist') } };

function renderSandbox() {
  const el = $('#tab-sandbox');
  el.classList.add('full');
  if (!S.viewer) {
    el.innerHTML = `
      <div class="lab-top">
        <div class="chips" id="figChips">${Object.entries(FIGURES).map(([k, f]) => `<button class="chip" data-fig="${k}">${t('fig.' + k, {}, f.name)}</button>`).join('')}</div>
        <div class="seg" id="modeSeg">${Object.entries(MODES).map(([k, m]) => `<button data-mode="${k}">${m.title}</button>`).join('')}</div>
      </div>
      <div class="stage" id="labStage">
        <div class="lab-tools">
          <button class="tool" id="tMids" title="${t('lab.mids')}"><svg viewBox="0 0 24 24"><path d="M4 20L20 4"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg></button>
          <button class="tool" id="tUndo" title="${t('lab.undo')}"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button>
          <button class="tool" id="tView" title="${t('lab.view')}"><svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>
          <button class="tool" id="tParams" title="${t('lab.params')}"><svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></button>
        </div>
      </div>
      <div class="sheet"><div class="grab"></div><div id="labInfo"></div></div>`;
    S.viewer = new Viewer($('#labStage'), { onPickPoint: labPick, onDragPoint: labDrag });
    viewers.add(S.viewer);
    S.viewer.setFigure(S.figure, S.params);
    S.viewer.setMode('points');
    $('#figChips').onclick = (e) => {
      const b = e.target.closest('[data-fig]');
      if (!b) return;
      haptic.tap();
      S.figure = b.dataset.fig;
      S.params = {};
      S.picked = [];
      S.cons = null;
      S.viewer.setFigure(S.figure, S.params);
      labUpdate();
    };
    $('#modeSeg').onclick = (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      haptic.tap();
      S.mode = b.dataset.mode;
      S.picked = [];
      S.cons = null;
      labUpdate();
    };
    $('#tMids').onclick = () => { S.mids = !S.mids; S.viewer.setShowMids(S.mids); labUpdate(); };
    $('#tUndo').onclick = () => { S.picked.pop(); S.cons = null; labUpdate(); };
    $('#tView').onclick = () => {
      const order = ['iso', 'top', 'front'];
      const next = order[(order.indexOf(S.viewer.view || 'iso') + 1) % order.length];
      S.viewer.setView(next);
      toast(t('view.' + next));
    };
    $('#tParams').onclick = () => { S.showParams = !S.showParams; labUpdate(); };
  }
  labUpdate();
}

// Перетаскивание точки по рёбрам: сечение и построение пересчитываются на лету
function labDrag(index, ref) {
  const prev = S.picked[index];
  S.picked[index] = ref;
  if (S.picked.length >= 3 && S.mode !== 'dist') {
    const f = S.viewer.fig;
    if (!planeFrom3(...S.picked.slice(0, 3).map((r) => resolvePoint(f, r)))) { S.picked[index] = prev; return; }
  }
  haptic.tap();
  labUpdate();
}

function labPick(ref) {
  haptic.tap();
  S.cons = null;
  const n = MODES[S.mode].n;
  if (S.picked.length >= n) S.picked = [];
  if (S.picked.includes(ref)) { S.picked = S.picked.filter((r) => r !== ref); return labUpdate(); }
  S.picked.push(ref);
  if (S.mode !== 'dist' && S.picked.length === 3) {
    const f = S.viewer.fig;
    if (!planeFrom3(...S.picked.map((r) => resolvePoint(f, r)))) {
      haptic.err();
      S.picked.pop();
      toast(t('lab.collinear'));
    }
  }
  labUpdate();
}

function labUpdate() {
  const v = S.viewer;
  const f = v.fig;
  document.querySelectorAll('#figChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.fig === S.figure));
  document.querySelectorAll('#modeSeg button').forEach((c) => c.classList.toggle('active', c.dataset.mode === S.mode));
  $('#tMids').classList.toggle('on', S.mids);
  $('#tParams').classList.toggle('on', S.showParams);
  v.setShowMids(S.mids);
  const names = nameRefs(f, S.picked);
  v.setPickedPoints(S.picked, names);
  v.clearOverlay();

  const n = MODES[S.mode].n;
  const pts = S.picked.map((r) => resolvePoint(f, r));
  const slotNames = S.mode === 'pdist' ? ['', '', '', t('lab.point')] : [];
  let html = `<div class="slots">${Array.from({ length: n }, (_, i) => S.picked[i]
    ? `<span class="slot filled">${esc(sub1(names[i]))}</span>` : `<span class="slot">${slotNames[i] || '?'}</span>`).join('')}</div>`;
  const descr = S.picked.map((r, i) => (f.verts[r] ? '' : describePoint(f, pts[i], names[i]))).filter(Boolean);
  if (descr.length) html += `<div class="descr">${descr.map((d) => `<div>${esc(d)}</div>`).join('')}</div>`;

  if (S.mode === 'section') {
    if (pts.length === 3) {
      const poly = sectionPolygon(f, planeFrom3(...pts));
      if (S.cons) {
        S.cons.data = buildConstruction(f, S.picked);
        S.cons.i = Math.min(S.cons.i, S.cons.data.steps.length - 1);
        drawConstruction(v, S.cons.data, S.cons.i);
        html += consCardHtml(S.cons.data, S.cons.i, { prevId: 'cPrev', nextId: 'cNext', closeId: 'cClose' });
      } else {
        v.addPolygon(poly);
        html += `<div class="result-title">${esc(cap(classifyPolygon(poly)))}</div>
          <div class="result">
            <div class="stat"><b>${poly.length}</b><span>${t('lab.vertices')}</span></div>
            <div class="stat"><b>${niceNumber(polygonArea(poly))}</b><span>${t('lab.area')}</span></div>
            <div class="stat"><b>${niceNumber(polygonPerimeter(poly))}</b><span>${t('lab.perimeter')}</span></div>
          </div>
          <button class="btn secondary" id="consOpen" style="margin-top:12px">${t('lab.consOpen')}</button>
          <div class="hint">${t('lab.dragHint')}</div>`;
      }
    } else {
      html += `<div class="hint">${t('lab.pick3')} ${S.mids ? '' : t('lab.midsHint')}</div>`;
    }
  } else if (S.mode === 'dist') {
    if (pts.length === 2) {
      v.addSegment(pts[0], pts[1]);
      html += `<div class="result"><div class="stat" style="grid-column:1/-1"><b>${niceNumber(vec.dist(pts[0], pts[1]))}</b><span>${esc(t('lab.segLen', { s: sub1(names[0]) + sub1(names[1]) }))}</span></div></div>`;
    } else html += `<div class="hint">${t('lab.pick2')}</div>`;
  } else if (S.mode === 'pdist') {
    if (pts.length >= 3) {
      const pl = planeFrom3(pts[0], pts[1], pts[2]);
      v.addPolygon(sectionPolygon(f, pl));
      if (pts.length === 4) {
        const P = pts[3];
        const dd = vec.dot(pl.n, P) - pl.d;
        const foot = vec.sub(P, vec.mul(pl.n, dd));
        v.addSegment(P, foot, { dashed: true });
        v.addPoint(foot, 'H');
        html += `<div class="result"><div class="stat" style="grid-column:1/-1"><b>${niceNumber(Math.abs(dd))}</b><span>${esc(t('lab.distTo', { p: sub1(names[3]) }))}</span></div></div>`;
      } else html += `<div class="hint">${t('lab.pickPoint')}</div>`;
    } else html += `<div class="hint">${t('lab.pick4')}</div>`;
  }

  if (S.showParams) {
    const def = FIGURES[S.figure];
    html += `<div class="params">${Object.keys(def.params).map((k) => `
      <label class="param"><span>${t('lbl.' + def.labels[k], {}, def.labels[k])}</span><b id="pv-${k}">${f.params[k]}</b>
      <input type="range" min="1" max="12" step="1" value="${f.params[k]}" data-param="${k}"></label>`).join('')}</div>`;
  }
  $('#labInfo').innerHTML = html;
  $('#consOpen')?.addEventListener('click', () => { S.cons = { i: 0 }; labUpdate(); });
  $('#cPrev')?.addEventListener('click', () => { S.cons.i--; labUpdate(); });
  $('#cNext')?.addEventListener('click', () => { S.cons.i++; haptic.tap(); labUpdate(); });
  $('#cClose')?.addEventListener('click', () => { S.cons = null; labUpdate(); });
  $('#labInfo').querySelectorAll('[data-param]').forEach((inp) => {
    inp.oninput = () => {
      S.params = { ...f.params, [inp.dataset.param]: +inp.value };
      $('#pv-' + inp.dataset.param).textContent = inp.value;
    };
    inp.onchange = () => { v.setFigure(S.figure, S.params); labUpdate(); };
  });
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ================= ЕГЭ =================
const E = { filter: 'all', open: null, viewer: null };

function renderEge() {
  const el = $('#tab-ege');
  if (E.open) return renderProblem();
  const levels = ['all', 'base', 'mid', 'hard'];
  const list = PROBLEMS.filter((p) => E.filter === 'all' || p.level === E.filter);
  const solved = PROBLEMS.filter((p) => progress.problems[p.id]).length;
  el.innerHTML = `
    <h1>${t('ege.title')}</h1>
    <p class="muted" style="margin:0 0 14px">${t('ege.sub', { s: solved, n: PROBLEMS.length })}</p>
    <div class="chips">${levels.map((l) => `<button class="chip ${E.filter === l ? 'active' : ''}" data-level="${l}">${t('ege.' + l)}</button>`).join('')}</div>
    ${list.map((p, i) => `
      <button class="card problem" data-p="${p.id}">
        <div class="row"><b>${t('ege.problem', { n: PROBLEMS.indexOf(p) + 1 })}</b>
          ${progress.problems[p.id] ? `<span class="badge good">${t('ege.solved')}</span>` : `<span class="badge">${t('ege.' + p.level)}</span>`}</div>
        <p>${esc(p.text)}</p>
      </button>`).join('')}`;
  el.querySelectorAll('[data-level]').forEach((b) => (b.onclick = () => { E.filter = b.dataset.level; renderEge(); }));
  el.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { E.open = b.dataset.p; E.steps = 0; E.ci = null; E.feedback = null; E.lastInput = ''; pushBack(closeProblem); renderEge(); }));
}

function closeProblem() {
  if (E.viewer) { viewers.delete(E.viewer); E.viewer.dispose(); E.viewer = null; }
  E.open = null;
  popBack();
  renderEge();
}

function renderProblem() {
  const el = $('#tab-ege');
  const p = PROBLEMS.find((x) => x.id === E.open);
  const num = PROBLEMS.indexOf(p) + 1;
  if (E.viewer) { viewers.delete(E.viewer); E.viewer.dispose(); E.viewer = null; }
  el.innerHTML = `
    <div class="pdetail">
      <button class="back-link" id="pBack">${t('ege.allProblems')}</button>
      <h1>${t('ege.problem', { n: num })}</h1>
      <p>${esc(p.text)}</p>
      <div class="part"><b>а)</b> ${esc(p.a)}</div>
      <div class="part"><b>б)</b> ${esc(p.b)}</div>
      <div class="stage-wrap"><div class="stage" id="pStage"></div></div>
      ${p.scene.plane ? '<div class="card" id="pCons" style="margin-bottom:12px"></div>' : ''}
      <div class="card">
        <div style="font-weight:700;margin-bottom:8px">${t('ege.answerB')}</div>
        <input class="input" id="pInput" placeholder="${t('ege.placeholder')}" autocomplete="off">
        ${E.feedback ? `<div class="feedback ${E.feedback.ok ? 'good' : 'bad'}">${esc(E.feedback.text)}</div>` : ''}
        <button class="btn" id="pCheck">${t('check')}</button>
        <button class="btn ghost" id="pSol" style="margin-top:8px">${t(E.steps ? (E.steps < p.solution.length ? 'ege.solNext' : 'ege.solShown') : 'ege.solShow')}</button>
        <div class="solution">${p.solution.slice(0, E.steps).map((s) => `<div class="s">${esc(s)}</div>`).join('')}</div>
      </div>
    </div>`;
  E.viewer = new Viewer($('#pStage'));
  viewers.add(E.viewer);
  setupScene(E.viewer, { figure: p.figure, params: p.params, ...p.scene });
  if (p.scene.plane) {
    const cons = buildConstruction(E.viewer.fig, p.scene.plane);
    const box = $('#pCons');
    const draw = () => {
      if (E.ci == null) {
        box.innerHTML = `<div style="font-weight:700">${t('ege.consTitle')}</div><p class="hint" style="margin:4px 0 10px">${t('ege.consSub')}</p><button class="btn secondary" id="pcOpen">${t('ege.consBtn')}</button>`;
        $('#pcOpen').onclick = () => { E.ci = 0; draw(); };
        return;
      }
      E.viewer.setPickedPoints(p.scene.plane, nameRefs(E.viewer.fig, p.scene.plane));
      drawConstruction(E.viewer, cons, E.ci);
      box.innerHTML = consCardHtml(cons, E.ci, { prevId: 'pcPrev', nextId: 'pcNext', closeId: 'pcClose' });
      $('#pcPrev').onclick = () => { E.ci--; draw(); };
      $('#pcNext').onclick = () => { E.ci++; haptic.tap(); draw(); };
      $('#pcClose').onclick = () => {
        E.ci = null;
        E.viewer.setPickedPoints([]);
        setupScene(E.viewer, { figure: p.figure, params: p.params, ...p.scene });
        draw();
      };
    };
    draw();
  }
  $('#pBack').onclick = closeProblem;
  const inp = $('#pInput');
  if (E.lastInput) inp.value = E.lastInput;
  const check = () => {
    E.lastInput = inp.value;
    if (answersMatch(inp.value, p.value)) {
      haptic.ok();
      E.feedback = { ok: true, text: t('l.rightAnswer', { a: p.display }) };
      progress.problems[p.id] = true;
      markActiveToday();
      saveProgress();
    } else {
      haptic.err();
      E.feedback = { ok: false, text: inp.value.trim() ? t('ege.wrong') : t('l.enter') };
    }
    renderProblem();
  };
  $('#pCheck').onclick = check;
  inp.onkeydown = (e) => { if (e.key === 'Enter') check(); };
  $('#pSol').onclick = () => { if (E.steps < p.solution.length) { E.steps++; E.lastInput = inp.value; renderProblem(); } };
}

// ================= Профиль =================
function renderProfile() {
  const el = $('#tab-profile');
  const u = tg?.initDataUnsafe?.user;
  const name = u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : t('p.guest');
  const lessonsDone = allLessons.filter((l) => progress.lessons[l.id]).length;
  const probDone = PROBLEMS.filter((p) => progress.problems[p.id]).length;
  el.innerHTML = `
    <div class="card" style="display:flex;gap:14px;align-items:center">
      <div class="avatar">${u?.photo_url ? `<img src="${esc(u.photo_url)}" alt="">` : esc(name.charAt(0))}</div>
      <div><div style="font-weight:800;font-size:19px">${esc(name)}</div>
      <div class="muted" style="font-size:14px">${u?.username ? '@' + esc(u.username) : inTelegram ? '' : t('p.outside')}</div></div>
    </div>
    <div class="stats">
      <div class="stat"><b>${lessonsDone}/${allLessons.length}</b><span>${t('p.lessons')}</span></div>
      <div class="stat"><b>${probDone}/${PROBLEMS.length}</b><span>${t('p.problems')}</span></div>
      <div class="stat"><b>${streak()} 🔥</b><span>${t('p.streak')}</span></div>
    </div>
    <h2>${t('p.byTopic')}</h2>
    <div class="card mod-progress">
      ${MODULES.map((m) => {
        const d = m.lessons.filter((l) => progress.lessons[l.id]).length;
        return `<div class="r"><span>${esc(m.title)}</span><span class="muted">${d}/${m.lessons.length}</span><div class="progress"><i style="width:${(d / m.lessons.length) * 100}%"></i></div></div>`;
      }).join('')}
    </div>
    <h2>${t('p.settings')}</h2>
    <div class="card"><div style="font-weight:700;margin-bottom:10px">${t('p.language')}</div>${langSwitchHtml()}</div>
    <button class="btn ghost" id="resetBtn">${t('p.reset')}</button>
    <p class="hint">${t('p.cloud')}</p>`;
  bindLangSwitch(el);
  $('#resetBtn').onclick = () => {
    const doReset = (ok) => {
      if (!ok) return;
      progress = { lessons: {}, problems: {}, days: [] };
      saveProgress();
      renderProfile();
      toast(t('p.resetDone'));
    };
    if (tg && versionAtLeast('6.2')) tg.showConfirm(t('p.resetConfirm'), doReset);
    else doReset(confirm(t('p.resetConfirm')));
  };
}

// ================= старт =================
loadProgress().then(() => {
  // глубокая ссылка: t.me/<бот>/<app>?startapp=lab | ege | lesson-<id>
  const start = tg?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get('tab');
  if (start === 'lab' || start === 'sandbox') showTab('sandbox');
  else if (start === 'ege') showTab('ege');
  else showTab('course');
  if (start?.startsWith('lesson-')) {
    const id = start.slice(7);
    if (allLessons.some((l) => l.id === id)) openLesson(id);
  }
});
