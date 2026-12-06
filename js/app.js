import { state, loadState, saveState } from "./store.js";
import { loadIndex, loadChapter, preloadAllChapters } from "./data-loader.js";
import { plainText, escHtml, renderBlocks, resetQuizSeq } from "./renderer.js";

const PARTS = [
  { name: "भाग 1 — बुनियाद (Foundation)", ids: ["ch01", "ch02"] },
  { name: "भाग 2 — MS Office", ids: ["ch03", "ch04", "ch05"] },
  { name: "भाग 3 — Internet और आगे", ids: ["ch06", "ch07", "ch08", "ch09", "ch10"] }
];

const SHORTCUTS = [
  { key: "Win + D", app: "Windows", use: "सभी खुले Windows को Minimize करके Desktop दिखाना" },
  { key: "Win + E", app: "Windows", use: "File Explorer तुरंत खोलना" },
  { key: "Win + L", app: "Windows", use: "Computer को तुरंत Lock करना" },
  { key: "Alt + Tab", app: "Windows", use: "खुले Apps के बीच Switch करना" },
  { key: "Ctrl + B / I / U", app: "MS Word", use: "Text को Bold, Italic और Underline करना" },
  { key: "F2", app: "MS Excel", use: "Active Cell को Edit Mode में खोलना" },
  { key: "Alt + =", app: "MS Excel", use: "AutoSum (तुरंत जोड़ का Formula) लगाना" },
  { key: "F5", app: "PowerPoint", use: "Slide Show शुरुआत से शुरू करना" },
  { key: "Ctrl + M", app: "PowerPoint", use: "नई Slide जोड़ना" }
];

let IDX = [];

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add("hidden"), 2000);
}

function itemKey(chId, si, ii) { return `${chId}-${si}-${ii}`; }
function doneCountForCh(chId) { return Object.keys(state.done).filter(k => k.startsWith(chId + "-")).length; }
function doneCountForSec(chId, si) { return Object.keys(state.done).filter(k => k.startsWith(`${chId}-${si}-`)).length; }

function applyPreferences() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.setProperty("--base-font", `${state.fontSize}px`);
}

function updateHeaderStats() {
  const tot = IDX.reduce((s, c) => s + c.items, 0);
  const dn = Math.min(tot, Object.keys(state.done).length);
  document.getElementById("done-count").textContent = dn;
  document.getElementById("total-count").textContent = tot;
  document.getElementById("total-topics-lbl").textContent = tot;
  document.getElementById("progress-bar").style.width = `${tot ? Math.round(100 * dn / tot) : 0}%`;
  const qTotal = Object.keys(state.quizAnswers).length;
  const qRight = Object.values(state.quizCorrectMap).filter(Boolean).length;
  document.getElementById("quiz-score-lbl").textContent = `${qRight}/${qTotal}`;
}

async function renderSidebar() {
  const list = document.getElementById("chapter-list");
  const q = state.search.trim().toLowerCase();

  if (q.length >= 2) {
    list.innerHTML = `<p style="padding:1rem;font-size:0.8rem;color:var(--text-muted)">खोज रहे हैं...</p>`;
    await preloadAllChapters(IDX);
    const matches = [];
    for (const meta of IDX) {
      const c = await loadChapter(meta.id);
      (c.secs || []).forEach((s, si) => {
        (s.items || []).forEach((it, ii) => {
          const hay = plainText(c.title + " " + s.t + " " + it.t + " " + (it.b || []).map(b => b.l + " " + (b.n || []).map(n => n.h || (n.r || []).flat().join(" ")).join(" ")).join(" ")).toLowerCase();
          if (hay.includes(q)) matches.push({ c, s, si, it, ii, tm: plainText(it.t).toLowerCase().includes(q) });
        });
      });
    }
    matches.sort((a, b) => (b.tm ? 1 : 0) - (a.tm ? 1 : 0));
    list.innerHTML = matches.length
      ? `<div class="part-label">${matches.length} नतीजे</div>` + matches.slice(0, 40).map(m =>
          `<button type="button" data-jch="${m.c.id}" data-jsi="${m.si}" data-jii="${m.ii}" class="jump-btn">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${plainText(m.it.t)}</b><br><small style="color:var(--text-muted)">${m.c.icon} ${m.c.title}</small></span>
          </button>`
        ).join("")
      : `<p style="padding:1rem;font-size:0.8rem;color:var(--text-muted)">कोई नतीजा नहीं मिला।</p>`;
    return;
  }

  list.innerHTML = PARTS.map(pt => {
    const chs = pt.ids.map(id => IDX.find(x => x.id === id)).filter(Boolean).filter(c => {
      const dc = doneCountForCh(c.id);
      const allDone = dc >= c.items;
      if (state.filter === "done" && !allDone) return false;
      if (state.filter === "todo" && allDone) return false;
      return true;
    });
    if (!chs.length) return "";
    return `<div><div class="part-label">${pt.name}</div>${chs.map(c => {
      const dc = doneCountForCh(c.id);
      const allDone = dc >= c.items;
      return `<button type="button" data-ch="${c.id}" class="ch-btn ${c.id === state.chId ? "active" : ""}">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${allDone ? "✅ " : c.icon + " "}${c.title}</span>
        <span class="ch-count">${dc}/${c.items}</span>
      </button>`;
    }).join("")}</div>`;
  }).join("") || `<p style="padding:1rem;font-size:0.8rem;color:var(--text-muted)">इस फ़िल्टर में कोई अध्याय नहीं है।</p>`;
}

