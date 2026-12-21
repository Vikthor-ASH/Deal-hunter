// Comenzi spre GitHub fără token: deschid un issue precompletat ([run], [program], [acces], [like], [dislike]),
// pe care îl execută workflow-ul commands.yml. Cu token opțional (doar Issues: write) se trimit dintr-o atingere.
const DEFAULT_REPO = "Vikthor-ASH/Deal-hunter";
export const repo = (() => {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const seg = location.pathname.split("/").filter(Boolean)[0];
  return m && seg ? `${m[1]}/${seg}` : DEFAULT_REPO;
})();
const KEY = "vo-gh-token";
export const getToken = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
export const setToken = v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} };

export async function command(title) {
  const t = getToken();
  if (t) {
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/issues`, {
        method: "POST",
        headers: { Authorization: `Bearer ${t}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify({ title, body: "Trimis din aplicație." }),
      });
      if (r.ok) return { sent: true, url: (await r.json()).html_url };
    } catch {}
  }
  const body = "Apasă butonul verde **Create** ca să trimiți comanda. Răspunsul apare aici în câteva secunde, apoi issue-ul se închide singur.";
  window.open(`https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, "_blank", "noopener");
  return { sent: false };
}
