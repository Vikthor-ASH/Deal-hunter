// Pagina Rulări și program: funcționează fără token (comenzi prin issue-uri, vezi cmd.js).
import { repo, command, getToken, setToken } from "./cmd.js";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { sched: null, times: [], pollT: null };
const api = p => fetch(`https://api.github.com/repos/${repo}${p}`, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });

const sentMsg = (r, ok) => r.sent ? `✅ ${ok}` : "Am deschis GitHub cu comanda scrisă: apasă Create acolo. Revino aici după câteva secunde.";

// ---- token opțional ----
function showToken() { const t = !!getToken(); $("#tokenOff").hidden = t; $("#tokenOn").hidden = !t; }
$("#tokenSave").onclick = () => { const v = $("#tokenIn").value.trim(); if (v) { setToken(v); $("#tokenIn").value = ""; showToken(); } };
$("#tokenDel").onclick = () => { setToken(""); showToken(); };

// ---- rulare ----
$("#runBtn").onclick = async () => {
  const r = await command(`[run] ${$("#model").value}`.trim());
  $("#runMsg").textContent = sentMsg(r, "Trimis. Vânătoarea pornește în câteva secunde; lista de mai jos se actualizează singură.");
  setTimeout(loadRuns, 8000);
};

// ---- program ----
async function loadSchedule() {
  try {
    const r = await api("/contents/data/schedule.json?ref=main");
    if (!r.ok) throw 0;
    const f = await r.json();
    state.sched = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, "")), c => c.charCodeAt(0))));
  } catch {
    try { state.sched = await (await fetch("data/schedule.json", { cache: "no-cache" })).json(); } catch { state.sched = null; }
  }
  const s = state.sched;
  if (!s) { $("#schedNow").textContent = "Nu am putut citi programul."; return; }
  state.times = [...(s.times || [])];
  $("#schedNow").innerHTML = s.enabled && s.times?.length ? `Acum rulează automat la <b>${s.times.map(esc).join(", ")}</b>.` : `<b>Programul automat e oprit</b> (rulează doar manual).`;
  $("#pauseSched").textContent = s.enabled ? "⏸ Oprește automat" : "▶︎ Pornește automat";
  $("#accessNow").innerHTML = s.access === "public" ? "🔓 Acum: <b>oricine are linkul</b> poate porni rulări." : "🔒 Acum: <b>doar tu</b> poți porni rulări.";
  $("#cap").textContent = s.max_manual_runs_per_day ?? 4;
  renderTimes();
}
function renderTimes() {
  $("#times").innerHTML = state.times.length ? state.times.map(t => `<span class="chip">${esc(t)} <button class="linkbtn" data-del="${esc(t)}" aria-label="Șterge ${esc(t)}">✕</button></span>`).join("")
    : `<p class="muted small">Nicio oră: rulează doar manual.</p>`;
}
$("#times").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (b) { state.times = state.times.filter(t => t !== b.dataset.del); renderTimes(); $("#schedMsg").textContent = "Nesalvat."; } });
$("#addTime").onclick = () => { const v = $("#newTime").value; if (v && !state.times.includes(v)) { state.times = [...state.times, v].sort(); renderTimes(); $("#schedMsg").textContent = "Nesalvat."; } };
$("#saveSched").onclick = async () => {
  const r = await command(`[program] ${state.times.join(", ") || "off"}`);
  $("#schedMsg").textContent = sentMsg(r, "Trimis. Programul nou se vede aici în câteva secunde.");
  setTimeout(loadSchedule, 9000);
};
$("#pauseSched").onclick = async () => {
  const r = await command(`[program] ${state.sched?.enabled ? "off" : "on"}`);
  $("#schedMsg").textContent = sentMsg(r, "Trimis."); setTimeout(loadSchedule, 9000);
};
$("#accPublic").onclick = async () => { const r = await command("[acces] public"); $("#schedMsg").textContent = ""; $("#accessNow").textContent = sentMsg(r, "Trimis."); setTimeout(loadSchedule, 9000); };
$("#accOwner").onclick = async () => { const r = await command("[acces] privat"); $("#accessNow").textContent = sentMsg(r, "Trimis."); setTimeout(loadSchedule, 9000); };

// ---- rulări ----
const STATUS = { success: "✅ reușită", failure: "❌ eșuată", cancelled: "⏹ anulată", skipped: "⏭ sărită", timed_out: "⌛ expirată", startup_failure: "❌ nu a pornit" };
const dur = (a, b) => { const s = Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
async function loadRuns() {
  const box = $("#runList");
  try {
    const r = await api("/actions/workflows/hunt.yml/runs?per_page=30");
    if (!r.ok) throw new Error(r.status);
    const runs = (await r.json()).workflow_runs || [];
    const active = runs.some(x => x.status !== "completed");
    box.innerHTML = runs.length ? `<ul>${runs.map(x => {
      const done = x.status === "completed";
      const st = done ? (STATUS[x.conclusion] || x.conclusion) : x.status === "queued" ? "🕒 la coadă" : "⏳ rulează";
      const t = new Date(x.run_started_at || x.created_at).toLocaleString("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const d = done ? ` · ${dur(x.run_started_at || x.created_at, x.updated_at)}` : "";
      return `<li class="run"><span><b>${esc(st)}</b> · ${esc(t)}${d} <span class="muted">${esc(x.display_title || "")}</span></span>
        <a href="${esc(x.html_url)}" target="_blank" rel="noopener">detalii</a></li>`;
    }).join("")}</ul>` : `<p class="muted">Nicio rulare încă.</p>`;
    clearTimeout(state.pollT);
    if (active) state.pollT = setTimeout(loadRuns, 15000);
  } catch (e) {
    box.innerHTML = `<p class="muted">Nu am putut citi rulările (${esc(e.message)}). <a href="https://github.com/${repo}/actions" target="_blank" rel="noopener">Vezi pe GitHub</a></p>`;
  }
}

// ---- istoric rapoarte ----
const label = s => s.replace(/-dimineata$/, " · dimineață").replace(/-seara$/, " · seară");
async function loadReports() {
  try {
    const list = await (await fetch("data/index.json", { cache: "no-cache" })).json();
    $("#reports").innerHTML = list.length ? list.map(s => `<span class="chip"><a href="./?r=${encodeURIComponent(s)}">${esc(label(s))}</a> · <a href="data/xlsx/${encodeURIComponent(`Oferte ${s}.xlsx`)}">Excel</a></span>`).join("")
      : `<p class="muted">Niciun raport încă.</p>`;
  } catch { $("#reports").innerHTML = `<p class="muted">Nu am putut citi istoricul.</p>`; }
}

$("#refresh").onclick = () => { loadRuns(); loadSchedule(); loadReports(); };
showToken(); loadRuns(); loadSchedule(); loadReports();
