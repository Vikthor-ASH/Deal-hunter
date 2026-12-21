// Pagina de rulări: listă, pornire manuală, program automat, istoric rapoarte.
const DEFAULT_REPO = "Vikthor-ASH/Deal-hunter";
const repo = (() => {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const seg = location.pathname.split("/").filter(Boolean)[0];
  return m && seg ? `${m[1]}/${seg}` : DEFAULT_REPO;
})();
const WF = "hunt.yml", WF_PATH = `.github/workflows/${WF}`, TZ = "Europe/Bucharest";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "vo-gh-token";
let token = ""; try { token = localStorage.getItem(KEY) || ""; } catch {}
const state = { times: [], sha: null, yml: "", pollT: null };

async function gh(path, opts = {}) {
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`https://api.github.com${path}`, { ...opts, headers, cache: "no-store" });
  if (!r.ok) {
    let msg = `${r.status}`; try { msg += ` ${(await r.json()).message}`; } catch {}
    throw new Error(msg);
  }
  return r.status === 204 || r.status === 202 ? null : r.json();
}
const needToken = () => { if (!token) { alert("Pentru asta pune întâi tokenul GitHub (secțiunea de sus)."); return true; } return false; };

// ---- token ----
async function showToken() {
  $("#tokenOff").hidden = !!token; $("#tokenOn").hidden = !token;
  if (!token) return;
  try { $("#who").textContent = (await gh("/user")).login; }
  catch (e) { $("#who").textContent = `token invalid (${e.message})`; }
}
$("#tokenSave").onclick = () => {
  const v = $("#tokenIn").value.trim(); if (!v) return;
  token = v; try { localStorage.setItem(KEY, v); } catch {}
  $("#tokenIn").value = ""; showToken(); loadSchedule(); loadRuns();
};
$("#tokenDel").onclick = () => { token = ""; try { localStorage.removeItem(KEY); } catch {} showToken(); };

