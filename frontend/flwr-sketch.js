/* Single-file self-contained FLWR Inline Sketch Extension
 * Bundles sketch.css (auto-injected into <head>) + sketch.js.
 * Exposes window.FlwrSketch = { syncEntry, activate, deactivate, toggle, isActive, hasSketch }.
 */
(function () {
  if (typeof document !== 'undefined' && !document.getElementById('flwr-sketch-style')) {
    const s = document.createElement('style');
    s.id = 'flwr-sketch-style';
    s.textContent = "/* FLWR Inline Sketch Layer & Floating Toolbar\n * Drop into flwrr/frontend/ alongside sketch.js (or use flwr-sketch.js for the single-file bundle).\n */\n\n#editor-pane .gi-writing-canvas > div,\n#editor-pane > .flex-1.overflow-y-auto > div {\n  position: relative;\n}\n\n#flwr-sketch-layer {\n  position: absolute;\n  inset: 0;\n  pointer-events: none;\n  z-index: 6;\n  overflow: visible;\n}\n#flwr-sketch-layer[hidden] {\n  display: none !important;\n}\n\n#flwr-sketch-layer .sk-surface {\n  position: absolute;\n  top: 0;\n  left: 0;\n  width: 696px;\n  height: 1000px;\n  transform-origin: 0 0;\n  pointer-events: none;\n}\n\n#flwr-sketch-layer .sk-surface > canvas,\n#flwr-sketch-layer .sk-items {\n  position: absolute;\n  inset: 0;\n  width: 696px;\n  height: 1000px;\n}\n\n#flwr-sketch-layer .sk-draw-canvas {\n  z-index: 2;\n  touch-action: none;\n  pointer-events: none;\n}\n#flwr-sketch-layer.sk-active .sk-draw-canvas {\n  pointer-events: auto;\n  cursor: crosshair;\n}\n#flwr-sketch-layer.sk-active.sk-pick .sk-draw-canvas {\n  pointer-events: none;\n}\n#flwr-sketch-layer.sk-active.sk-typing .sk-draw-canvas {\n  cursor: text;\n}\n\n#flwr-sketch-layer .sk-overlay {\n  z-index: 3;\n  pointer-events: none;\n}\n#flwr-sketch-layer .sk-items {\n  pointer-events: none;\n}\n#flwr-sketch-layer .sk-imgs {\n  z-index: 1;\n}\n#flwr-sketch-layer .sk-texts {\n  z-index: 4;\n}\n\n#flwr-sketch-layer .sk-ring {\n  position: absolute;\n  z-index: 6;\n  pointer-events: none;\n  border: 1px solid rgba(30, 36, 43, .6);\n  border-radius: 50%;\n  transform: translate(-50%, -50%);\n}\n\n#flwr-sketch-layer .sk-item {\n  position: absolute;\n  touch-action: none;\n  pointer-events: none;\n}\n#flwr-sketch-layer.sk-active.sk-pick .sk-item,\n#flwr-sketch-layer.sk-active.sk-typing .sk-note {\n  pointer-events: auto;\n  cursor: move;\n}\n#flwr-sketch-layer .sk-item:has(> img)::before {\n  content: \"\";\n  position: absolute;\n  z-index: 1;\n  left: calc(50% - 45px);\n  top: -12px;\n  width: 90px;\n  height: 24px;\n  background: rgba(229, 143, 165, .6);\n  transform: rotate(var(--tilt, -3deg));\n  pointer-events: none;\n}\n#flwr-sketch-layer .sk-item img {\n  width: 100%;\n  height: 100%;\n  display: block;\n  pointer-events: none;\n}\n#flwr-sketch-layer .sk-note {\n  width: 240px;\n  padding: 4px 6px;\n  line-height: 1.35;\n  white-space: pre-wrap;\n  overflow-wrap: break-word;\n  font-family: var(--ui, \"DM Sans\", system-ui, sans-serif);\n}\n#flwr-sketch-layer .sk-note.sk-hand {\n  font-family: \"Crimson Pro\", Georgia, serif;\n  font-style: italic;\n}\n#flwr-sketch-layer .sk-note [contenteditable=\"true\"] {\n  cursor: text;\n  touch-action: auto;\n  outline: 0;\n}\n\n#flwr-sketch-layer .sk-sel {\n  outline: 1.5px dashed #1D4E89;\n}\n#flwr-sketch-layer .sk-acts,\n#flwr-sketch-layer .sk-grip {\n  display: none;\n}\n#flwr-sketch-layer.sk-active .sk-sel .sk-acts {\n  display: flex;\n}\n#flwr-sketch-layer.sk-active .sk-sel .sk-grip {\n  display: block;\n}\n#flwr-sketch-layer .sk-acts {\n  position: absolute;\n  bottom: 100%;\n  left: 0;\n  margin-bottom: 6px;\n  background: #fff;\n  color: #1E242B;\n  border: 1px solid #d6d0c5;\n  border-radius: 8px;\n  font: 12px var(--ui, \"DM Sans\", system-ui, sans-serif);\n  white-space: nowrap;\n  padding: 2px;\n  gap: 2px;\n}\n#flwr-sketch-layer .sk-acts button {\n  padding: 4px 8px;\n  border: 0;\n  background: transparent;\n  color: inherit;\n  border-radius: 6px;\n  cursor: pointer;\n}\n#flwr-sketch-layer .sk-acts button:hover {\n  background: #eee;\n}\n#flwr-sketch-layer .sk-grip {\n  position: absolute;\n  right: -9px;\n  bottom: -9px;\n  width: 18px;\n  height: 18px;\n  background: #1D4E89;\n  border: 2px solid #fff;\n  border-radius: 50%;\n  cursor: nwse-resize;\n}\n\n/* Floating cream #flwr-sketch-tools toolbar (2-row layout when expanded) */\n#flwr-sketch-tools {\n  --bar: #F8F3E7;\n  --fg: #2B2A33;\n  --line: #E4D9C3;\n  --hi: #1F4A73;\n  --pill: #F6D3DC;\n  position: absolute;\n  bottom: 64px;\n  left: 50%;\n  transform: translateX(-50%);\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  padding: 8px 14px;\n  background: var(--bar);\n  color: var(--fg);\n  border: 1px solid var(--line);\n  border-radius: 26px;\n  box-shadow: 0 12px 32px rgba(43, 42, 51, .14), 0 2px 6px rgba(43, 42, 51, .06);\n  width: max-content;\n  max-width: calc(100% - 24px);\n  z-index: 30;\n  font: 14px var(--ui, \"DM Sans\", system-ui, sans-serif);\n  color-scheme: light;\n  transition: opacity .4s ease;\n}\n#flwr-sketch-tools[hidden] {\n  display: none !important;\n}\n#flwr-sketch-tools.sk-drawing {\n  opacity: 0;\n  pointer-events: none;\n}\n#flwr-sketch-tools *,\n#flwr-sketch-tools *::before,\n#flwr-sketch-tools *::after {\n  box-sizing: border-box;\n}\n#flwr-sketch-tools button {\n  font: inherit;\n  color: inherit;\n  background: transparent;\n  border: 0;\n  border-radius: 14px;\n  padding: 5px 8px;\n  cursor: pointer;\n  white-space: nowrap;\n  line-height: 1.15;\n}\n#flwr-sketch-tools button:hover {\n  background: var(--line);\n}\n#flwr-sketch-tools button:focus-visible {\n  outline: 2px solid var(--hi);\n  outline-offset: 1px;\n}\n#flwr-sketch-tools [data-t] {\n  min-width: 52px;\n  padding: 6px 6px;\n  display: inline-flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 2px;\n}\n#flwr-sketch-tools svg {\n  display: block;\n  margin: auto;\n}\n#flwr-sketch-tools small {\n  display: block;\n  font-size: 11px;\n  line-height: 1.15;\n}\n#flwr-sketch-tools button.sk-on {\n  background: var(--pill);\n  color: var(--fg);\n}\n#flwr-sketch-tools:not(.sk-more) :is([data-t=\"c\"], [data-t=\"w\"], [data-t=\"r\"], [data-t=\"o\"], [data-t=\"a\"], [data-t=\"l\"], [data-sk-act]) {\n  display: none;\n}\n#flwr-sketch-tools.sk-more {\n  padding: 8px 14px;\n  gap: 4px;\n  max-width: min(538px, calc(100% - 24px));\n}\n#flwr-sketch-tools.sk-more [data-t] {\n  min-width: 46px;\n  padding: 6px 5px;\n}\n#flwr-sketch-tools .sk-sep {\n  width: 1px;\n  height: 24px;\n  background: var(--line);\n  flex-shrink: 0;\n  margin: 0 5px;\n}\n#flwr-sketch-tools .sk-sep[hidden],\n#flwr-sketch-tools [data-c][hidden] {\n  display: none !important;\n}\n#flwr-sketch-tools [data-c] {\n  width: 24px;\n  height: 24px;\n  min-width: 24px;\n  padding: 0;\n  margin: 0 1px;\n  border-radius: 50%;\n  flex-shrink: 0;\n}\n#flwr-sketch-tools [data-s] {\n  width: 28px;\n  height: 28px;\n  min-width: 28px;\n  padding: 0;\n  border-radius: 50%;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex-shrink: 0;\n}\n#flwr-sketch-tools [data-s] i {\n  display: block;\n  margin: auto;\n  border-radius: 50%;\n  background: currentColor;\n}\n#flwr-sketch-tools .sk-more-btn {\n  padding: 6px 10px;\n  font-weight: 500;\n}\n#flwr-sketch-tools [data-sk-act] {\n  font-size: 12px;\n  padding: 6px 8px;\n}\n\n@media (max-width: 640px) {\n  #flwr-sketch-tools {\n    bottom: 58px;\n    padding: 8px 10px;\n    gap: 5px;\n    border-radius: 20px;\n    width: calc(100% - 16px);\n  }\n  #flwr-sketch-tools::after {\n    content: \"\";\n    order: 1;\n    flex-basis: 100%;\n    height: 0;\n  }\n  #flwr-sketch-tools [data-t] {\n    min-width: 44px;\n    padding: 5px 3px;\n    order: 0;\n  }\n  #flwr-sketch-tools [data-c],\n  #flwr-sketch-tools [data-s],\n  #flwr-sketch-tools .sk-more-btn,\n  #flwr-sketch-tools [data-sk-act] {\n    order: 2;\n  }\n  #flwr-sketch-tools .sk-sep {\n    display: none;\n  }\n}\n";
    document.head.appendChild(s);
  }
})();