let revMode = false;

async function renderQuickRevision(ch) {
  const container = document.getElementById("main-container");
  const figs = [];
  const keyCallouts = [];
  (ch.secs || []).forEach((s, si) => {
    (s.items || []).forEach((it, ii) => {
      (it.b || []).forEach((b, bi) => {
        const lbl = b.l || "";
        (b.n || []).forEach(n => {
          if (n.k === "fig") figs.push({ ...n, sec: plainText(s.t) });
        });
        if (/🎯|📘|🔑|📌|important|remember|definition|परिभाषा|formula|सारांश|summary/i.test(lbl)) {
          keyCallouts.push({ lbl, html: renderBlocks([b], `${ch.id}-rev-${si}-${ii}-${bi}`), sec: plainText(s.t) });
        }
      });
    });
  });

  container.innerHTML = `
    <div class="card">
      <div class="ch-header">
        <div>
          <small style="color:var(--primary);font-weight:700">⚡ 1-MINUTE QUICK REVISION</small>
          <h2>${ch.icon} ${ch.title}</h2>
          <p class="subtitle" style="display:block">${figs.length} Visual Diagrams · ${keyCallouts.length} Key Points</p>
        </div>
        <button type="button" data-rev-toggle="0" class="btn primary">← वापस Notes पर जाएँ</button>
      </div>
      ${figs.length ? `
        <h3 style="margin:1rem 0 0.5rem">🖼️ Visual Diagrams (${figs.length})</h3>
        <div class="prose-notes">
          ${figs.map(f => `<figure class="svg-fig"><img src="${f.src}" alt="${escHtml(f.alt || "")}" loading="lazy"><figcaption>${f.cap || f.alt}</figcaption></figure>`).join("")}
        </div>` : ""}
      ${keyCallouts.length ? `
        <h3 style="margin:1rem 0 0.5rem">🎯 मुख्य बिंदु व परिभाषाएँ (${keyCallouts.length})</h3>
        <div class="prose-notes">${keyCallouts.map(c => c.html).join("")}</div>` : ""}
      <div class="nav-footer">
        <button type="button" data-rev-toggle="0" class="btn primary">← वापस Notes पर जाएँ</button>
      </div>
    </div>`;
}