// ---- rulări ----
const STATUS = { success: "✅ reușită", failure: "❌ eșuată", cancelled: "⏹ anulată", skipped: "⏭ sărită", timed_out: "⌛ expirată", startup_failure: "❌ nu a pornit" };
const dur = (a, b) => { const s = Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
async function loadRuns() {
  const box = $("#runList");
  try {
    const runs = (await gh(`/repos/${repo}/actions/workflows/${WF}/runs?per_page=30`)).workflow_runs || [];
    const active = runs.some(x => x.status !== "completed");
    box.innerHTML = runs.length ? `<ul>${runs.map(x => {
      const done = x.status === "completed";
      const st = done ? (STATUS[x.conclusion] || x.conclusion) : x.status === "queued" ? "🕒 la coadă" : "⏳ rulează";
      const ev = x.event === "schedule" ? "programată" : x.event === "workflow_dispatch" ? "manuală" : x.event;
      const t = new Date(x.run_started_at || x.created_at).toLocaleString("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const d = done ? ` · ${dur(x.run_started_at || x.created_at, x.updated_at)}` : "";
      const act = done ? (x.conclusion !== "success" ? `<button class="linkbtn" data-rerun="${x.id}">reia</button>` : "")
        : `<button class="linkbtn" data-cancel="${x.id}">oprește</button>`;
      return `<li class="run"><span><b>${esc(st)}</b> · ${esc(t)}${d} <span class="muted">(${esc(ev)}, #${x.run_number})</span></span>
        <span><a href="${esc(x.html_url)}" target="_blank" rel="noopener">detalii</a> ${act}</span></li>`;
    }).join("")}</ul>` : `<p class="muted">Nicio rulare încă.</p>`;
    clearTimeout(state.pollT);
    if (active) state.pollT = setTimeout(loadRuns, 15000);
  } catch (e) {
    box.innerHTML = `<p class="muted">Nu am putut citi rulările (${esc(e.message)}). <a href="https://github.com/${repo}/actions/workflows/${WF}" target="_blank" rel="noopener">Vezi pe GitHub</a></p>`;
  }
}
$("#runList").addEventListener("click", async e => {
  const b = e.target.closest("[data-rerun],[data-cancel]"); if (!b || needToken()) return;
  b.disabled = true;
  try {
    if (b.dataset.rerun) await gh(`/repos/${repo}/actions/runs/${b.dataset.rerun}/rerun`, { method: "POST" });
    else await gh(`/repos/${repo}/actions/runs/${b.dataset.cancel}/cancel`, { method: "POST" });
    setTimeout(loadRuns, 2500);
  } catch (err) { alert(`Nu a mers: ${err.message}`); b.disabled = false; }
});

$("#runBtn").onclick = async () => {
  if (needToken()) return;
  const b = $("#runBtn"); b.disabled = true; $("#runMsg").textContent = "Pornesc…";
  try {
    const model = $("#model").value;
    await gh(`/repos/${repo}/actions/workflows/${WF}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main", inputs: model ? { model } : {} }) });
    $("#runMsg").textContent = "✅ Pornită. Durează câteva minute; lista se actualizează singură.";
    setTimeout(loadRuns, 3000);
  } catch (e) { $("#runMsg").textContent = `❌ ${e.message}`; }
  b.disabled = false;
};

// ---- program (cron în UTC, afișat în ora României) ----
const tzOffsetMin = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(d).map(x => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - d.getTime()) / 900000) * 15;
};
const pad = n => String(n).padStart(2, "0");
const utcToLocal = (h, m) => { const t = ((h * 60 + m + tzOffsetMin()) % 1440 + 1440) % 1440; return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
const localToUtc = hhmm => { const [h, m] = hhmm.split(":").map(Number); const t = ((h * 60 + m - tzOffsetMin()) % 1440 + 1440) % 1440; return [Math.floor(t / 60), t % 60]; };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), c => c.charCodeAt(0)));
const b64enc = s => { let bin = ""; new TextEncoder().encode(s).forEach(b => bin += String.fromCharCode(b)); return btoa(bin); };

function parseTimes(yml) {
  const out = [];
  for (const m of yml.matchAll(/cron:\s*["']([^"']+)["']/g)) {
    const [min, hrs] = m[1].trim().split(/\s+/);
    if (!/^\d+$/.test(min)) continue;
    for (const h of hrs.split(",")) if (/^\d+$/.test(h)) out.push(utcToLocal(+h, +min));
  }
  return [...new Set(out)].sort();
}
function renderTimes() {
  $("#times").innerHTML = state.times.length ? state.times.map(t => `<span class="chip">${t} <button class="linkbtn" data-del="${t}" aria-label="Șterge ${t}">✕</button></span>`).join("")
    : `<p class="muted small">Nicio oră. Fără ore, rulează doar manual.</p>`;
}
$("#times").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (b) { state.times = state.times.filter(t => t !== b.dataset.del); renderTimes(); $("#schedMsg").textContent = "Nesalvat."; } });
$("#addTime").onclick = () => { const v = $("#newTime").value; if (v && !state.times.includes(v)) { state.times = [...state.times, v].sort(); renderTimes(); $("#schedMsg").textContent = "Nesalvat."; } };

async function loadSchedule() {
  try {
    const f = await gh(`/repos/${repo}/contents/${WF_PATH}?ref=main`);
    state.sha = f.sha; state.yml = b64dec(f.content); state.times = parseTimes(state.yml); renderTimes();
  } catch (e) { $("#schedMsg").textContent = `Nu am putut citi programul (${e.message}).`; }
  try { $("#enabled").checked = (await gh(`/repos/${repo}/actions/workflows/${WF}`)).state === "active"; } catch {}
}
$("#saveSched").onclick = async () => {
  if (needToken()) return;
  if (!state.yml) return alert("Programul nu s-a încărcat încă.");
  const lines = state.times.map(t => { const [h, m] = localToUtc(t); return `    - cron: "${m} ${h} * * *"   # ${t} ora României`; });
  const block = `  schedule:\n    # Orele în UTC; editat din aplicație (pagina Rulări).\n${lines.join("\n")}\n`;
  let yml = state.yml.replace(/  schedule:\n(?:    .*\n)*/, lines.length ? block : "");
  if (lines.length && !/\n  schedule:\n/.test(yml)) yml = yml.replace(/\non:\n/, `\non:\n${block}`);
  if (yml === state.yml) { $("#schedMsg").textContent = "Nimic de schimbat."; return; }
  $("#schedMsg").textContent = "Salvez…";
  try {
    const r = await gh(`/repos/${repo}/contents/${WF_PATH}`, { method: "PUT", body: JSON.stringify({ message: `Program: ${state.times.join(", ") || "doar manual"} (ora României)`, content: b64enc(yml), sha: state.sha, branch: "main" }) });
    state.sha = r.content.sha; state.yml = yml;
    $("#schedMsg").textContent = "✅ Program salvat.";
  } catch (e) { $("#schedMsg").textContent = `❌ ${e.message}${/40[34]/.test(e.message) ? " (tokenul are nevoie de Contents și Workflows: Read and write)" : ""}`; }
};
$("#enabled").onchange = async e => {
  if (needToken()) { e.target.checked = !e.target.checked; return; }
  try { await gh(`/repos/${repo}/actions/workflows/${WF}/${e.target.checked ? "enable" : "disable"}`, { method: "PUT" });
    $("#schedMsg").textContent = e.target.checked ? "✅ Rulările automate sunt pornite." : "⏸ Rulările automate sunt oprite (merge doar manual)."; }
  catch (err) { e.target.checked = !e.target.checked; $("#schedMsg").textContent = `❌ ${err.message}`; }
};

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
