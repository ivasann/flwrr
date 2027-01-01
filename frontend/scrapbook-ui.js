/* Additive scrapbook UI enhancer for flwr.
 * Read-only showcase mode: never writes to localStorage, Vault, or /api/journal-vault.
 * Leaves auth, pricing, sync, and sw.js completely untouched. */
/* Self-contained geometric botanical marks matching 01.png (no external import risk) */
function gardenMarkSvg(level) {
  switch (level) {
    case 1:
      return `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><line x1="8" y1="4.2" x2="8" y2="11.8" stroke="var(--garden-1)" stroke-width="1.2" stroke-linecap="round"/></svg>`;
    case 2:
      return `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 12.1V7.9M8 7.9L4.7 4.5M8 7.9L11.3 4.5" stroke="var(--garden-2)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 3:
      return `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="4.8" r="1.85" fill="var(--garden-3)"/><circle cx="11.2" cy="8" r="1.85" fill="var(--garden-3)"/><circle cx="8" cy="11.2" r="1.85" fill="var(--garden-3)"/><circle cx="4.8" cy="8" r="1.85" fill="var(--garden-3)"/></svg>`;
    default:
      return `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="1.4" fill="var(--garden-0)"/></svg>`;
  }
}

const $ = (id) => document.getElementById(id);

const editorPane = $("editor-pane");
const entriesList = $("entries-list");
const gardenGrid = $("garden-grid");
const gardenSampleBtn = $("garden-sample-label");
const saveStatusText = $("save-status-text");
const editorTitle = $("editor-title");
const newEntryBtn = $("new-entry-btn");
const footerStats = $("word-read-stats");

let demoNotes = [];
let demoCardsVisible = false;
let userRequestedSamples = false;
let hadRealEntriesThisSession = false;
let showcaseOpen = false;
let activeDemoId = null;
let renderingDemoCards = false;
const demoSketches = {};
let realSketchHost = null;

function isNight() {
  return document.documentElement.classList.contains("fm-night");
}

function updateSaveLabel() {
  if (saveStatusText && saveStatusText.textContent.trim() === "Saved in this browser") {
    saveStatusText.textContent = "Saved locally";
  }
}

function updateThemeToggleIcon() {
  const darkBtn = $("fm-dark");
  if (!darkBtn) return;
  const night = isNight();
  const label = night ? "Dark mode" : "Light mode";
  const icon = night
    ? `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" aria-hidden="true"><path d="M13 9.8A5.5 5.5 0 1 1 6.2 3a4.4 4.4 0 0 0 6.8 6.8z"/></svg>`
    : `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3"/></svg>`;
  darkBtn.innerHTML = `${icon}<span>${label}</span>`;
}

function ensureTopbarPills() {
  const header = editorPane?.querySelector("header");
  const actions = header?.querySelector(":scope > div:last-child");
  if (!actions || actions.querySelector(".sb-top-pill")) return;

  const aa = document.createElement("button");
  aa.type = "button";
  aa.className = "sb-top-pill sb-top-circle";
  aa.title = "Typography";
  aa.textContent = "Aa";
  aa.addEventListener("click", () => {
    const settingsBtn = $("settings-btn");
    if (settingsBtn) settingsBtn.click();
  });

  const lines = document.createElement("button");
  lines.type = "button";
  lines.className = "sb-top-pill";
  lines.title = "Paper lines";
  lines.textContent = "Lines";
  lines.setAttribute("aria-pressed", String(!editorPane.classList.contains("sb-hide-dots")));
  lines.addEventListener("click", () => {
    const hidden = editorPane.classList.toggle("sb-hide-dots");
    lines.setAttribute("aria-pressed", String(!hidden));
    editorPane.style.removeProperty("background-image");
  });

  actions.prepend(lines, aa);
}

function ensureFloatingDock() {
  if (!editorPane || $("sb-dock")) return;
  const dock = document.createElement("div");
  dock.id = "sb-dock";
  dock.setAttribute("role", "toolbar");
  dock.setAttribute("aria-label", "Drawing dock");
  dock.innerHTML = `
    <button type="button" class="sb-dock-tool" data-tool="move"><svg viewBox="0 0 16 16"><path d="M4 2.5l8 5.2-3.6.8-1.4 3.6z"/></svg>Move</button>
    <button type="button" class="sb-dock-tool active" data-tool="pen"><svg viewBox="0 0 16 16"><path d="M11.8 2.4l1.8 1.8L5.4 12.4 2.8 13l.6-2.6z"/></svg>Pen</button>
    <button type="button" class="sb-dock-tool" data-tool="highlight"><svg viewBox="0 0 16 16"><path d="M9.5 2.5l4 4-6.2 6.2H3.3v-4z"/><line x1="2.5" y1="13.8" x2="13.5" y2="13.8"/></svg>Highlight</button>
    <button type="button" class="sb-dock-tool" data-tool="erase"><svg viewBox="0 0 16 16"><path d="M6 13H3l-1-1 7.2-7.2 4 4L7.8 13z"/></svg>Erase</button>
    <button type="button" class="sb-dock-tool" data-tool="write"><svg viewBox="0 0 16 16"><path d="M3 4.5h10M8 4.5v8M5.8 12.5h4.4"/></svg>Write</button>
    <button type="button" class="sb-dock-tool" data-tool="photo"><svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="1.4"/><circle cx="5.5" cy="6.2" r="1"/><path d="M2.5 11.5l3.5-3.2 2.5 2.2 2.2-1.8 2.8 2.8"/></svg>Photo</button>
    <div class="sb-dock-sep"></div>
    <div class="sb-swatch-row">
      <button type="button" class="sb-swatch" style="background:#D98C9B;" aria-label="Rose ink"></button>
      <button type="button" class="sb-swatch" style="background:#7FA06E;" aria-label="Sage ink"></button>
      <button type="button" class="sb-swatch active" style="background:#56768A;" aria-label="Slate ink"></button>
      <button type="button" class="sb-swatch" style="background:#D97B59;" aria-label="Terracotta ink"></button>
      <button type="button" class="sb-swatch" style="background:#9A8AD4;" aria-label="Lavender ink"></button>
    </div>
    <div class="sb-dock-sep"></div>
    <div class="sb-stroke-row">
      <button type="button" class="sb-stroke-btn" aria-label="Fine stroke"><span class="sb-stroke-dot" style="width:4px;height:4px;"></span></button>
      <button type="button" class="sb-stroke-btn active" aria-label="Medium stroke"><span class="sb-stroke-dot" style="width:7px;height:7px;"></span></button>
      <button type="button" class="sb-stroke-btn" aria-label="Bold stroke"><span class="sb-stroke-dot" style="width:10px;height:10px;"></span></button>
    </div>
    <div class="sb-dock-sep"></div>
    <button type="button" class="dock-more"><span style="letter-spacing:1px;line-height:1;">•••</span><span>More</span></button>
  `;
  dock.querySelectorAll(".sb-dock-tool").forEach((btn) => {
    btn.addEventListener("click", () => {
      dock.querySelectorAll(".sb-dock-tool").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });
  dock.querySelectorAll(".sb-swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      dock.querySelectorAll(".sb-swatch").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });
  dock.querySelectorAll(".sb-stroke-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      dock.querySelectorAll(".sb-stroke-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });
  editorPane.appendChild(dock);
}

function ensureShowcaseContainer() {
  if (!editorPane) return null;
  let el = editorPane.querySelector(".sb-showcase-view");
  if (!el) {
    el = document.createElement("div");
    el.className = "sb-showcase-view";
    el.setAttribute("aria-label", "Read-only showcase entry");
    const footer = editorPane.querySelector(":scope > footer");
    if (footer) {
      editorPane.insertBefore(el, footer);
    } else {
      editorPane.appendChild(el);
    }
  }
  return el;
}

let renderingGarden = false;
window.flwrRenderGardenMarks = renderGardenMarks;
function renderGardenMarks() {
  if (!gardenGrid || renderingGarden || gardenGrid.dataset.flwrCal === "1") return;
  const children = gardenGrid.children;
  if (
    children.length === 35 &&
    gardenGrid.querySelectorAll(".sb-garden-cell").length === 35
  ) {
    return;
  }
  renderingGarden = true;
  // Exact 7x5 pattern from 01.png (0=dot, 1=stem, 2=Y-sprout, 3=4-petal blossom)
  const levels = [
    1,0,3,0,3,0,2,
    0,0,0,0,3,1,0,
    2,0,1,3,0,3,1,
    0,1,0,2,0,1,0,
    2,3,1,2,1,0,3
  ];
  const wordsMap = [
    64,0,318,0,342,0,190,
    0,0,0,0,295,85,0,
    174,0,92,360,0,410,70,
    0,76,0,205,0,88,0,
    180,330,110,224,95,0,402
  ];
  const tip = $("garden-tooltip");
  gardenGrid.classList.add("sb-garden-ready");
  gardenGrid.innerHTML = levels
    .map((lvl, i) => `<button type="button" class="sb-garden-cell" data-idx="${i}" aria-label="${i < 4 ? "Nov " + (27 + i) : "Dec " + (i - 3)}">${gardenMarkSvg(lvl)}</button>`)
    .join("");
  gardenGrid.querySelectorAll(".sb-garden-cell").forEach((cell) => {
    cell.addEventListener("mouseenter", () => {
      if (!tip) return;
      const i = Number(cell.dataset.idx);
      const label = i < 4 ? `Nov ${27 + i}` : `Dec ${i - 3}`;
      tip.textContent = `${label} · ${wordsMap[i] ? wordsMap[i] + " words" : "rest day"}`;
      tip.style.opacity = "1";
    });
    cell.addEventListener("mouseleave", () => {
      if (tip) tip.style.opacity = "0";
    });
  });
  renderingGarden = false;
}

function hasRealEntries() {
  if (!entriesList) return false;
  const found = entriesList.querySelectorAll(".fm-card, .fx-wrap").length > 0;
  if (found) hadRealEntriesThisSession = true;
  return found;
}

function isFilteredView() {
  const searchEl = $("search-input") || document.querySelector('#left-sidebar input[type="search"], input[placeholder*="Search" i]');
  if (searchEl && searchEl.value && searchEl.value.trim().length > 0) return true;

  const activeNav = document.querySelectorAll(
    '#left-sidebar [aria-current="page"], #left-sidebar [aria-pressed="true"], #left-sidebar .is-active, #left-sidebar .active, #left-sidebar [data-active="true"]'
  );
  for (const el of activeNav) {
    if (el === gardenSampleBtn) continue;
    const t = (el.textContent || "").toLowerCase();
    if (/\b(fav|favourites|favorites|starred|on this day|library|search)\b/.test(t)) {
      return true;
    }
  }

  const headerScope = entriesList?.parentElement || document;
  const heading = headerScope.querySelector("h1, h2, h3, [data-list-heading], #list-title, #entries-heading");
  if (heading) {
    const ht = (heading.textContent || "").toLowerCase();
    if (/\b(fav|favourites|favorites|starred|on this day|library|search)\b/.test(ht)) {
      return true;
    }
  }
  return false;
}

function shouldShowDemoCards() {
  if (!demoCardsVisible || !demoNotes.length) return false;
  if (isFilteredView()) return false;
  const real = hasRealEntries();
  if (userRequestedSamples) return true;
  return !real && !hadRealEntriesThisSession;
}

function removeDemoCards() {
  entriesList?.querySelector(".sb-demo-cards")?.remove();
}


function attachSketchLayerTo(host) {
  const layer = document.getElementById("flwr-sketch-layer");
  if (!layer || !host) return;
  if (!realSketchHost) {
    realSketchHost = editorPane?.querySelector(".gi-writing-canvas > div, .flex-1.overflow-y-auto > div") || layer.parentElement;
  }
  host.style.position = "relative";
  if (layer.parentElement !== host) {
    host.appendChild(layer);
  }
}

function exitShowcaseEditor() {
  showcaseOpen = false;
  activeDemoId = null;
  editorPane?.classList.remove("sb-showcase-mode");
  if (realSketchHost) attachSketchLayerTo(realSketchHost);
  renderShowcaseCards();
}

function renderShowcaseCards() {
  if (!entriesList || renderingDemoCards) return;
  if (!shouldShowDemoCards()) {
    removeDemoCards();
    return;
  }
  renderingDemoCards = true;
  let wrap = entriesList.querySelector(".sb-demo-cards");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "sb-demo-cards";
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "8px";
    entriesList.appendChild(wrap);
  } else if (wrap.parentElement === entriesList && entriesList.lastElementChild !== wrap) {
    entriesList.appendChild(wrap);
  }
  const dividerHtml = hasRealEntries()
    ? `<div class="sb-demo-divider" style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.55;padding:12px 10px 4px;">Sample pages</div>`
    : "";
  wrap.innerHTML = dividerHtml + demoNotes
    .map(
      (n) => `
      <button type="button" class="sb-entry-card ${n.id === activeDemoId ? "active" : ""}" data-tone="${n.tone}" data-id="${n.id}">
        <div class="sb-entry-card-top">
          <span class="sb-entry-card-title">${n.title}</span>
          <span class="sb-entry-card-dots">•••</span>
        </div>
        <div class="sb-entry-card-meta">${n.shortDate} · ${n.words} words</div>
        <div class="sb-entry-card-snippet">${n.snippet}</div>
      </button>`
    )
    .join("");
  wrap.querySelectorAll(".sb-entry-card").forEach((btn) => {
    btn.addEventListener("click", () => openShowcaseNote(btn.dataset.id));
  });
  renderingDemoCards = false;
}

function openShowcaseNote(id) {
  const n = demoNotes.find((x) => x.id === id) || demoNotes[0];
  if (!n) return;
  activeDemoId = n.id;
  showcaseOpen = true;
  if (gardenSampleBtn) gardenSampleBtn.dataset.sbActive = "true";
  renderShowcaseCards();

  const view = ensureShowcaseContainer();
  if (!view) return;
  view.innerHTML = `
    <div class="sb-editor-grid">
      <div>
        <div class="sb-entry-date">${n.dateLine}</div>
        <h1 class="sb-entry-title" contenteditable="true" spellcheck="true" aria-label="Entry title">${n.title}</h1>
        <div class="sb-entry-prose" contenteditable="true" spellcheck="true" aria-label="Entry text">${n.proseHtml}</div>
      </div>
      <aside class="scrapbook-stack">
        <figure class="polaroid"><img src="${n.polaroid}" alt=""></figure>
        <div class="botanical-with-stub">
          <img src="${n.botanical}" alt="">
          <span class="paper-stub ${n.stubSide === "right" ? "right" : ""}">${n.stub}</span>
        </div>
      </aside>
    </div>
  `;
  view.querySelector(".sb-exit-showcase")?.addEventListener("click", closeShowcase);
  editorPane.classList.add("sb-showcase-mode");
  const grid = view.querySelector(".sb-editor-grid");
  const sketchBtn = document.getElementById("add-sketch-btn");
  if (sketchBtn) {
    sketchBtn.disabled = false;
    sketchBtn.textContent = window.FlwrSketch?.isActive() ? "Done sketching" : "+ Add sketch";
  }
  window.FlwrSketch?.syncEntry({
    entryId: "demo-" + n.id,
    sketch: demoSketches[n.id] || null,
    onSave: (payload) => {
      demoSketches[n.id] = payload || null;
      return true;
    }
  });
  if (grid) attachSketchLayerTo(grid);
  const titleEl = view.querySelector(".sb-entry-title");
  const proseEl = view.querySelector(".sb-entry-prose");
  const syncDemoEdit = () => {
    if (titleEl) n.title = titleEl.textContent.trim() || "Untitled";
    if (proseEl) {
      n.proseHtml = proseEl.innerHTML;
      const plain = proseEl.textContent.trim();
      n.words = plain ? plain.split(/\s+/).length : 0;
      n.snippet = plain ? plain.slice(0, 48) + (plain.length > 48 ? "..." : "") : "Start writing...";
    }
    if (footerStats) {
      const mins = Math.max(1, Math.round((n.words || 0) / 200));
      footerStats.innerHTML = `<span>${n.words} ${n.words === 1 ? "word" : "words"}</span><span> · ${mins} min read</span>`;
    }
    const cardEl = entriesList?.querySelector(`.sb-entry-card[data-id="${n.id}"]`);
    if (cardEl) {
      const ct = cardEl.querySelector(".sb-entry-card-title");
      const cm = cardEl.querySelector(".sb-entry-card-meta");
      const cs = cardEl.querySelector(".sb-entry-card-snippet");
      if (ct) ct.textContent = n.title;
      if (cm) cm.textContent = `${n.shortDate} · ${n.words} words`;
      if (cs) cs.textContent = n.snippet;
    }
  };
  titleEl?.addEventListener("input", syncDemoEdit);
  proseEl?.addEventListener("input", syncDemoEdit);
  if (footerStats) {
    const mins = Math.max(1, Math.round((n.words || 0) / 200));
    footerStats.innerHTML = `<span>${n.words} ${n.words === 1 ? "word" : "words"}</span><span> · ${mins} min read</span>`;
  }
}

function closeShowcase() {
  demoCardsVisible = false;
  userRequestedSamples = false;
  if (gardenSampleBtn) gardenSampleBtn.dataset.sbActive = "false";
  window.FlwrSketch?.deactivate(false);
  exitShowcaseEditor();
  removeDemoCards();
}

function autoSizeTitle() {
  if (!editorTitle) return;
  editorTitle.style.height = "auto";
  editorTitle.style.height = `${editorTitle.scrollHeight}px`;
}


function ensureFooterIcons() {
  const closeBtn = document.querySelector("#left-sidebar .fx-signout");
  if (closeBtn && !closeBtn.querySelector("svg")) {
    const label = closeBtn.textContent.trim() || "Close journal";
    closeBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true"><path d="M10 4L6 8l4 4"/><line x1="6" y1="8" x2="13" y2="8"/></svg><span>${label}</span>`;
  }
  const settingsBtn = $("settings-btn");
  if (settingsBtn && settingsBtn.querySelector("circle[r='3']")) {
    settingsBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true"><line x1="2.5" y1="5" x2="13.5" y2="5"/><line x1="2.5" y1="11" x2="13.5" y2="11"/><circle cx="6" cy="5" r="1.4" fill="var(--sb-editor-bg, #FFFFFF)"/><circle cx="10" cy="11" r="1.4" fill="var(--sb-editor-bg, #FFFFFF)"/></svg><span>Settings &amp; backup</span>`;
  }
}

function setDockOpen(open) {
  const dock = $("sb-dock");
  const btn = $("sb-add-sketch");
  if (!dock) return;
  dock.classList.toggle("sb-dock-open", open);
  if (btn) {
    btn.setAttribute("aria-pressed", String(open));
    btn.textContent = open ? "Done sketching" : "+ Add sketch";
  }
  if (open) {
    dock.querySelectorAll(".sb-dock-tool").forEach((b) => {
      b.classList.toggle("active", b.dataset.tool === "pen");
    });
  }
}

function ensureAddSketchButton() {
  const footer = editorPane?.querySelector("footer");
  const row = footer?.querySelector(":scope > div");
  if (!row || $("sb-add-sketch")) return;
  const btn = document.createElement("button");
  btn.id = "sb-add-sketch";
  btn.type = "button";
  btn.textContent = "+ Add sketch";
  btn.setAttribute("aria-pressed", "false");
  btn.addEventListener("click", () => {
    const dock = $("sb-dock");
    setDockOpen(!dock?.classList.contains("sb-dock-open"));
  });
  const markBtn = $("mark-passage");
  const focusBtn = $("focus-mode-btn");
  if (markBtn) markBtn.before(btn);
  else if (focusBtn) focusBtn.before(btn);
  else row.appendChild(btn);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("sb-dock")?.classList.contains("sb-dock-open")) {
      setDockOpen(false);
    }
  });
}