/* FLWR Inline Sketch Layer & Floating Toolbar
 * Full standalone extension exposing window.FlwrSketch:
 *   { syncEntry, activate, deactivate, toggle, isActive, hasSketch }
 */
(function () {
  'use strict';

  const W = 696;
  const H = 1000;
  const K = 2;

  const COLORS = {
    'Sakura': '#E58FA5',
    'Matcha': '#8A9A3B',
    'Ai Indigo': '#1F4A73',
    'Shu Vermilion': '#E35335',
    'Fuji Wisteria': '#9D8AC7'
  };

  const P = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  const TOOLS = [
    ['v', 'Select / Move', 'M5 3l14 8-6 2-3 6z', 'Move'],
    ['c', 'Crayon', 'M4 20l2-6L16 4l4 4-10 10zM13 7l4 4M6 14l4 4', 'Crayon'],
    ['p', 'Fountain Pen', 'M4 20l3-9 9-8 5 5-8 9zM4 20l7-7', 'Pen'],
    ['w', 'Wavy Underline', 'M2 14q2.5-6 5 0t5 0 5 0 5 0', 'Wavy'],
    ['h', 'Highlighter', 'M9 15l-3-3 9-9 6 6-9 9zM6 12l-2 7 8-1M3 22h18', 'Highlight'],
    ['e', 'Eraser', 'M7 20l-4-4L14 5l6 6-9 9zM9 10l6 6M7 20h13', 'Erase'],
    ['r', 'Rectangle', 'M4 6h16v12H4z', 'Box'],
    ['o', 'Oval', 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', 'Circle'],
    ['a', 'Arrow', 'M5 19L19 5M9 5h10v10', 'Arrow'],
    ['l', 'Line', 'M5 19L19 5', 'Line'],
    ['t', 'Text Note', 'M5 6V4h14v2M12 4v16M9 20h6', 'Write'],
    ['img', 'Upload Image', 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M15 9h.01', 'Photo']
  ];

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const wob = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 997 - 0.5;

  const blankData = () => ({ ink: '', images: [], texts: [] });

  function cloneData(src) {
    const d = src && src.doc && typeof src.doc === 'object' ? src.doc : src;
    if (!d || typeof d !== 'object') return blankData();
    return {
      ink: typeof d.ink === 'string' ? d.ink : '',
      images: Array.isArray(d.images) ? d.images.map(o => ({ ...o })) : [],
      texts: Array.isArray(d.texts) ? d.texts.map(o => ({ ...o })) : []
    };
  }

  let layer = null;
  let bar = null;
  let fileInput = null;
  let refs = null;
  let data = blankData();
  let saveHandler = null;
  let toggleCallback = null;
  let tool = 'p';
  let color = COLORS['Ai Indigo'];
  let size = 1;
  let sel = null;
  let hist = [];
  let redo = [];
  let lastSnap = null;
  let loadId = 0;
  let penSeen = false;
  let drawState = null;
  let calmTimer = null;
  let active = false;
  let activeEntryId = null;
  let toothCanvas = null;

  function getToothCanvas() {
    if (toothCanvas) return toothCanvas;
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const t = c.getContext('2d');
    for (let i = 0; i < 9216; i++) {
      t.globalAlpha = Math.random() < 0.22 ? 0.85 : Math.random() * 0.3;
      t.fillRect(i % 96, (i / 96) | 0, 1, 1);
    }
    toothCanvas = c;
    return c;
  }

  function hasContent(d = data) {
    if (d.images.length > 0) return true;
    if (d.texts.some(t => String(t.text || '').trim())) return true;
    return !!d.ink;
  }

  function canvasHasInk() {
    if (!refs) return false;
    const px = refs.cx.getImageData(0, 0, refs.ink.width, refs.ink.height).data;
    for (let i = 3; i < px.length; i += 4) {
      if (px[i] !== 0) return true;
    }
    return false;
  }

  function ensureMounted() {
    if (layer) return true;
    const editorPane = document.getElementById('editor-pane');
    const pageBox = editorPane?.querySelector('.gi-writing-canvas > div, .flex-1.overflow-y-auto > div');
    if (!editorPane || !pageBox) return false;

    pageBox.style.position = 'relative';

    layer = document.createElement('div');
    layer.id = 'flwr-sketch-layer';
    layer.hidden = true;
    layer.innerHTML = `
      <div class="sk-surface" data-sk-surface>
        <div class="sk-items sk-imgs" data-sk-imgs></div>
        <canvas class="sk-draw-canvas" data-sk-ink></canvas>
        <canvas class="sk-overlay" data-sk-ov hidden></canvas>
        <div class="sk-items sk-texts" data-sk-texts></div>
        <div class="sk-ring" data-sk-ring hidden></div>
      </div>
    `;
    pageBox.appendChild(layer);

    bar = document.createElement('nav');
    bar.id = 'flwr-sketch-tools';
    bar.setAttribute('aria-label', 'Drawing tools');
    bar.hidden = true;

    const btnHtml = ([k, n, d, label]) =>
      `<button type="button" data-t="${k}" title="${n}${k.length === 1 ? ' (' + k.toUpperCase() + ')' : ''}" aria-label="${n}">${P(d)}<small>${label}</small></button>`;
    const row1Btns = TOOLS.slice(0, 10).map(btnHtml).join('');
    const row2Btns = TOOLS.slice(10).map(btnHtml).join('');
    const colorBtns = Object.entries(COLORS).map(([n, hex]) =>
      `<button type="button" data-c="${hex}" title="${n}" aria-label="${n}" style="background:${hex}"></button>`
    ).join('');
    const sizeBtns = [[0.6, 'Fine', 5], [1, 'Medium', 9], [2, 'Bold', 14]].map(([v, n, d]) =>
      `<button type="button" data-s="${v}" title="${n} ([ and ])" aria-label="${n} size"><i style="width:${d}px;height:${d}px"></i></button>`
    ).join('');

    bar.innerHTML =
      row1Btns +
      row2Btns +
      '<span class="sk-sep" data-sk-csep></span>' +
      colorBtns +
      '<span class="sk-sep"></span>' +
      sizeBtns +
      '<button type="button" class="sk-more-btn" data-sk-more title="More tools" aria-expanded="true">••• More</button>' +
      '<button type="button" data-sk-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>' +
      '<button type="button" data-sk-act="clear" title="Clear sketch">Clear</button>';

    editorPane.appendChild(bar);

    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.hidden = true;
    editorPane.appendChild(fileInput);

    const q = s => layer.querySelector(s);
    const ink = q('[data-sk-ink]');
    const ov = q('[data-sk-ov]');
    const [cx, ox] = [ink, ov].map(c => {
      c.width = W * K;
      c.height = H * K;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.scale(K, K);
      return ctx;
    });

    refs = {
      pageBox,
      surface: q('[data-sk-surface]'),
      imgs: q('[data-sk-imgs]'),
      ink, ov, cx, ox,
      texts: q('[data-sk-texts]'),
      ring: q('[data-sk-ring]')
    };

    bindEvents();
    new ResizeObserver(syncScale).observe(pageBox);
    syncScale();
    return true;
  }

  function syncScale() {
    if (!refs || !refs.pageBox) return;
    const width = refs.pageBox.clientWidth;
    if (!width) return;
    const scale = width / W;
    refs.surface.style.transform = `scale(${scale})`;
  }

  function clearOverlay() {
    if (!refs) return;
    refs.ox.save();
    refs.ox.setTransform(1, 0, 0, 1, 0, 0);
    refs.ox.clearRect(0, 0, refs.ov.width, refs.ov.height);
    refs.ox.restore();
    refs.ov.hidden = true;
  }

  function snap() {
    return {
      ink: data.ink,
      images: data.images.map(o => ({ ...o })),
      texts: data.texts.map(o => ({ ...o }))
    };
  }

  function persistNow() {
    const empty = !data.images.length && !data.texts.some(t => String(t.text || '').trim()) && !data.ink;
    if (saveHandler) saveHandler(empty ? null : cloneData(data));
  }

  function commit(inked) {
    if (inked) {
      data.ink = canvasHasInk() ? refs.ink.toDataURL('image/png') : '';
    }
    if (lastSnap) {
      hist.push(lastSnap);
      if (hist.length > 40) hist.shift();
    }
    redo = [];
    lastSnap = snap();
    persistNow();
  }

  function travel(from, to) {
    if (!from.length) return;
    to.push(snap());
    data = cloneData(from.pop());
    lastSnap = snap();
    sel = null;
    renderContent();
    persistNow();
  }

  function loadInk() {
    const id = ++loadId;
    refs.cx.clearRect(0, 0, W, H);
    if (!data.ink) return;
    const img = new Image();
    img.onload = () => {
      if (id === loadId) refs.cx.drawImage(img, 0, 0, W, H);
    };
    img.src = data.ink;
  }

  function placeItem(el, o) {
    Object.assign(el.style, {
      left: o.x + 'px',
      top: o.y + 'px',
      ...(o.src ? { width: o.w + 'px', height: o.h + 'px' } : { fontSize: o.s + 'px', color: o.color })
    });
  }

  function selectItem(id) {
    sel = id;
    refs.surface.querySelectorAll('.sk-item').forEach(e => {
      e.classList.toggle('sk-sel', e.dataset.id === id);
    });
  }

  function removeItem(id) {
    data.images = data.images.filter(o => o.id !== id);
    data.texts = data.texts.filter(o => o.id !== id);
    sel = null;
    commit(false);
    renderItems();
  }

  function editNote(el) {
    const body = el.firstChild;
    if (!body) return;
    body.contentEditable = 'true';
    body.focus();
    const r = document.createRange();
    r.selectNodeContents(body);
    r.collapse(false);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  function makeItem(o) {
    const el = document.createElement('div');
    el.className = 'sk-item ' + (o.src ? '' : 'sk-note' + (o.hand ? ' sk-hand' : ''));
    el.dataset.id = o.id;
    placeItem(el, o);
    el.style.setProperty('--tilt', wob(o.id) * 14 + 'deg');

    let body;
    if (o.src) {
      body = new Image();
      body.src = o.src;
      body.alt = 'Placed image';
    } else {
      body = document.createElement('div');
      body.textContent = o.text;
    }

    const acts = document.createElement('div');
    acts.className = 'sk-acts';
    const addBtn = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.onclick = fn;
      acts.append(b);
    };
    const redraw = () => { commit(false); renderItems(); selectItem(o.id); };

    if (o.src) {
      addBtn(o.locked ? 'Unlock' : 'Lock', () => { o.locked = !o.locked; redraw(); });
    } else {
      addBtn(o.hand ? 'Clean font' : 'Serif italic', () => { o.hand = !o.hand; redraw(); });
      addBtn('A−', () => { o.s = Math.max(12, o.s - 2); redraw(); });
      addBtn('A+', () => { o.s = Math.min(72, o.s + 2); redraw(); });
    }
    addBtn('Delete', () => removeItem(o.id));
    el.append(body, acts);

    let grip = null;
    if (o.src && !o.locked) {
      grip = document.createElement('div');
      grip.className = 'sk-grip';
      el.append(grip);
    }

    el.onpointerdown = e => {
      if (!active) return;
      e.stopPropagation();
      if (e.button !== 0 || acts.contains(e.target) || body.isContentEditable) return;
      e.preventDefault();
      document.activeElement?.blur?.();
      selectItem(o.id);
      if (o.locked) return;
      el.setPointerCapture(e.pointerId);
      const a = pt(e);
      const start = { ...o };
      const resizing = e.target === grip;
      let moved = false;
      el.onpointermove = m => {
        const b = pt(m);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        moved = moved || Math.hypot(dx, dy) > 2;
        if (!moved) return;
        if (resizing) {
          o.w = Math.max(40, start.w + dx);
          o.h = o.w * start.h / start.w;
        } else {
          o.x = Math.max(0, Math.min(W - 30, start.x + dx));
          o.y = Math.max(0, Math.min(H - 30, start.y + dy));
        }
        placeItem(el, o);
      };
      el.onpointerup = el.onpointercancel = () => {
        el.onpointermove = null;
        if (moved) commit(false);
      };
    };

    if (!o.src) {
      el.ondblclick = () => { if (active) editNote(el); };
      body.onblur = () => {
        body.contentEditable = 'false';
        const v = (body.innerText || '').replace(/\n$/, '');
        if (!v.trim()) return removeItem(o.id);
        if (v !== o.text) {
          o.text = v;
          commit(false);
        }
      };
    }

    return el;
  }

  function renderItems() {
    refs.imgs.replaceChildren(...data.images.map(makeItem));
    refs.texts.replaceChildren(...data.texts.map(makeItem));
    selectItem(sel);
  }

  function renderContent() {
    loadInk();
    renderItems();
    layer.hidden = !active && !hasContent();
    syncScale();
  }

  function pt(e) {
    const r = refs.surface.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * W) / r.width,
      y: ((e.clientY - r.top) * H) / r.height
    };
  }

  function syncMoreAria() {
    const moreBtn = bar?.querySelector('[data-sk-more]');
    if (moreBtn) moreBtn.setAttribute('aria-expanded', String(bar.classList.contains('sk-more')));
  }

  function setTool(t) {
    if (t === 'img') {
      fileInput.click();
      return;
    }
    tool = t;
    document.activeElement?.blur?.();
    selectItem(null);
    layer.classList.toggle('sk-pick', t === 'v');
    layer.classList.toggle('sk-typing', t === 't');
    if ('cwroal'.includes(t)) {
      bar.classList.add('sk-more');
      syncMoreAria();
    }
    bar.querySelectorAll('[data-t]').forEach(b => {
      const on = b.dataset.t === t;
      b.classList.toggle('sk-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const showColors = t !== 'v' && t !== 'e';
    bar.querySelectorAll('[data-c]').forEach(b => { b.hidden = !showColors; });
    const csep = bar.querySelector('[data-sk-csep]');
    if (csep) csep.hidden = !showColors;
  }

  function setColor(c) {
    color = c;
    bar.querySelectorAll('[data-c]').forEach(b => {
      const on = b.dataset.c === c;
      b.style.boxShadow = on ? '0 0 0 2px #F8F3E7, 0 0 0 4px #2B2A33' : '';
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function setSize(v) {
    size = v;
    bar.querySelectorAll('[data-s]').forEach(b => {
      const on = Number(b.dataset.s) === v;
      b.classList.toggle('sk-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function strokeStyle(x, w) {
    x.strokeStyle = color;
    x.lineWidth = w;
    x.lineCap = x.lineJoin = 'round';
  }

  function strokePath(x, pts) {
    x.beginPath();
    x.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) x.lineTo(pts[i].x, pts[i].y);
    x.stroke();
  }

  function drawShape(x, a, b, seed, activeTool) {
    let n = seed;
    const j = () => (((n = (n * 16807) % 2147483647) / 2147483647) - 0.5) * 5;
    const rough = (p, q) => {
      for (let k = 0; k < 2; k++) {
        x.beginPath();
        x.moveTo(p.x + j(), p.y + j());
        x.quadraticCurveTo((p.x + q.x) / 2 + j() * 1.5, (p.y + q.y) / 2 + j() * 1.5, q.x + j(), q.y + j());
        x.stroke();
      }
    };
    strokeStyle(x, 1.8 * size);
    if (activeTool === 'r') {
      const c = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
      c.forEach((p, i) => rough(p, c[(i + 1) % 4]));
    } else if (activeTool === 'o') {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      for (let k = 0; k < 2; k++) {
        x.beginPath();
        for (let i = 0; i <= 32; i++) {
          const t = (i / 32) * 6.45 + k;
          x[i ? 'lineTo' : 'moveTo'](mx + Math.cos(t) * rx + j() * 0.6, my + Math.sin(t) * ry + j() * 0.6);
        }
        x.stroke();
      }
    } else {
      rough(a, b);
      if (activeTool === 'a') {
        const g = Math.atan2(b.y - a.y, b.x - a.x);
        for (const s of [-0.5, 0.5]) {
          rough(b, { x: b.x - 18 * Math.cos(g + s), y: b.y - 18 * Math.sin(g + s) });
        }
      }
    }
  }

  function crayon(a, b, e) {
    const w = 13 * size * (e && e.pointerType === 'pen' && e.pressure ? 0.6 + 0.8 * e.pressure : 1);
    const r = w / 2;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(L / 1.6));
    const cx = refs.cx;
    cx.save();
    cx.fillStyle = color;
    for (let s = 0; s < n; s++) {
      const x = a.x + ((b.x - a.x) * s) / n;
      const y = a.y + ((b.y - a.y) * s) / n;
      for (let k = 0; k < w * 2.4; k++) {
        const g = Math.random() * 6.283;
        const q = Math.pow(Math.random(), 0.52) * r;
        const px = Math.round(x + Math.cos(g) * q);
        const py = Math.round(y + Math.sin(g) * q);
        const h = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
        if (h - Math.floor(h) < 0.22) continue;
        cx.globalAlpha = 0.4 + Math.random() * 0.5;
        cx.fillRect(px, py, 1.6, 1.6);
      }
    }
    cx.restore();
  }

  function drawWax(x, a, b, seed) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 3) return;
    const ux = (b.x - a.x) / L;
    const uy = (b.y - a.y) / L;
    const h = 21 * size;
    const N = Math.round(h * 0.8);
    x.save();
    x.strokeStyle = color;
    x.lineCap = 'butt';
    x.globalAlpha = 0.75;
    x.lineWidth = h * 0.86;
    x.beginPath();
    for (let s = 0; ; s += 5) {
      const t = Math.min(s, L);
      const o = Math.sin(t / 41 + seed) * 1.8 + Math.sin(t / 13 + seed * 3) * 0.8;
      x[s ? 'lineTo' : 'moveTo'](a.x + ux * t - uy * o, a.y + uy * t + ux * o);
      if (t === L) break;
    }
    x.stroke();
    x.globalCompositeOperation = 'destination-out';
    x.fillStyle = x.createPattern(getToothCanvas(), 'repeat');
    x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < N; i++) {
      let n = ((seed + i * 7919) % 2147483646) + 1;
      const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
      r(); r();
      const off = (i / (N - 1) - 0.5) * h + (r() - 0.5) * 2.5;
      const edge = i < 3 || i > N - 4;
      const end = L + (r() - 0.5) * 14;
      let s = (r() - 0.5) * 14;
      while (s < end) {
        const t = Math.min(end, s + 3 + r() * 7);
        const bend = q => off + Math.sin(q / 41 + seed) * 1.8 + Math.sin(q / 13 + seed * 3) * 0.8 + (r() - 0.5) * 1.3;
        const o = bend(s);
        const q = bend(t);
        if (r() > (edge ? 0.45 : 0.1)) {
          x.globalAlpha = (edge ? 0.3 : 0.45) + r() * 0.55;
          x.lineWidth = 0.8 + r() * 2;
          x.beginPath();
          x.moveTo(a.x + ux * s - uy * o, a.y + uy * s + ux * o);
          x.lineTo(a.x + ux * t - uy * q, a.y + uy * t + ux * q);
          x.stroke();
        }
        s = t;
      }
    }
    x.restore();
  }

  function strokeWidth(e, a, b) {
    const k = e.pointerType === 'pen' && e.pressure
      ? 0.35 + 1.3 * e.pressure
      : Math.max(0.65, Math.min(1.3, 1.3 - Math.hypot(b.x - a.x, b.y - a.y) / 40));
    return 2.6 * size * k;
  }

  function straight(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (tool === 'r' || tool === 'o') {
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      return { x: a.x + Math.sign(dx) * m, y: a.y + Math.sign(dy) * m };
    }
    const g = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const L = Math.hypot(dx, dy);
    return { x: a.x + Math.cos(g) * L, y: a.y + Math.sin(g) * L };
  }

  function updateRing(e) {
    const p = pt(e);
    const s = tool === 'e' ? 24 * size : tool === 'h' ? 20 * size : tool === 'c' ? 13 * size : 2.6 * size + 3;
    refs.ring.hidden = !active || tool === 't' || tool === 'v' || e.pointerType === 'touch';
    Object.assign(refs.ring.style, {
      left: p.x + 'px',
      top: p.y + 'px',
      width: s + 'px',
      height: s + 'px'
    });
  }

  function handleMove(e) {
    let p = pt(e);
    drawState.moved = true;
    const cx = refs.cx;
    const ox = refs.ox;
    if (tool === 'p' || tool === 'e') {
      drawState.raw = p;
      if (tool === 'p') {
        p = { x: drawState.p.x + (p.x - drawState.p.x) * 0.65, y: drawState.p.y + (p.y - drawState.p.y) * 0.65 };
        drawState.w += (strokeWidth(e, drawState.p, p) - drawState.w) * 0.25;
      }
      cx.save();
      strokeStyle(cx, tool === 'e' ? 24 * size : drawState.w);
      if (tool === 'e') cx.globalCompositeOperation = 'destination-out';
      const m = { x: (drawState.p.x + p.x) / 2, y: (drawState.p.y + p.y) / 2 };
      cx.beginPath();
      cx.moveTo(drawState.mid.x, drawState.mid.y);
      cx.quadraticCurveTo(drawState.p.x, drawState.p.y, m.x, m.y);
      cx.stroke();
      cx.restore();
      drawState.mid = m;
    } else if (tool === 'c') {
      crayon(drawState.p, p, e);
    } else if (tool === 'w') {
      const q = drawState.wave;
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      const L = Math.hypot(dx, dy);
      if (L < 6) return;
      const pts = [];
      for (let s = 0; s <= L; s += 1.5) {
        const f = s / L;
        const h = Math.sin((drawState.dist + s) * Math.PI / 8) * 3.5;
        pts.push({ x: q.x + dx * f - (dy / L) * h, y: q.y + dy * f + (dx / L) * h });
      }
      const end = Math.sin((drawState.dist + L) * Math.PI / 8) * 3.5;
      pts.push({ x: p.x - (dy / L) * end, y: p.y + (dx / L) * end });
      strokeStyle(cx, 2 * size);
      strokePath(cx, pts);
      drawState.dist += L;
      drawState.wave = p;
    } else {
      clearOverlay();
      refs.ov.hidden = false;
      const endPt = e.shiftKey ? straight(drawState.a, p) : p;
      drawState.endPt = endPt;
      if (tool === 'h') drawWax(ox, drawState.a, p, drawState.seed);
      else drawShape(ox, drawState.a, endPt, drawState.seed, tool);
    }
    drawState.p = p;
  }

  function finishStroke(e) {
    if (!drawState || e.pointerId !== drawState.id) return;
    const cx = refs.cx;
    if (tool === 'p' || tool === 'e') {
      cx.save();
      strokeStyle(cx, tool === 'e' ? 24 * size : drawState.w);
      if (tool === 'e') cx.globalCompositeOperation = 'destination-out';
      strokePath(cx, [drawState.mid, drawState.raw || { x: drawState.p.x + 0.01, y: drawState.p.y }]);
      cx.restore();
    } else if (drawState.moved && tool !== 'w') {
      if (tool === 'h') {
        const scratch = document.createElement('canvas');
        scratch.width = W * K;
        scratch.height = H * K;
        const sx = scratch.getContext('2d');
        sx.scale(K, K);
        drawWax(sx, drawState.a, drawState.p, drawState.seed);
        cx.save();
        cx.globalAlpha = 0.55;
        cx.globalCompositeOperation = 'multiply';
        cx.drawImage(scratch, 0, 0, W, H);
        cx.restore();
      } else {
        cx.save();
        drawShape(cx, drawState.a, drawState.endPt || drawState.p, drawState.seed, tool);
        cx.restore();
      }
    }
    if (tool === 'c' && !drawState.moved) crayon(drawState.a, drawState.a);
    const changed = drawState.moved || tool === 'c' || tool === 'p' || tool === 'e';
    drawState = null;
    clearOverlay();
    if (changed) commit(true);
  }

  function addImage(file, at) {
    if (!file?.type?.startsWith('image/')) return;
    const r = new FileReader();
    r.onload = () => {
      const i = new Image();
      i.onload = () => {
        const k = Math.min(1, 900 / Math.max(i.width, i.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(i.width * k));
        c.height = Math.max(1, Math.round(i.height * k));
        c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
        const s = Math.min(1, 360 / i.width, 420 / i.height);
        const w = i.width * s;
        const h = i.height * s;
        const o = {
          id: uid(),
          src: c.toDataURL('image/webp', 0.82),
          x: at ? Math.max(0, Math.min(at.x, W - w)) : (W - w) / 2,
          y: at ? Math.max(0, Math.min(at.y, H - h)) : 120,
          w, h
        };
        setTool('v');
        data.images.push(o);
        commit(false);
        renderItems();
        selectItem(o.id);
      };
      i.src = r.result;
    };
    r.readAsDataURL(file);
  }

  function bindEvents() {
    refs.ink.addEventListener('pointerdown', e => {
      if (!active) return;
      e.preventDefault();
      if (!e.isPrimary || e.button !== 0 || (!e.clientX && !e.clientY) || drawState) return;
      document.activeElement?.blur?.();
      const p = pt(e);
      if (e.pointerType === 'pen') penSeen = true;
      if (penSeen && e.pointerType === 'touch') return;
      if (tool === 't') {
        const o = { id: uid(), x: p.x, y: p.y, s: 22, hand: true, color, text: '' };
        data.texts.push(o);
        const el = makeItem(o);
        refs.texts.append(el);
        selectItem(o.id);
        setTimeout(() => editNote(el));
        return;
      }
      clearTimeout(calmTimer);
      bar.classList.add('sk-drawing');
      refs.ink.setPointerCapture(e.pointerId);
      drawState = {
        id: e.pointerId,
        a: p, p, mid: p,
        dist: 0, wave: p,
        seed: (1 + Math.random() * 1e6) | 0,
        moved: false,
        w: strokeWidth(e, p, p)
      };
      refs.ov.style.opacity = tool === 'h' ? '0.55' : '1';
      refs.ov.style.mixBlendMode = tool === 'h' ? 'multiply' : 'normal';
      clearOverlay();
    });

    refs.ink.addEventListener('pointermove', e => {
      if (!active) return;
      e.preventDefault();
      updateRing(e);
      if (!drawState || e.pointerId !== drawState.id || !e.isPrimary) return;
      const all = (tool === 'p' || tool === 'e' || tool === 'c') && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const v of all.length ? all : [e]) {
        if (v.clientX || v.clientY) handleMove(v);
      }
    });

    const onUp = e => {
      finishStroke(e);
      clearTimeout(calmTimer);
      calmTimer = setTimeout(() => bar.classList.remove('sk-drawing'), 900);
    };
    refs.ink.addEventListener('pointerup', onUp);
    refs.ink.addEventListener('pointercancel', onUp);
    refs.ink.addEventListener('pointerleave', () => { refs.ring.hidden = true; });
    refs.surface.addEventListener('pointerdown', () => { if (active && tool === 'v') selectItem(null); });

    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.skMore !== undefined) {
        bar.classList.toggle('sk-more');
        syncMoreAria();
        return;
      }
      if (b.dataset.skAct === 'undo') {
        travel(hist, redo);
        return;
      }
      if (b.dataset.skAct === 'clear') {
        refs.cx.clearRect(0, 0, W, H);
        data = blankData();
        sel = null;
        renderItems();
        commit(false);
        return;
      }
      if (b.dataset.s !== undefined) setSize(Number(b.dataset.s));
      else if (b.dataset.c !== undefined) setColor(b.dataset.c);
      else if (b.dataset.t !== undefined) setTool(b.dataset.t);
    });

    fileInput.onchange = e => {
      addImage(e.target.files[0]);
      e.target.value = '';
    };

    window.addEventListener('paste', e => {
      if (!active) return;
      const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
      if (it) {
        e.preventDefault();
        addImage(it.getAsFile());
      }
    });

    window.addEventListener('keydown', e => {
      if (!active) return;
      if (e.target.closest?.('input,select,textarea,[contenteditable="true"]')) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        deactivate();
        return;
      }
      if (e.key === '[') { setSize(size > 1 ? 1 : 0.6); return; }
      if (e.key === ']') { setSize(size < 1 ? 1 : 2); return; }
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z') {
          e.preventDefault();
          e.shiftKey ? travel(redo, hist) : travel(hist, redo);
        } else if (k === 'y') {
          e.preventDefault();
          travel(redo, hist);
        }
        return;
      }
      if ('vpwheroaltc'.includes(k) && k.length === 1) setTool(k);
      if ((k === 'delete' || k === 'backspace') && sel) {
        e.preventDefault();
        removeItem(sel);
      }
    });
  }

  function syncEntry({ entryId = null, sketch = null, onSave = null } = {}) {
    if (!ensureMounted()) return;
    if (entryId !== activeEntryId) {
      if (active) deactivate(false);
      activeEntryId = entryId;
      data = cloneData(sketch);
      hist = [];
      redo = [];
      sel = null;
      lastSnap = snap();
    } else if (!active) {
      data = cloneData(sketch);
      lastSnap = snap();
    }
    saveHandler = onSave;
    renderContent();
  }

  function activate({ onChange = null } = {}) {
    if (!ensureMounted()) return;
    toggleCallback = onChange;
    active = true;
    layer.hidden = false;
    layer.classList.add('sk-active');
    bar.hidden = false;
    bar.classList.remove('sk-drawing');
    bar.classList.add('sk-more');
    syncMoreAria();
    setColor(COLORS['Ai Indigo']);
    setSize(1);
    setTool('p');
    syncScale();
    if (toggleCallback) toggleCallback(true);
  }

  function deactivate(notify = true) {
    if (!layer || !bar) return;
    active = false;
    drawState = null;
    clearTimeout(calmTimer);
    clearOverlay();
    selectItem(null);
    layer.classList.remove('sk-active', 'sk-pick', 'sk-typing');
    refs.ring.hidden = true;
    bar.classList.remove('sk-drawing');
    bar.hidden = true;
    layer.hidden = !hasContent();
    if (notify && toggleCallback) toggleCallback(false);
  }

  function toggle(opts = {}) {
    if (active) {
      deactivate(true);
      return false;
    }
    activate(opts);
    return true;
  }

  function isActive() {
    return active;
  }

  function hasSketch() {
    return hasContent();
  }

  window.FlwrSketch = { syncEntry, activate, deactivate, toggle, isActive, hasSketch };
})();
