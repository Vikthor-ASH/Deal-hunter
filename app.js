// Vânătorul de oferte – PWA. Citește data/latest.json (scris de GitHub Actions) și îl afișează.
import { repo, command } from "./cmd.js";
const $ = s => document.querySelector(s);
const CATS = ["toate", "🔥", "sărbători", "soare", "exotic", "city break"];
const state = { current: "latest", reports: [], showHidden: false, data: null, cat: "toate", sort: "price", onlyClj: false, cur: "eur" };
try { Object.assign(state, JSON.parse(localStorage.getItem("vo-prefs") || "{}")); } catch {}
const save = () => { try { localStorage.setItem("vo-prefs", JSON.stringify({ sort: state.sort, onlyClj: state.onlyClj, cur: state.cur })); } catch {} };

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (eur, cur = state.cur) => {
  if (eur == null || isNaN(eur)) return "—";
  const r = state.data?.fx?.eur_ron;
  return cur === "ron" && r ? `${Math.round(eur * r).toLocaleString("ro-RO")} lei`
    : `${Number(eur).toLocaleString("ro-RO", { maximumFractionDigits: eur < 100 ? 2 : 0 })} €`;
};
const d8 = s => s ? new Date(s + "T12:00").toLocaleDateString("ro-RO", { day: "numeric", month: "short" }) : "";
const safeUrl = u => /^https:\/\//.test(u || "") ? u : null;

async function load(name = "latest") {
  const url = name === "latest" ? "data/latest.json" : `data/history/${name}.json`;
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(r.status);
  state.data = await r.json();
  state.current = name;
  const x = name === "latest" ? "data/xlsx/latest.xlsx" : `data/xlsx/Oferte ${name}.xlsx`;
  $("#xlsx").href = x; $("#xlsxTop").href = x;
  $("#history").value = name;
  const v = $("#viewing");
  v.hidden = name === "latest";
  v.innerHTML = `Vezi raportul din <b>${esc(label(name))}</b> · <a href="#" id="backLatest">înapoi la cel mai recent</a>`;
  renderReports();
  render();
}