function syncRealWordStats() {
  if (showcaseOpen) return;
  const stats = $("word-read-stats");
  const body = $("editor-body");
  if (!stats || !body) return;
  const txt = (body.value || body.textContent || "").trim();
  const words = txt ? txt.split(/\s+/).filter(Boolean).length : 0;
  const mins = Math.max(1, Math.round(words / 200));
  const current = (stats.textContent || "").trim();
  if (!current || current.startsWith("·") || current.startsWith("\u00b7")) {
    stats.textContent = `${words} ${words === 1 ? "word" : "words"} · ${mins} min read`;
  }
}

async function init() {
  let userDismissedShowcase = false;
  updateSaveLabel();
  updateThemeToggleIcon();
  ensureFooterIcons();
  ensureTopbarPills();
  // Real inline sketch extension runs via flwr-sketch.js (#add-sketch-btn)
  renderGardenMarks();
  if (gardenGrid) {
    new MutationObserver(() => renderGardenMarks()).observe(gardenGrid, { childList: true });
  }

  const bodyEl = $("editor-body");
  if (bodyEl) {
    bodyEl.addEventListener("input", syncRealWordStats);
    syncRealWordStats();
  }
  const statsEl = $("word-read-stats");
  if (statsEl) {
    new MutationObserver(syncRealWordStats).observe(statsEl, { childList: true, characterData: true, subtree: true });
  }
  if (editorTitle) {
    editorTitle.addEventListener("input", autoSizeTitle);
    autoSizeTitle();
  }

  new MutationObserver(() => { updateThemeToggleIcon(); ensureFooterIcons(); }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  const sidebarEl = $("left-sidebar");
  if (sidebarEl) {
    let syncingFooter = false;
    new MutationObserver(() => {
      if (syncingFooter) return;
      syncingFooter = true;
      ensureFooterIcons();
      const darkBtn = $("fm-dark");
      if (darkBtn && darkBtn.querySelector("svg")?.getAttribute("viewBox") === "0 0 60 60") {
        updateThemeToggleIcon();
      }
      syncingFooter = false;
    }).observe(sidebarEl, { childList: true, subtree: true });
  }

  if (saveStatusText) {
    new MutationObserver(updateSaveLabel).observe(saveStatusText, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  if (newEntryBtn) {
    newEntryBtn.addEventListener("click", () => {
      userDismissedShowcase = true;
      exitShowcaseEditor();
      setTimeout(renderShowcaseCards, 40);
      requestAnimationFrame(() => {
        setTimeout(() => {
          const title = $("editor-title");
          if (title && title.offsetParent !== null) {
            title.focus();
            autoSizeTitle();
          }
        }, 60);
      });
    });
  }

  const FALLBACK_DEMO_NOTES = [{"id": "n1", "title": "2026 → 2027", "dateLine": "THURSDAY, 24 DECEMBER 2026", "shortDate": "24 Dec", "words": 22, "tone": "blue", "snippet": "– leaving some things behind, keeping the rest...", "polaroid": "./assets/demo/kyoto-street.jpg", "botanical": "./assets/demo/wildflower-transparent.png", "stub": "2027.", "stubSide": "left", "proseHtml": "<p>Not writing a loud list of resolutions this year.</p><p>Just light on wet stone and <span class=\"ink-mark ink-wavy\">a quieter pace<svg class=\"ink-svg\" viewBox=\"0 0 140 8\" preserveAspectRatio=\"none\"><path d=\"M1 5 Q 14 1, 28 5 T 56 5 T 84 5 T 112 5 T 139 4\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\"/></svg></span> before the calendar turns.<span class=\"quiet-caret\"></span></p>"}, {"id": "n2", "title": "Mistakes to Leave Behind", "dateLine": "WEDNESDAY, 23 DECEMBER 2026", "shortDate": "23 Dec", "words": 19, "tone": "mint", "snippet": "– notes on what didn't serve me this year...", "polaroid": "./assets/demo/dusk-window.jpg", "botanical": "./assets/demo/twig-transparent.png", "stub": "no rush.", "stubSide": "left", "proseHtml": "<p>– <span class=\"ink-mark ink-strike\">saying yes just to avoid awkward silence<svg class=\"ink-svg\" viewBox=\"0 0 220 8\" preserveAspectRatio=\"none\"><path d=\"M1 4.5 Q 60 2.5, 120 4.8 T 219 3.6\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\"/></svg></span></p><p>– comparing my <span class=\"ink-mark ink-wavy\">month one to someone else's year five<svg class=\"ink-svg\" viewBox=\"0 0 220 8\" preserveAspectRatio=\"none\"><path d=\"M1 5 Q 18 1, 36 5 T 72 5 T 108 5 T 144 5 T 180 5 T 219 4\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\"/></svg></span></p><p>Just <span class=\"ink-mark ink-box\">honest effort<svg class=\"ink-svg\" viewBox=\"0 0 120 32\" preserveAspectRatio=\"none\"><path d=\"M3 4 C 32 2, 88 2, 117 4 C 118 12, 118 22, 116 28 C 85 30, 32 29, 3 28 C 2 20, 2 11, 3 4 Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.15\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg></span>.<span class=\"quiet-caret\"></span></p>"}, {"id": "n3", "title": "What Actually Worked", "dateLine": "TUESDAY, 22 DECEMBER 2026", "shortDate": "22 Dec", "words": 25, "tone": "lavender", "snippet": "– quiet habits, small wins, what stuck...", "polaroid": "./assets/demo/morning-desk.jpg", "botanical": "./assets/demo/eucalyptus-transparent.png", "stub": "keep.", "stubSide": "right", "proseHtml": "<p>– <span class=\"ink-sage\">walking 30 minutes</span> before checking anything</p><p>– writing down one bad draft instead of overthinking</p><p>– protecting Sundays for <span class=\"ink-mark ink-lav\">people, not screens<svg class=\"ink-svg\" viewBox=\"0 0 160 6\" preserveAspectRatio=\"none\"><path d=\"M1 3.8 Q 48 2.4, 96 4.2 T 159 3.0\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\"/></svg></span></p><p style=\"margin-top:34px;\">Keep it boring. <span class=\"ink-mark ink-box\">Boring compounds.<svg class=\"ink-svg\" viewBox=\"0 0 140 32\" preserveAspectRatio=\"none\"><path d=\"M3 4 C 38 2, 102 2, 137 4 C 138 12, 138 22, 136 28 C 98 30, 38 29, 3 28 C 2 20, 2 11, 3 4 Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.15\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg></span><span class=\"quiet-caret\"></span></p>"}, {"id": "n4", "title": "First Page of January", "dateLine": "SUNDAY, 20 DECEMBER 2026", "shortDate": "20 Dec", "words": 27, "tone": "peach", "snippet": "– starting slow, no resolutions yet...", "polaroid": "./assets/demo/misty-sunrise-bw.jpg", "botanical": "./assets/demo/daisy-transparent.png", "stub": "page 01.", "stubSide": "left", "proseHtml": "<p>No loud goals. No five-year deck.</p><p>Just show up, tell the truth on the page, and build <span class=\"ink-mark ink-wavy\">one quiet thing worth keeping.<svg class=\"ink-svg\" viewBox=\"0 0 220 8\" preserveAspectRatio=\"none\"><path d=\"M1 5 Q 18 1, 36 5 T 72 5 T 108 5 T 144 5 T 180 5 T 219 4\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\"/></svg></span></p><p>See you on Jan 1.<span class=\"quiet-caret\"></span></p>"}];

  try {
    const fetched = await fetch("./demo-notes.json").then((r) => (r.ok ? r.json() : []));
    demoNotes = Array.isArray(fetched) && fetched.length ? fetched : FALLBACK_DEMO_NOTES;
  } catch {
    demoNotes = FALLBACK_DEMO_NOTES;
  }

  entriesList?.addEventListener("click", (e) => {
    const realCard = e.target.closest(".fm-card, .fx-wrap");
    if (realCard && showcaseOpen) {
      userDismissedShowcase = true;
      exitShowcaseEditor();
    }
  });

  if (gardenSampleBtn) {
    gardenSampleBtn.addEventListener("click", () => {
      if (userRequestedSamples && entriesList?.querySelector(".sb-demo-cards")) {
        userDismissedShowcase = true;
        closeShowcase();
      } else {
        userDismissedShowcase = false;
        userRequestedSamples = true;
        demoCardsVisible = true;
        openShowcaseNote(isNight() ? "n4" : "n3");
      }
    });
  }

  // Re-evaluate demo card visibility when switching sidebar views or searching
  document.addEventListener("click", (e) => {
    if (e.target.closest("#left-sidebar button, #left-sidebar a")) {
      setTimeout(() => {
        if (isFilteredView()) {
          removeDemoCards();
          if (showcaseOpen) exitShowcaseEditor();
        } else {
          renderShowcaseCards();
        }
      }, 30);
    }
  });
  const searchEl = $("search-input") || document.querySelector('#left-sidebar input[type="search"], input[placeholder*="Search" i]');
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      if (isFilteredView()) removeDemoCards();
      else renderShowcaseCards();
    });
  }

  renderShowcaseCards();
  // Automatically show all 4 demo entries whenever a new user opens with an empty journal
  function tryAutoShowcase() {
    if (userRequestedSamples && !userDismissedShowcase && !hasRealEntries() && !hadRealEntriesThisSession && !isFilteredView() && demoNotes.length && !showcaseOpen) {
      openShowcaseNote(isNight() ? "n4" : "n3");
    }
  }
  if (entriesList) {
    new MutationObserver(() => {
      const existingDemo = entriesList.querySelector(".sb-demo-cards");
      if (!shouldShowDemoCards()) {
        if (existingDemo) existingDemo.remove();
        tryAutoShowcase();
        return;
      }
      if (!existingDemo) {
        renderShowcaseCards();
      } else if (entriesList.lastElementChild !== existingDemo) {
        entriesList.appendChild(existingDemo);
      }
    }).observe(entriesList, { childList: true });
  }
  // Preload demo Polaroids & botanical PNGs so switching cards never flashes blank
  try {
    (demoNotes || []).forEach(n => {
      if (n.polaroid) { const im = new Image(); im.src = n.polaroid; }
      if (n.botanical) { const im2 = new Image(); im2.src = n.botanical; }
    });
  } catch {}
  setTimeout(renderShowcaseCards, 180);
  setTimeout(tryAutoShowcase, 400);
  setTimeout(tryAutoShowcase, 1000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

/* =========================================================================
   flwr ?v=sb31 — Aesthetic Share Card (1080x1350 JPEG + Print/PDF)
   100% client-side, zero dependencies, never sends notes to any server.
   ========================================================================= */
(function initFlwrShareCard() {
  function getCurrentNote() {
    if (showcaseOpen && activeDemoId) {
      const n = demoNotes.find((x) => x.id === activeDemoId);
      if (n) {
        const tmp = document.createElement("div");
        tmp.innerHTML = n.proseHtml || "";
        return {
          title: n.title || "Untitled",
          date: n.dateLine || n.shortDate || "",
          body: (tmp.innerText || tmp.textContent || "").replace(/\s+\n/g, "\n").trim(),
          polaroid: n.polaroid || ""
        };
      }
    }
    const titleEl = document.getElementById("editor-title");
    const bodyEl = document.getElementById("editor-body");
    const dateEl = document.getElementById("editor-date") || document.querySelector("#editor-pane .fm-date, #editor-pane time");
    return {
      title: (titleEl && titleEl.value ? titleEl.value : "").trim() || (typeof getMomentTitle === "function" ? getMomentTitle() : "Today, quietly"),
      date: (dateEl && dateEl.textContent ? dateEl.textContent : "").trim() || new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).toUpperCase(),
      body: (bodyEl && (bodyEl.value !== undefined ? bodyEl.value : bodyEl.innerText) ? (bodyEl.value !== undefined ? bodyEl.value : bodyEl.innerText) : "").trim() || "A quiet thought worth keeping.",
      polaroid: ""
    };
  }

  function wrapLines(ctx, text, maxW) {
    const out = [];
    String(text || "").split(/\n/).forEach((para) => {
      if (!para.trim()) { out.push(""); return; }
      const words = para.split(/\s+/);
      let line = "";
      words.forEach((w) => {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > maxW && line) {
          out.push(line);
          line = w;
        } else {
          line = test;
        }
      });
      if (line) out.push(line);
    });
    return out;
  }

  function renderShareCanvas(note, theme) {
    const W = 1080, H = 1350;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    const dark = theme === "dark";

    // Outer frame
    ctx.fillStyle = dark ? "#0D0E10" : "#EFECE6";
    ctx.fillRect(0, 0, W, H);

    // Inner editorial card
    const pad = 74, rx = 38;
    const cx = pad, cy = pad, cw = W - pad * 2, ch = H - pad * 2;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, rx);
    ctx.fillStyle = dark ? "#141619" : "#FAFAF7";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(17,19,21,0.08)";
    ctx.stroke();
    ctx.restore();

    // Subtle soft glow in corner
    const g = ctx.createRadialGradient(W * 0.78, H * 0.22, 40, W * 0.78, H * 0.22, 440);
    g.addColorStop(0, dark ? "rgba(215,204,248,0.10)" : "rgba(246,214,184,0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx, cy, cw, ch);

    const tx = cx + 76;
    const maxW = cw - 152;
    let y = cy + 96;

    // Date line
    ctx.fillStyle = dark ? "#7C8087" : "#7F868C";
    ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText((note.date || "").toUpperCase().slice(0, 44), tx, y);
    y += 72;

    // Title
    ctx.fillStyle = dark ? "#F5F5F3" : "#111315";
    ctx.font = '700 58px "Plus Jakarta Sans", system-ui, sans-serif';
    const titleLines = wrapLines(ctx, note.title, maxW).slice(0, 3);
    titleLines.forEach((l) => { ctx.fillText(l, tx, y); y += 72; });
    y += 18;

    // Thin accent rule
    ctx.fillStyle = dark ? "rgba(232,197,140,0.65)" : "rgba(181,107,67,0.55)";
    ctx.fillRect(tx, y, 76, 4);
    y += 58;

    // Body prose
    ctx.fillStyle = dark ? "#D8DBD6" : "#2C3034";
    ctx.font = '400 32px "Plus Jakarta Sans", Georgia, sans-serif';
    const bodyLines = wrapLines(ctx, note.body, maxW);
    const maxBodyY = cy + ch - 140;
    for (const l of bodyLines) {
      if (y > maxBodyY) { ctx.fillText("…", tx, y); break; }
      ctx.fillText(l, tx, y);
      y += l === "" ? 28 : 50;
    }

    // Footer wordmark
    const fy = cy + ch - 68;
    ctx.fillStyle = dark ? "rgba(255,255,255,0.12)" : "rgba(17,19,21,0.10)";
    ctx.fillRect(tx, fy - 38, maxW, 1.5);
    ctx.fillStyle = dark ? "#F5F5F3" : "#111315";
    ctx.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("flwr", tx, fy);
    ctx.fillStyle = dark ? "#7C8087" : "#7F868C";
    ctx.font = '400 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("a space for notes", tx + 72, fy);

    return cv;
  }

  function openShareModal() {
    const existing = document.getElementById("flwr-share-modal");
    if (existing) existing.remove();

    const note = getCurrentNote();
    let theme = document.documentElement.classList.contains("fm-night") ? "dark" : "light";

    const backdrop = document.createElement("div");
    backdrop.id = "flwr-share-modal";
    backdrop.innerHTML = `
      <div class="fsc-dialog" role="dialog" aria-modal="true" aria-label="Share note as JPEG or PDF">
        <div class="fsc-head">
          <h3>Share note</h3>
          <button type="button" class="fsc-close" aria-label="Close">×</button>
        </div>
        <div class="fsc-stage"></div>
        <div class="fsc-actions">
          <div class="fsc-themes" role="group" aria-label="Card theme">
            <button type="button" data-theme="dark" class="${theme === "dark" ? "active" : ""}">Night</button>
            <button type="button" data-theme="light" class="${theme === "light" ? "active" : ""}">Paper</button>
          </div>
          <div class="fsc-btns">
            <button type="button" class="fsc-btn fsc-pdf">Save PDF</button>
            <button type="button" class="fsc-btn fsc-jpg primary">Download JPEG</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(backdrop);

    const stage = backdrop.querySelector(".fsc-stage");
    const draw = () => {
      stage.innerHTML = "";
      const cv = renderShareCanvas(note, theme);
      cv.className = "fsc-preview";
      stage.appendChild(cv);
    };
    draw();

    backdrop.querySelector(".fsc-close").onclick = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });
    backdrop.querySelectorAll("[data-theme]").forEach((b) => {
      b.onclick = () => {
        theme = b.dataset.theme;
        backdrop.querySelectorAll("[data-theme]").forEach((x) => x.classList.toggle("active", x === b));
        draw();
      };
    });

    backdrop.querySelector(".fsc-jpg").onclick = () => {
      const cv = renderShareCanvas(note, theme);
      const a = document.createElement("a");
      const slug = (note.title || "flwr-note").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "flwr-note";
      a.download = slug + ".jpg";
      a.href = cv.toDataURL("image/jpeg", 0.94);
      a.click();
    };

    backdrop.querySelector(".fsc-pdf").onclick = () => {
      const win = window.open("", "_blank");
      if (!win) { window.print(); return; }
      const esc = (s) => String(s || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      const dark = theme === "dark";
      win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(note.title)} — flwr</title>
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;700&display=swap" rel="stylesheet">
        <style>
          @page { size: A4; margin: 18mm; }
          * { box-sizing: border-box; }
          body { margin: 0; font-family: "Plus Jakarta Sans", system-ui, sans-serif; background: ${dark ? "#0D0E10" : "#FAFAF7"}; color: ${dark ? "#F5F5F3" : "#111315"}; padding: 48px 56px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .date { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: ${dark ? "#7C8087" : "#7F868C"}; margin-bottom: 18px; }
          h1 { font-size: 36px; line-height: 1.15; letter-spacing: -0.03em; margin: 0 0 18px; }
          .rule { width: 48px; height: 2px; background: ${dark ? "#E8C58C" : "#B56B43"}; margin-bottom: 28px; }
          .body { font-size: 15.5px; line-height: 1.75; white-space: pre-wrap; color: ${dark ? "#D8DBD6" : "#2C3034"}; max-width: 62ch; }
          footer { margin-top: 64px; padding-top: 18px; border-top: 1px solid ${dark ? "rgba(255,255,255,0.12)" : "rgba(17,19,21,0.10)"}; font-size: 12px; color: ${dark ? "#7C8087" : "#7F868C"}; }
          footer strong { color: ${dark ? "#F5F5F3" : "#111315"}; font-size: 14px; margin-right: 6px; }
        </style></head><body>
        <div class="date">${esc(note.date)}</div>
        <h1>${esc(note.title)}</h1>
        <div class="rule"></div>
        <div class="body">${esc(note.body)}</div>
        <footer><strong>flwr</strong> a space for notes</footer>
        <script>window.onload=()=>setTimeout(()=>window.print(),300);<\/script>
        </body></html>`);
      win.document.close();
    };
  }

  function injectShareButton() {
    const dd = document.getElementById("more-dropdown");
    if (!dd || dd.querySelector("#sb-share-card-btn")) return;
    const btn = document.createElement("button");
    btn.id = "sb-share-card-btn";
    btn.type = "button";
    btn.className = "w-full px-3.5 py-2 text-left text-flwr-body hover:bg-flwr-list flex items-center gap-2.5 transition";
    btn.innerHTML = `<svg width="15" height="15" style="width:15px;height:15px;min-width:15px;flex-shrink:0;" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M12 4v11m0-11 4 4m-4-4-4 4"/></svg><span>Share as JPEG / PDF</span>`;
    btn.onclick = () => {
      dd.classList.add("hidden");
      openShareModal();
    };
    const first = dd.querySelector("button");
    if (first) dd.insertBefore(btn, first);
    else dd.appendChild(btn);
  }

  injectShareButton();
  setTimeout(injectShareButton, 600);
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("#more-btn")) setTimeout(injectShareButton, 10);
  }, true);
})();


