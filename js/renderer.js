import { state } from "./store.js";

const _td = document.createElement("textarea");
export function plainText(html) {
  _td.innerHTML = (html || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ");
  return _td.value.replace(/\s+/g, " ").trim();
}

export function escHtml(s) {
  return String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
}

function toneClass(label) {
  if (/❌|⚠|mistake|गलती|warning|चेतावनी/i.test(label)) return "c-cr";
  if (/✅|उत्तर|answer|check|समाधान|result/i.test(label)) return "c-ok";
  if (/🎯|📌|📦|💡|🔁|important|remember|tip|revision|did you know|smart|याद/i.test(label)) return "c-gd";
  if (/📘|definition|परिभाषा|key concept|glossary|शब्दावली|summary|सारांश/i.test(label)) return "c-pu";
  return "";
}

let quizSeq = 0;
export function resetQuizSeq() { quizSeq = 0; }

function renderQuizWidget(qid, qText, opts, correctKey, expHtml) {
  const chosen = state.quizAnswers[qid];
  const answered = !!chosen;
  const isRight = chosen === correctKey;
  return `
    <div class="quiz-widget" data-qid="${qid}" data-correct="${correctKey}">
      <div class="quiz-q">${qText}</div>
      <div class="quiz-opts">
        ${opts.map(o => {
          let cls = "";
          if (answered) {
            if (o.key === correctKey) cls = "correct";
            else if (o.key === chosen) cls = "wrong";
          }
          return `<button type="button" data-qopt="${o.key}" class="quiz-opt-btn ${cls}">${o.key.length === 1 ? "(" + o.key.toUpperCase() + ") " : ""}${o.text}</button>`;
        }).join("")}
      </div>
      ${answered ? `<div class="quiz-feedback ${isRight ? "ok" : "bad"}">${isRight ? "🎉 सही जवाब! " : "❌ गलत जवाब। "}${expHtml}</div>` : ""}
    </div>`;
}

function formatAns(html, qid) {
  const idx = html.indexOf("✅");
  if (idx > 0 && /उत्तर|Answer/i.test(html.slice(idx, idx + 45))) {
    const before = html.slice(0, idx).replace(/(\s|—|–|-|<b>)+$/, "").trim();
    const after = html.slice(idx).trim();

    const optMatch = before.match(/\(a\)\s*(.+?)\s+\(b\)\s*(.+?)(?:\s+\(c\)\s*(.+?))?(?:\s+\(d\)\s*(.+?))?$/i);
    if (optMatch) {
      const qText = before.slice(0, optMatch.index).replace(/(<br\s*\/?>|\s)+$/i, "");
      const opts = [{ key: "a", text: optMatch[1].trim() }, { key: "b", text: optMatch[2].trim() }];
      if (optMatch[3]) opts.push({ key: "c", text: optMatch[3].trim() });
      if (optMatch[4]) opts.push({ key: "d", text: optMatch[4].trim() });
      const ansM = after.match(/\(([a-d])\)/i);
      if (ansM) return renderQuizWidget(qid, qText, opts, ansM[1].toLowerCase(), after);
    }

    if (/\(True\s*\/\s*False\)/i.test(before)) {
      const qText = before.replace(/\(True\s*\/\s*False\)/i, "").replace(/(<br\s*\/?>|\s)+$/i, "");
      const tfM = after.match(/\b(True|False)\b/i);
      if (tfM) {
        return renderQuizWidget(qid, qText, [{ key: "true", text: "True (सही)" }, { key: "false", text: "False (गलत)" }], tfM[1].toLowerCase(), after);
      }
    }

    return `${before}<details class="ans-box"><summary>उत्तर देखें</summary><div style="margin-top:0.3rem">${after}</div></details>`;
  }
  return html;
}

function renderNodes(nodes, ctxKey) {
  let out = "";
  let ulBuf = "";
  const flush = () => { if (ulBuf) { out += `<ul>${ulBuf}</ul>`; ulBuf = ""; } };
  (nodes || []).forEach((n, ni) => {
    const qid = `${ctxKey}-${ni}-${quizSeq++}`;
    if (n.k === "h") {
      flush();
      out += `<h4>${n.h}</h4>`;
    } else if (n.k === "li") {
      const isNum = /^\d+[.)]\s/.test(plainText(n.h));
      const r = formatAns(n.h || "", qid);
      if (r.includes('class="quiz-widget"')) { flush(); out += r; }
      else ulBuf += `<li${isNum ? ' class="no-bullet"' : ""}>${r}</li>`;
    } else if (n.k === "p") {
      flush();
      const r = formatAns(n.h || "", qid);
      out += r.includes('class="quiz-widget"') ? r : `<p>${r}</p>`;
    } else if (n.k === "tb") {
      flush();
      out += `<div class="tw"><table>${(n.r || []).map((row, ri) =>
        `<tr>${row.map(c => `<${n.hd && ri === 0 ? "th" : "td"}>${c}</${n.hd && ri === 0 ? "th" : "td"}>`).join("")}</tr>`
      ).join("")}</table></div>`;
    } else if (n.k === "fig") {
      flush();
      out += `<figure class="svg-fig"><img src="${escHtml(n.src)}" alt="${escHtml(n.alt || "")}" loading="lazy">${n.cap ? `<figcaption>${n.cap}</figcaption>` : ""}</figure>`;
    }
  });
  flush();
  return out;
}

export function renderBlocks(blocks, ctxKey) {
  return (blocks || []).map((b, bi) => {
    const lbl = b.l || "";
    const bk = `${ctxKey}-${bi}`;
    if (/answer key|उत्तर/i.test(lbl) && (b.n || []).length) {
      return `<details class="callout c-ok"><summary class="ct" style="cursor:pointer">${lbl}</summary><div style="margin-top:0.5rem">${renderNodes(b.n, bk)}</div></details>`;
    }
    if (lbl) return `<div class="callout ${toneClass(lbl)}"><b class="ct">${lbl}</b>${renderNodes(b.n, bk)}</div>`;
    return renderNodes(b.n, bk);
  }).join("");
}