async function renderChapter(skipScroll = false) {
  resetQuizSeq();
  const container = document.getElementById("main-container");
  container.innerHTML = `<div class="card">लोड हो रहा है...</div>`;
  const ch = await loadChapter(state.chId);
  if (revMode) return renderQuickRevision(ch);
  const chIdx = IDX.findIndex(c => c.id === state.chId);
  const prevCh = chIdx > 0 ? IDX[chIdx - 1] : null;
  const nextCh = chIdx < IDX.length - 1 ? IDX[chIdx + 1] : null;
  const secs = ch.secs || [];
  if (state.secIdx >= secs.length) state.secIdx = 0;
  const sec = secs[state.secIdx] || { t: ch.title, intro: [], items: [] };
  const dcCh = doneCountForCh(ch.id);
  const totCh = IDX[chIdx]?.items || 0;

  const secPills = secs.length > 1 ? `
    <div class="sec-pills">
      ${secs.map((s, si) => {
        const sd = doneCountForSec(ch.id, si);
        const st = (s.items || []).length;
        return `<button type="button" data-sec="${si}" class="sec-btn ${si === state.secIdx ? "active" : sd >= st && st > 0 ? "done" : ""}">${si + 1}. ${plainText(s.t).replace(/^[A-Z]?\.?\d+(\.\d+)?\s*[—–-]\s*/, "").slice(0, 32)} (${sd}/${st})</button>`;
      }).join("")}
    </div>` : "";

  container.innerHTML = `
    <div class="card">
      <div class="ch-header">
        <div>
          <small style="color:var(--primary);font-weight:700">${PARTS.find(p => p.ids.includes(ch.id))?.name || ""}</small>
          <h2>${ch.icon} ${ch.title}</h2>
          <p class="subtitle" style="display:block">${ch.desc || ""}</p>
        </div>
        <div style="min-width:9rem;text-align:right">
          <div class="stats-text">${dcCh} / ${totCh} topics done</div>
          <div class="progress-track"><div class="progress-fill" style="width:${totCh ? Math.round(100 * dcCh / totCh) : 0}%"></div></div>
          <button type="button" data-rev-toggle="1" class="btn" style="margin-top:0.45rem;font-size:0.74rem;padding:0.28rem 0.6rem">⚡ Quick Revision</button>
        </div>
      </div>
      ${secPills}
      ${(sec.intro && sec.intro.length) ? `<details class="callout" open><summary class="ct" style="cursor:pointer">📘 Section Intro</summary><div class="prose-notes">${renderBlocks(sec.intro, `${ch.id}-s${state.secIdx}-intro`)}</div></details>` : ""}
      <h3 style="margin:0.85rem 0 0.5rem">${plainText(sec.t)} (${(sec.items || []).length} Topics)</h3>
      <div>
        ${(sec.items || []).map((it, ii) => {
          const k = itemKey(ch.id, state.secIdx, ii);
          const isDone = !!state.done[k];
          const isBm = !!state.bookmarks[k];
          const noteTxt = state.notes[k] || "";
          const bodyHtml = renderBlocks(it.b, k);
          const qCount = (bodyHtml.match(/class="quiz-widget"/g) || []).length;
          const hasQA = qCount > 0 || (it.b || []).some(b => /उत्तर|answer/i.test(b.l || "") || (b.n || []).some(n => (n.h || "").includes("✅")));
          const hasPr = !hasQA && (it.b || []).some(b => /practical|steps|project/i.test(b.l || ""));
          const openAttr = (state.focusItem === ii || (state.focusItem === null && ii === 0)) ? " open" : "";
          const badgeHtml = hasQA
            ? `<button type="button" data-jump="quiz" data-ii="${ii}" class="pill quiz pill-btn" title="सीधे Quiz पर जाएँ">❓ Quiz${qCount > 1 ? ` (${qCount})` : ""}</button>`
            : (hasPr ? `<button type="button" data-jump="steps" data-ii="${ii}" class="pill steps pill-btn" title="सीधे Steps पर जाएँ">🛠️ Steps</button>` : "");
          return `
            <details id="topic-${ii}" class="topic-card ${isDone ? "is-done" : ""}"${openAttr}>
              <summary class="topic-summary">
                <div class="topic-title-wrap">
                  <span class="num-badge">${ii + 1}</span>
                  <span class="topic-title">${isBm ? "⭐ " : ""}${plainText(it.t)}</span>
                </div>
                <div class="badges">
                  ${noteTxt ? '<span class="pill">📝</span>' : ""}
                  ${badgeHtml}
                  ${isDone ? '<span style="color:var(--ok);font-weight:700">✓</span>' : ""}
                </div>
              </summary>
              <div class="topic-body">
                <div class="prose-notes">${bodyHtml}</div>
                <div class="topic-actions">
                  <div style="display:flex;gap:0.4rem">
                    <button type="button" data-bm="${k}" class="btn ${isBm ? "saved" : ""}">${isBm ? "⭐ Saved" : "☆ Bookmark"}</button>
                    <button type="button" data-ntoggle="${k}" class="btn">📝 Note${noteTxt ? " ✓" : ""}</button>
                  </div>
                  <button type="button" data-done="${k}" class="btn ${isDone ? "done" : "primary"}">${isDone ? "✓ Done" : "Mark Done"}</button>
                </div>
                <div class="note-box hidden" data-nbox="${k}">
                  <textarea data-ninput="${k}" rows="2" placeholder="अपना निजी नोट लिखें...">${escHtml(noteTxt)}</textarea>
                  <div style="text-align:right;margin-top:0.4rem"><button type="button" data-nsave="${k}" class="btn primary">Save Note</button></div>
                </div>
              </div>
            </details>`;
        }).join("")}
      </div>
      <div class="nav-footer">
        <button id="prev-btn" type="button" class="btn" ${(!prevCh && state.secIdx === 0) ? "disabled" : ""}>← ${state.secIdx > 0 ? "Prev Section" : (prevCh ? prevCh.title : "Start")}</button>
        <button id="next-btn" type="button" class="btn primary" ${(!nextCh && state.secIdx >= secs.length - 1) ? "disabled" : ""}>${state.secIdx < secs.length - 1 ? "Next Section →" : (nextCh ? nextCh.title + " →" : "Finish")}</button>
      </div>
    </div>`;

  if (state.focusItem !== null && !skipScroll) {
    const el = document.getElementById(`topic-${state.focusItem}`);
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }
}