/* =========================================================================
   flwr ?v=sb32 — Full-fidelity Share (text + drawings + photos) + Resume write
   ========================================================================= */
(function initFlwrSb32Enhancements() {
  // A. Guarantee user can immediately click & type after closing sketch mode
  document.addEventListener("click", (e) => {
    const skBtn = e.target && e.target.closest && e.target.closest("#add-sketch-btn, #sb-add-sketch");
    if (!skBtn) return;
    setTimeout(() => {
      const layer = document.getElementById("flwr-sketch-layer");
      const tools = document.getElementById("flwr-sketch-tools");
      const isClosed = !tools || tools.hidden || tools.classList.contains("hidden") || getComputedStyle(tools).display === "none";
      const pane = document.getElementById("editor-pane");
      if (pane) pane.classList.toggle("sb-resume-write", isClosed);
      if (isClosed && layer) {
        layer.style.pointerEvents = "none";
        const body = document.getElementById("editor-body");
        if (body) { try { body.focus({ preventScroll: true }); } catch {} }
      } else if (layer) {
        layer.style.pointerEvents = "";
      }
    }, 80);
  }, true);

  // B. Lazy-load html2canvas for pixel-exact capture of drawings + photos + typed text
  function loadHtml2Canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
      s.crossOrigin = "anonymous";
      s.onload = () => resolve(window.html2canvas || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
  }

  // C. Capture active note area (typed text + sketches + highlights + pasted Polaroids!)
  async function captureLiveNoteCanvas(theme) {
    const target = document.querySelector("#editor-pane .sb-showcase-view:not([hidden])")
      || document.querySelector("#editor-pane > .gi-writing-canvas")
      || document.querySelector("#editor-pane > .flex-1.overflow-y-auto")
      || document.getElementById("editor-pane");
    const h2c = await loadHtml2Canvas();
    if (!h2c || !target) return null;

    const dark = theme === "dark";
    // Temporarily hide floating toolbar/caret during snapshot
    const tools = document.getElementById("flwr-sketch-tools");
    const prevTools = tools ? tools.style.visibility : "";
    if (tools) tools.style.visibility = "hidden";
    const hdr = target.closest("#editor-pane")?.querySelector("header");
    const ftr = target.closest("#editor-pane")?.querySelector("footer");
    const prevH = hdr ? hdr.style.visibility : "";
    const prevF = ftr ? ftr.style.visibility : "";
    if (hdr && target.id === "editor-pane") hdr.style.visibility = "hidden";
    if (ftr && target.id === "editor-pane") ftr.style.visibility = "hidden";

    try {
      const shot = await h2c(target, {
        backgroundColor: dark ? "#0D0E10" : "#FAFAF7",
        scale: 2.5,
        useCORS: true,
        allowTaint: true,
        logging: false,
        windowHeight: Math.max(target.scrollHeight, target.clientHeight),
        onclone: (clonedDoc) => {
          // Convert <textarea> elements into pixel-identical pre-wrap <div>s so html2canvas NEVER collapses line breaks!
          const origTAs = document.querySelectorAll("textarea");
          const cloneTAs = clonedDoc.querySelectorAll("textarea");
          cloneTAs.forEach((ta, i) => {
            const orig = origTAs[i];
            const cs = orig ? getComputedStyle(orig) : clonedDoc.defaultView.getComputedStyle(ta);
            const div = clonedDoc.createElement("div");
            div.textContent = orig ? orig.value : ta.value;
            const rect = orig ? orig.getBoundingClientRect() : null;
            div.style.cssText = [
              "display:block",
              "box-sizing:border-box",
              "white-space:pre-wrap",
              "word-break:break-word",
              "overflow-wrap:break-word",
              "overflow:visible",
              "background:transparent",
              "border:0",
              "margin:" + cs.margin,
              "padding:" + cs.padding,
              "width:" + (rect && rect.width ? rect.width + "px" : cs.width),
              "min-height:" + (rect && rect.height ? rect.height + "px" : cs.height),
              "font-family:" + cs.fontFamily,
              "font-size:" + cs.fontSize,
              "font-weight:" + cs.fontWeight,
              "font-style:" + cs.fontStyle,
              "line-height:" + cs.lineHeight,
              "letter-spacing:" + cs.letterSpacing,
              "color:" + cs.color,
              "text-align:" + cs.textAlign,
              "position:relative",
              "z-index:2"
            ].join(";");
            ta.parentNode && ta.parentNode.replaceChild(div, ta);
          });
          // Hide blinking carets cleanly in clone
          clonedDoc.querySelectorAll(".quiet-caret").forEach(c => { c.style.display = "none"; });
        }
      });

      // Instagram-ready editorial poster mat with subtle ambient glow, deep shadow & crisp flwr footer
      const padX = Math.round(shot.width * 0.085);
      const padTop = Math.round(shot.width * 0.085);
      const footH = 128;
      const padBot = Math.round(shot.width * 0.095);
      const cardW = shot.width;
      const cardH = shot.height + footH;
      const out = document.createElement("canvas");
      out.width = cardW + padX * 2;
      out.height = cardH + padTop + padBot;
      const ctx = out.getContext("2d");

      // Rich aesthetic backdrop mat (subtle moody gradient)
      const bg = ctx.createLinearGradient(0, 0, out.width, out.height);
      if (dark) {
        bg.addColorStop(0, "#15171C");
        bg.addColorStop(0.5, "#0B0C0F");
        bg.addColorStop(1, "#18141A");
      } else {
        bg.addColorStop(0, "#F3EFE9");
        bg.addColorStop(0.5, "#E8E3DC");
        bg.addColorStop(1, "#EFEAE4");
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, out.width, out.height);

      // Soft ambient glow behind top-right corner of card
      const glow = ctx.createRadialGradient(out.width * 0.78, out.height * 0.2, 60, out.width * 0.78, out.height * 0.2, out.width * 0.6);
      glow.addColorStop(0, dark ? "rgba(215, 204, 248, 0.14)" : "rgba(232, 197, 168, 0.28)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, out.width, out.height);

      // Deep realistic elevation shadow under the card
      const rx = 44;
      ctx.save();
      ctx.shadowColor = dark ? "rgba(0,0,0,0.68)" : "rgba(17,19,21,0.16)";
      ctx.shadowBlur = 72;
      ctx.shadowOffsetY = 28;
      ctx.beginPath();
      ctx.roundRect(padX, padTop, cardW, cardH, rx);
      ctx.fillStyle = dark ? "#0D0E10" : "#FAFAF7";
      ctx.fill();
      ctx.restore();

      // Draw actual captured note (text + highlights + drawings + Polaroids) clipped to card
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX, padTop, cardW, cardH, rx);
      ctx.clip();
      ctx.drawImage(shot, padX, padTop);

      // Clean generous footer bar inside the poster card
      const fy = padTop + shot.height + 76;
      const fx = padX + 76;
      ctx.fillStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(17,19,21,0.08)";
      ctx.fillRect(fx, padTop + shot.height + 16, cardW - 152, 2);
      ctx.fillStyle = dark ? "#F5F5F3" : "#111315";
      ctx.font = '700 42px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText("flwr", fx, fy);
      ctx.fillStyle = dark ? "#8B8E92" : "#6B7279";
      ctx.font = '400 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText("a space for notes", fx + 104, fy);
      ctx.restore();

      // Crisp hairline border around framed card
      ctx.beginPath();
      ctx.roundRect(padX, padTop, cardW, cardH, rx);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = dark ? "rgba(255,255,255,0.12)" : "rgba(17,19,21,0.09)";
      ctx.stroke();

      return out;
    } catch {
      return null;
    } finally {
      if (tools) tools.style.visibility = prevTools;
      if (hdr && target.id === "editor-pane") hdr.style.visibility = prevH;
      if (ftr && target.id === "editor-pane") ftr.style.visibility = prevF;
    }
  }

  // D. Override Share button click to capture EXACT drawings + photos + text into JPEG or PDF
  document.addEventListener("click", async (e) => {
    const shareBtn = e.target && e.target.closest && e.target.closest("#sb-share-card-btn");
    if (!shareBtn) return;
    setTimeout(async () => {
      const modal = document.getElementById("flwr-share-modal");
      if (!modal) return;
      const stage = modal.querySelector(".fsc-stage");
      const getTheme = () => modal.querySelector("[data-theme].active")?.dataset.theme || "dark";

      async function refreshLiveShot() {
        const shot = await captureLiveNoteCanvas(getTheme());
        if (!shot) return;
        stage.innerHTML = "";
        shot.className = "fsc-preview";
        stage.appendChild(shot);
        modal._lastShot = shot;
      }

      const hint = document.createElement("div");
      hint.className = "fsc-note-hint";
      hint.textContent = "Includes your typed text, highlights, sketches & pasted photos";
      stage.after(hint);

      refreshLiveShot();
      modal.querySelectorAll("[data-theme]").forEach((b) => b.addEventListener("click", () => setTimeout(refreshLiveShot, 40)));

      const jpgBtn = modal.querySelector(".fsc-jpg");
      if (jpgBtn) {
        jpgBtn.onclick = async () => {
          const cv = modal._lastShot || await captureLiveNoteCanvas(getTheme());
          if (!cv) return;
          const title = (document.getElementById("editor-title")?.value || "flwr-note").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "flwr-note";
          const a = document.createElement("a");
          a.download = title + ".jpg";
          a.href = cv.toDataURL("image/jpeg", 0.94);
          a.click();
        };
      }

      const pdfBtn = modal.querySelector(".fsc-pdf");
      if (pdfBtn) {
        pdfBtn.onclick = async () => {
          const cv = modal._lastShot || await captureLiveNoteCanvas(getTheme());
          if (!cv) { window.print(); return; }
          const dataUrl = cv.toDataURL("image/jpeg", 0.95);
          const win = window.open("", "_blank");
          if (!win) { window.print(); return; }
          win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>flwr note</title>
            <style>@page{margin:8mm;}body{margin:0;background:${getTheme()==="dark"?"#090A0C":"#EFECE6"};display:flex;justify-content:center;align-items:flex-start;min-height:100vh;-webkit-print-color-adjust:exact;print-color-adjust:exact;}img{max-width:100%;height:auto;display:block;border-radius:12px;}</style>
            </head><body><img src="${dataUrl}" alt="flwr note"><script>window.onload=()=>setTimeout(()=>window.print(),250);<\/script></body></html>`);
          win.document.close();
        };
      }
    }, 30);
  });

  // Also ensure #more-menu-btn triggers Share button injection
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("#more-menu-btn")) {
      const dd = document.getElementById("more-dropdown");
      if (dd && !dd.querySelector("#sb-share-card-btn")) {
        const b = document.createElement("button");
        b.id = "sb-share-card-btn";
        b.type = "button";
        b.className = "w-full px-3.5 py-2 text-left text-flwr-body hover:bg-flwr-list flex items-center gap-2.5 transition";
        b.innerHTML = `<svg width="15" height="15" style="width:15px;height:15px;min-width:15px;flex-shrink:0;" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M12 4v11m0-11 4 4m-4-4-4 4"/></svg><span>Share as JPEG / PDF</span>`;
        dd.insertBefore(b, dd.firstChild);
      }
    }
  }, true);
})();


/* =========================================================================
   flwr ?v=sb33 — Clean full-fidelity Share (no text-only flash, no cursor)
   ========================================================================= */
(function initFlwrSb33ShareFix() {
  function hideCarets() {
    document.querySelectorAll('.quiet-caret').forEach(el => { el.dataset._prevVis = el.style.visibility; el.style.visibility = 'hidden'; });
    const body = document.getElementById('editor-body');
    if (body) body.dataset._prevCaret = body.style.caretColor, body.style.caretColor = 'transparent';
  }
  function showCarets() {
    document.querySelectorAll('.quiet-caret').forEach(el => { el.style.visibility = el.dataset._prevVis || ''; });
    const body = document.getElementById('editor-body');
    if (body) body.style.caretColor = body.dataset._prevCaret || '';
  }

  document.addEventListener("click", (e) => {
    const shareBtn = e.target && e.target.closest && e.target.closest("#sb-share-card-btn");
    if (!shareBtn) return;
    hideCarets();
    // Wait a tick for modal creation by sb31 handler, then show crisp loading state immediately
    setTimeout(() => {
      const modal = document.getElementById("flwr-share-modal");
      if (!modal) { showCarets(); return; }
      const stage = modal.querySelector(".fsc-stage");
      const jpgBtn = modal.querySelector(".fsc-jpg");
      const pdfBtn = modal.querySelector(".fsc-pdf");
      if (stage && !modal._lastShot) {
        stage.innerHTML = '<div class="fsc-loading">Rendering your exact page…</div>';
      }
      if (jpgBtn) jpgBtn.disabled = true;
      if (pdfBtn) pdfBtn.disabled = true;

      // Enable buttons cleanly once sb32 live screenshot replaces stage
      const mo = new MutationObserver(() => {
        if (modal.querySelector("canvas.fsc-preview")) {
          if (jpgBtn) jpgBtn.disabled = false;
          if (pdfBtn) pdfBtn.disabled = false;
          showCarets();
          mo.disconnect();
        }
      });
      if (stage) mo.observe(stage, { childList: true });
      setTimeout(() => {
        if (jpgBtn) jpgBtn.disabled = false;
        if (pdfBtn) pdfBtn.disabled = false;
        showCarets();
        mo.disconnect();
      }, 3500);
    }, 10);
  }, true);
})();

/* flwr ?v=sb37 — Close Share modal on Escape */
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const m = document.getElementById("flwr-share-modal");
    if (m) {
      e.preventDefault();
      m.remove();
    }
  }
});
/* === v145 sync #fm-dark using the original crisp 16x16 updateThemeToggleIcon() === */
(function(){
  function resyncDarkBtn(){
    if (typeof updateThemeToggleIcon === 'function') updateThemeToggleIcon();
  }
  try{
    new MutationObserver(resyncDarkBtn).observe(document.documentElement, {attributes:true, attributeFilter:['class','data-flwr-edition']});
  }catch(e){}
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', resyncDarkBtn);
  else resyncDarkBtn();
  setTimeout(resyncDarkBtn, 300);
  setTimeout(resyncDarkBtn, 1000);
})();