function render() {
  const d = state.data, m = d.meta || {};
  const top = d.offers.find(o => o.id === d.top_deal_id) || d.offers[0];
  const when = m.generated_at ? new Date(m.generated_at) : null;
  const hero = $("#hero");
  if (top) {
    hero.hidden = false;
    hero.innerHTML = `<small>🔥 Cea mai tare ofertă · ${({dimineata:"dimineață",seara:"seară"})[m.slot] || ""} ${when ? when.toLocaleDateString("ro-RO") : ""}</small>
      <b>${esc(top.flag)} ${esc(top.destination)}, ${d8(top.date_from)}–${d8(top.date_to)}</b>
      ${top.estimate ? "~" : ""}${money(top.total_pp_eur)}/pers. zbor + cazare`;
  }
  const al = $("#alerts");
  al.hidden = !d.alerts?.length;
  al.innerHTML = `<b>⏰ Atenție</b><ul>${(d.alerts || []).map(a => `<li>${esc(a)}</li>`).join("")}</ul>`;

  $("#chips").innerHTML = CATS.map(c => `<button class="chip" role="tab" aria-selected="${c === state.cat}" data-c="${c}">${c === "🔥" ? "🔥 sub țintă" : c}</button>`).join("");

  const fbLocal = (() => { try { return JSON.parse(localStorage.getItem("vo-fb") || "{}"); } catch { return {}; } })();
  const isHidden = o => (fbLocal[o.destination] ?? (o.learn?.disliked ? "dislike" : "")) === "dislike";
  const hiddenN = d.offers.filter(isHidden).length;
  let list = d.offers.filter(o => (state.showHidden || !isHidden(o)) &&
    (state.cat === "toate" || (state.cat === "🔥" ? o.hot : o.category === state.cat)) &&
    (!state.onlyClj || o.departure_airport === "CLJ"));
  const rating = o => Math.max(...(o.stays || []).map(s => s.rating || 0), 0);
  list.sort(state.sort === "date" ? (a, b) => a.date_from.localeCompare(b.date_from)
    : state.sort === "rating" ? (a, b) => rating(b) - rating(a) : (a, b) => a.total_pp_eur - b.total_pp_eur);

  $("#list").innerHTML = (list.length ? list.map(o => card(o, fbLocal[o.destination])).join("") : `<div class="empty">Nicio ofertă pentru filtrul ăsta.</div>`)
    + (hiddenN ? `<p class="muted small center"><button class="linkbtn" id="toggleHidden">${state.showHidden ? "Ascunde" : "Arată"} ${hiddenN} ${hiddenN === 1 ? "ofertă marcată" : "oferte marcate"} 👎</button></p>` : "");

  const h = d.hack, hk = $("#hack");
  hk.hidden = !h?.segments?.length;
  if (h?.segments) hk.innerHTML = `<h2>💡 Hack-ul zilei: ${esc(h.title)}</h2><ul>${h.segments.map(s =>
    `<li>${esc(s.segment)} – ${esc(s.airline)}: <b>${money(s.price_pp_eur)}</b> ${s.note ? `<span class="muted">(${esc(s.note)})</span>` : ""} ${safeUrl(s.link) ? `<a href="${safeUrl(s.link)}" target="_blank" rel="noopener">link</a>` : ""}</li>`).join("")}</ul>
    <p><b>Total zboruri: ${money(h.total_pp_eur)}/pers.</b> <span class="muted">${esc(h.risk)}</span></p>`;

  const n = $("#notes");
  n.hidden = false;
  n.innerHTML = `<h2>Costuri ascunse și ce n-am verificat</h2>
    <ul>${(d.hidden_costs || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <p class="muted">${esc(d.method)}</p>
    <p><b>Neverificat / blocat:</b> ${(d.unverified || []).map(esc).join(" · ")}</p>
    <p class="muted small">Curs BNR ${esc(d.fx?.date)}: 1 € = ${esc(d.fx?.eur_ron)} lei · 1 USD = ${esc(d.fx?.usd_ron)} lei</p>`;

  $("#meta").textContent = `Generat ${when ? when.toLocaleString("ro-RO") : "?"} · model: ${m.model || "?"} · versiune date ${m.app_version || "?"}`;
  $("#sort").value = state.sort; $("#fromCluj").checked = state.onlyClj; $("#cur").value = state.cur;
}