async function renderTopicsByMode() {
  const container = document.getElementById("topics-container");
  container.innerHTML = `<div class="card">लोड हो रहा है...</div>`;
  await preloadAllChapters(IDX);
  const modes = [
    { id: "qa", label: "❓ Practice Quiz" },
    { id: "practical", label: "🛠️ Practical & Projects" },
    { id: "shortcuts", label: "⌨️ Shortcuts" },
    { id: "bookmarks", label: "⭐ Bookmarks & Notes" },
    { id: "pending", label: "⏳ Pending" }
  ];
  const items = [];
  for (const meta of IDX) {
    const c = await loadChapter(meta.id);
    (c.secs || []).forEach((s, si) => (s.items || []).forEach((it, ii) => {
      const k = itemKey(c.id, si, ii);
      const done = !!state.done[k];
      let match = false;
      if (state.modeFilter === "qa") match = (it.b || []).some(b => /उत्तर|answer/i.test(b.l || "") || (b.n || []).some(n => (n.h || "").includes("✅")));
      else if (state.modeFilter === "practical") match = (it.b || []).some(b => /practical|steps|project/i.test(b.l || ""));
      else if (state.modeFilter === "shortcuts") match = /shortcut/i.test(plainText(it.t));
      else if (state.modeFilter === "bookmarks") match = !!state.bookmarks[k] || !!state.notes[k];
      else if (state.modeFilter === "pending") match = !done;
      if (match) items.push({ c, s, si, it, ii, done, k });
    }));
  }
  container.innerHTML = `
    <div class="card">
      <div class="ch-header">
        <div><h2>Study by Mode</h2><p class="subtitle" style="display:block">${items.length} topics found</p></div>
        <div class="sec-pills">${modes.map(m => `<button type="button" data-mf="${m.id}" class="sec-btn ${state.modeFilter === m.id ? "active" : ""}">${m.label}</button>`).join("")}</div>
      </div>
      <div class="grid-2" style="margin-top:0.75rem">
        ${items.slice(0, 100).map(({ c, s, si, it, ii, done, k }) => `
          <button type="button" data-jch="${c.id}" data-jsi="${si}" data-jii="${ii}" class="mode-card">
            <small style="color:var(--primary);font-weight:700">${c.icon} ${c.title} ${done ? "✓" : ""}</small>
            <div style="font-weight:600;margin:0.2rem 0">${state.bookmarks[k] ? "⭐ " : ""}${plainText(it.t)}</div>
            <small style="color:var(--text-muted)">${state.notes[k] ? "📝 " + state.notes[k] : plainText(s.t)}</small>
          </button>`).join("")}
      </div>
    </div>`;
}