function card(o, fb) {
  const tags = [o.category, o.holiday, o.departure_airport === "CLJ" ? "din Cluj" : `plecare ${o.departure_airport}`,
    o.direct ? "direct" : "cu escală"].filter(Boolean).map(t => `<span class="tag">${esc(t)}</span>`);
  if (o.hot) tags.unshift(`<span class="tag hot">🔥 sub țintă</span>`);
  if (o.estimate) tags.push(`<span class="tag est">~ estimare</span>`);
  const L = o.learn || {};
  if (L.delta_pct < -1) tags.unshift(`<span class="tag down">↓ ${Math.abs(L.delta_pct)}% față de data trecută</span>`);
  else if (L.delta_pct > 1) tags.push(`<span class="tag">↑ ${L.delta_pct}%</span>`);
  if (L.is_low && !L.new) tags.unshift(`<span class="tag down">📉 minim istoric</span>`);
  if (L.new) tags.push(`<span class="tag">🆕 nou</span>`);
  const liked = (fb ?? (L.liked ? "like" : L.disliked ? "dislike" : "")) ;
  if (liked === "like") tags.unshift(`<span class="tag hot">❤️ îți place</span>`);
  const stays = (o.stays || []).map(s => `<div class="stay"><b>${esc(s.name)}${s.rating ? ` · ${s.rating}` : ""}${s.reviews ? ` (${Number(s.reviews).toLocaleString("ro-RO")} rec.)` : ""}</b>
    <span class="sub">${esc([s.type, s.location].filter(Boolean).join(" · "))}</span>
    <dl class="kv"><dt>${o.nights} nopți</dt><dd>${money(s.total_eur)} pt 2 · ${money(s.total_eur / 2)}/pers.</dd>
    <dt>Cel mai ieftin</dt><dd>${esc(s.cheapest_site)} ${s.vs_next ? `<span class="muted">(${esc(s.vs_next)})</span>` : ""}</dd>
    ${s.cancellation ? `<dt>Anulare</dt><dd>${esc(s.cancellation)}</dd>` : ""}
    ${s.breakfast || s.pool ? `<dt>Extra</dt><dd>${[s.breakfast && "mic dejun", s.pool && "piscină"].filter(Boolean).join(", ")}</dd>` : ""}</dl>
    <div class="links">${safeUrl(s.link_booking) ? `<a class="btn ghost" href="${safeUrl(s.link_booking)}" target="_blank" rel="noopener">Booking</a>` : ""}
    ${safeUrl(s.link_vio) ? `<a class="btn ghost" href="${safeUrl(s.link_vio)}" target="_blank" rel="noopener">Vio</a>` : ""}</div></div>`).join("");
  return `<details class="card"><summary>
    <span class="hook">${esc(o.hook)}</span>
    <span><span class="dest">${esc(o.flag)} ${esc(o.destination)}</span><br><span class="sub">${d8(o.date_from)} – ${d8(o.date_to)} · ${o.nights} nopți</span></span>
    <span class="price">${o.estimate ? "~" : ""}${money(o.total_pp_eur)}<small>/pers. · 2 pers. ${money(o.total_pp_eur * 2)}</small></span>
    <span class="tags">${tags.join("")}</span></summary>
    <div class="body">
      <h3>✈️ Zbor</h3>
      <dl class="kv"><dt>Companie</dt><dd>${esc(o.airline)} · ${o.direct ? "direct" : "cu escală"}${o.flight_times ? ` · ${esc(o.flight_times)}` : ""}</dd>
      <dt>Preț</dt><dd>${money(o.flight_pp_eur)}/pers. dus-întors · ${esc(o.baggage)}</dd>
      ${o.from_cluj_pp_eur ? `<dt>Din Cluj</dt><dd>+${money(o.from_cluj_pp_eur)}/pers. până la ${esc(o.departure_airport)}</dd>` : ""}
      <dt>Bază preț</dt><dd>${esc(o.price_basis)}</dd></dl>
      <div class="links">${safeUrl(o.link_flight) ? `<a class="btn" href="${safeUrl(o.link_flight)}" target="_blank" rel="noopener">Caută zborul</a>` : ""}</div>
      <h3>🏨 Cazare</h3>${stays}
      ${o.local_transport ? `<h3>🚗 Transport local</h3><p>${esc(o.local_transport)}</p>` : ""}
      ${o.weather ? `<h3>☀️ Vremea</h3><p>${esc(o.weather)}</p>` : ""}
      ${o.todo?.length ? `<h3>Ce faci acolo</h3><p>${o.todo.map(esc).join(" · ")}</p>` : ""}
      ${o.tip ? `<h3>💡 Sfat</h3><p>${esc(o.tip)}</p>` : ""}
      <p class="muted small">Sursă: ${esc(o.source)}</p>
      <div class="links fb"><button class="btn ghost${liked === "like" ? " on" : ""}" data-fb="like" data-d="${esc(o.destination)}">👍 Îmi place</button>
      <button class="btn ghost${liked === "dislike" ? " on" : ""}" data-fb="dislike" data-d="${esc(o.destination)}">👎 Nu mă interesează</button></div>
      <p class="muted small">Vânătorul învață din 👍/👎: caută mai des ce-ți place și nu mai aduce ce nu vrei.</p>
    </div></details>`;
}

const label = s => s === "latest" ? "cel mai recent" : s.replace(/-dimineata$/, " · dimineață").replace(/-seara$/, " · seară");

async function loadHistory() {
  try {
    const list = await (await fetch("data/index.json", { cache: "no-cache" })).json();
    state.reports = list;
    $("#history").innerHTML = `<option value="latest">Cel mai recent</option>` +
      list.map(s => `<option value="${esc(s)}">${esc(label(s))}</option>`).join("");
    $("#history").value = state.current;
  } catch {}
  renderReports();
}