function renderShortcuts() {
  const qKeys = Object.keys(state.quizAnswers);
  const qRight = Object.values(state.quizCorrectMap).filter(Boolean).length;
  const acc = qKeys.length ? Math.round(100 * qRight / qKeys.length) : 0;
  document.getElementById("shortcuts-container").innerHTML = `
    <div class="card">
      <h2 style="margin-top:0">Quiz &amp; Revision Overview</h2>
      <div class="stats-grid">
        <div class="stat-box"><b>${qRight} / ${qKeys.length}</b><div class="subtitle" style="display:block">Quiz Score (${acc}%)</div></div>
        <div class="stat-box"><b>${Object.keys(state.bookmarks).length}</b><div class="subtitle" style="display:block">Bookmarks</div></div>
        <div class="stat-box"><b>${Object.keys(state.notes).length}</b><div class="subtitle" style="display:block">Personal Notes</div></div>
      </div>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Essential Computer Shortcut Keys</h2>
      <div class="prose-notes"><div class="tw"><table>
        <tr><th>Key</th><th>App</th><th>उपयोग</th></tr>
        ${SHORTCUTS.map(s => `<tr><td><code>${s.key}</code></td><td><b>${s.app}</b></td><td>${s.use}</td></tr>`).join("")}
      </table></div></div>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Chapter-by-Chapter Progress</h2>
      ${IDX.map(c => {
        const dn = doneCountForCh(c.id);
        const pct = c.items ? Math.round(100 * dn / c.items) : 0;
        return `<div style="margin:0.65rem 0">
          <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:600"><span>${c.icon} ${c.title}</span><span>${dn}/${c.items} (${pct}%)</span></div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>`;
      }).join("")}
    </div>`;
}

function switchView(view) {
  state.view = view;
  saveState();
  document.querySelectorAll(".nav-tab").forEach(t => t.classList.toggle("active", t.dataset.view === view));
  document.getElementById("sidebar").classList.toggle("hidden", view !== "practice");
  document.getElementById("view-practice").classList.toggle("hidden", view !== "practice");
  document.getElementById("view-topics").classList.toggle("hidden", view !== "topics");
  document.getElementById("view-shortcuts").classList.toggle("hidden", view !== "shortcuts");
  if (view === "topics") renderTopicsByMode();
  if (view === "shortcuts") renderShortcuts();
}

function toggleMobileMenu(open) {
  document.getElementById("sidebar").classList.toggle("open", open);
  document.addEventListener("click", e => {
  const row = e.target.closest(".tw-wrap.selftest-on .st-row");
  if (row) row.classList.toggle("revealed");
});

document.getElementById("sidebar-backdrop").classList.toggle("hidden", !open);
}

// Event Delegation for crisp performance
document.addEventListener("click", async e => {
  const t = e.target.closest("button");
  if (!t) return;

  if (t.id === "menu-toggle") return toggleMobileMenu(true);
  if (t.id === "theme-toggle") { state.theme = state.theme === "dark" ? "light" : "dark"; applyPreferences(); saveState(); return; }
  if (t.id === "font-inc") { state.fontSize = Math.min(20, state.fontSize + 1); applyPreferences(); saveState(); return; }
  if (t.id === "font-dec") { state.fontSize = Math.max(13, state.fontSize - 1); applyPreferences(); saveState(); return; }

  if (t.dataset.view) return switchView(t.dataset.view);
  if (t.dataset.filter) {
    state.filter = t.dataset.filter;
    document.querySelectorAll(".filter-btn").forEach(b => b.classList.toggle("active", b.dataset.filter === state.filter));
    return renderSidebar();
  }
  if (t.dataset.ch) {
    revMode = false; state.chId = t.dataset.ch; state.secIdx = 0; state.focusItem = null;
    saveState(); renderSidebar(); renderChapter(); toggleMobileMenu(false); return;
  }
  if (t.dataset.jch) {
    state.chId = t.dataset.jch; state.secIdx = Number(t.dataset.jsi); state.focusItem = Number(t.dataset.jii);
    saveState(); switchView("practice"); renderSidebar(); renderChapter(); toggleMobileMenu(false); return;
  }
  if (t.dataset.sec !== undefined) {
    revMode = false; state.secIdx = Number(t.dataset.sec); state.focusItem = null;
    saveState(); renderChapter(); window.scrollTo(0, 0); return;
  }
  if (t.dataset.mf) { state.modeFilter = t.dataset.mf; saveState(); return renderTopicsByMode(); }
  if (t.dataset.revToggle !== undefined) {
    revMode = (t.dataset.revToggle === "1");
    renderChapter(true);
    window.scrollTo(0, 0);
    return;
  }
  if (t.dataset.jump) {
    e.preventDefault();
    e.stopPropagation();
    const ii = Number(t.dataset.ii);
    const card = document.getElementById(`topic-${ii}`);
    if (card) {
      card.open = true;
      state.focusItem = ii;
      const targetSel = t.dataset.jump === "quiz" ? ".quiz-widget, .ans-box, .quiz-score-bar" : "[data-steps-block]";
      const target = card.querySelector(targetSel) || card;
      setTimeout(() => target.scrollIntoView({ behavior: "smooth", block: "center" }), 40);
    }
    return;
  }
  if (t.dataset.selftest) {
    const wrap = t.closest(".tw-wrap");
    if (wrap) {
      const on = wrap.classList.toggle("selftest-on");
      t.textContent = on ? "👁️ उत्तर दिखाएँ (Self-Test चालू)" : "🎴 Self-Test (उत्तर छिपाएँ)";
      wrap.querySelectorAll(".st-row.revealed").forEach(r => r.classList.remove("revealed"));
    }
    return;
  }
  if (t.dataset.qreset) {
    const card = t.closest(".topic-card");
    const bar = t.closest(".quiz-score-bar");
    if (card) state.focusItem = Number(card.id.replace("topic-", ""));
    if (bar && bar.dataset.qids) {
      bar.dataset.qids.split(",").forEach(id => {
        delete state.quizAnswers[id];
        delete state.quizCorrectMap[id];
      });
      saveState(); updateHeaderStats(); renderChapter(true);
      showToast("Quiz रीसेट हो गया — फिर से अभ्यास करें 🔄");
    }
    return;
  }
  if (t.dataset.qopt) {
    const card = t.closest(".topic-card");
    if (card) state.focusItem = Number(card.id.replace("topic-", ""));
    const w = t.closest(".quiz-widget");
    state.quizAnswers[w.dataset.qid] = t.dataset.qopt;
    state.quizCorrectMap[w.dataset.qid] = (t.dataset.qopt === w.dataset.correct);
    saveState(); updateHeaderStats(); renderChapter(true);
    showToast(t.dataset.qopt === w.dataset.correct ? "सही उत्तर! 🎉" : "गलत उत्तर — सही जवाब देखें");
    return;
  }
  if (t.dataset.bm) {
    const k = t.dataset.bm;
    if (state.bookmarks[k]) { delete state.bookmarks[k]; showToast("Bookmark हटाया गया"); }
    else { state.bookmarks[k] = 1; showToast("Bookmark किया गया ⭐"); }
    saveState(); const card = t.closest(".topic-card"); if (card) state.focusItem = Number(card.id.replace("topic-", "")); return renderChapter(true);
  }
  if (t.dataset.ntoggle) {
    const box = document.querySelector(`[data-nbox="${t.dataset.ntoggle}"]`);
    if (box) box.classList.toggle("hidden");
    return;
  }
  if (t.dataset.nsave) {
    const k = t.dataset.nsave;
    const val = (document.querySelector(`[data-ninput="${k}"]`)?.value || "").trim();
    if (val) state.notes[k] = val; else delete state.notes[k];
    const card = t.closest(".topic-card"); if (card) state.focusItem = Number(card.id.replace("topic-", "")); saveState(); showToast("Note सेव हो गया 📝"); return renderChapter(true);
  }
  if (t.dataset.done) {
    const k = t.dataset.done;
    if (state.done[k]) delete state.done[k]; else { state.done[k] = 1; showToast("Marked as Done ✓"); }
    const card = t.closest(".topic-card"); if (card) state.focusItem = Number(card.id.replace("topic-", "")); saveState(); updateHeaderStats(); renderSidebar(); return renderChapter(true);
  }
  if (t.id === "prev-btn") { revMode = false;
    const chIdx = IDX.findIndex(c => c.id === state.chId);
    if (state.secIdx > 0) state.secIdx--;
    else if (chIdx > 0) {
      state.chId = IDX[chIdx - 1].id;
      const prev = await loadChapter(state.chId);
      state.secIdx = Math.max(0, (prev.secs || []).length - 1);
    }
    state.focusItem = null; saveState(); renderSidebar(); renderChapter(); window.scrollTo(0, 0); return;
  }
  if (t.id === "next-btn") { revMode = false;
    const chIdx = IDX.findIndex(c => c.id === state.chId);
    const cur = await loadChapter(state.chId);
    if (state.secIdx < (cur.secs || []).length - 1) state.secIdx++;
    else if (chIdx < IDX.length - 1) { state.chId = IDX[chIdx + 1].id; state.secIdx = 0; }
    state.focusItem = null; saveState(); renderSidebar(); renderChapter(); window.scrollTo(0, 0); return;
  }
});

document.getElementById("sidebar-backdrop").addEventListener("click", () => toggleMobileMenu(false));
let searchTimer;
document.getElementById("search-input").addEventListener("input", e => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.search = e.target.value; renderSidebar(); }, 220);
});

async function init() {
  loadState();
  applyPreferences();
  IDX = await loadIndex();
  updateHeaderStats();
  renderSidebar();
  await renderChapter();
  switchView(state.view || "practice");
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init();