function renderReports() {
  const el = $("#reports");
  if (!state.reports.length) { el.innerHTML = `<p class="muted">Niciun raport încă.</p>`; return; }
  el.innerHTML = [`<button class="chip" data-r="latest" aria-selected="${state.current === "latest"}">Cel mai recent</button>`,
    ...state.reports.map(s => `<button class="chip" data-r="${esc(s)}" aria-selected="${state.current === s}">${esc(label(s))}</button>`)].join("");
}

const STATUS = { success: "✅ reușită", failure: "❌ eșuată", cancelled: "⏹ anulată", skipped: "⏭ sărită", timed_out: "⌛ expirată" };
async function loadRuns() {
  const box = $("#runList");
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/hunt.yml/runs?per_page=10`, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error(r.status);
    const runs = (await r.json()).workflow_runs || [];
    box.innerHTML = runs.length ? `<ul>${runs.map(x => {
      const st = x.status === "completed" ? (STATUS[x.conclusion] || x.conclusion) : "⏳ în curs";
      const ev = x.event === "schedule" ? "programată" : x.event === "workflow_dispatch" ? "manuală" : x.event;
      const t = new Date(x.run_started_at || x.created_at).toLocaleString("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      return `<li><a href="${esc(x.html_url)}" target="_blank" rel="noopener">${esc(t)}</a> · ${esc(st)} <span class="muted">(${esc(ev)})</span></li>`;
    }).join("")}</ul>` : `<p class="muted">Nicio rulare încă. Apasă „Rulează acum”.</p>`;
  } catch {
    box.innerHTML = `<p class="muted">Nu am putut citi rulările de pe GitHub. Le vezi cu butonul de mai jos.</p>`;
  }
}

$("#list").addEventListener("click", async e => {
  if (e.target.id === "toggleHidden") { state.showHidden = !state.showHidden; render(); return; }
  const b = e.target.closest("[data-fb]"); if (!b) return;
  const fb = (() => { try { return JSON.parse(localStorage.getItem("vo-fb") || "{}"); } catch { return {}; } })();
  fb[b.dataset.d] = b.dataset.fb; try { localStorage.setItem("vo-fb", JSON.stringify(fb)); } catch {}
  const r = await command(`[${b.dataset.fb}] ${b.dataset.d}`);
  if (r.sent) toast(b.dataset.fb === "like" ? "👍 Trimis. Se aplică de la următoarea rulare." : "👎 Trimis. Nu mai apare de la următoarea rulare.");
  render();
});
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3500); }
$("#chips").addEventListener("click", e => { const c = e.target.closest("[data-c]"); if (c) { state.cat = c.dataset.c; render(); } });
$("#sort").onchange = e => { state.sort = e.target.value; save(); render(); };
$("#fromCluj").onchange = e => { state.onlyClj = e.target.checked; save(); render(); };
$("#cur").onchange = e => { state.cur = e.target.value; save(); render(); };
$("#menuBtn").onclick = () => $("#menu").showModal();
$("#history").onchange = e => load(e.target.value).catch(() => alert("Raportul nu s-a putut încărca."));
const runUrl = `https://github.com/${repo}/actions/workflows/hunt.yml`;
for (const id of ["#runNow", "#runNowTop", "#runNowBottom"]) $(id).href = runUrl;
$("#reports").addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b) load(b.dataset.r).then(() => scrollTo({ top: 0, behavior: "smooth" })).catch(() => alert("Raportul nu s-a putut încărca.")); });
$("#viewing").addEventListener("click", e => { if (e.target.id === "backLatest") { e.preventDefault(); load("latest"); } });
$("#repo").href = `https://github.com/${repo}`;
fetch("VERSION").then(r => r.text()).then(v => $("#ver").textContent = `Aplicație v${v.trim()} · ${repo}`).catch(() => {});

const startReport = new URLSearchParams(location.search).get("r") || "latest";
load(startReport).catch(() => { $("#list").innerHTML = `<div class="empty">Nu am putut încărca ofertele. Verifică conexiunea.</div>`; });
loadHistory();
loadRuns();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
