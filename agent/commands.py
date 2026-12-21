"""Comenzi din aplicație, primite ca issue-uri (fără token pentru cine folosește linkul).

Titluri acceptate:
  [run] [model opțional]          pornește o vânătoare
  [program] 07:30, 19:30 | off | on   schimbă programul automat (doar proprietarul)
  [acces] public | privat         cine poate porni rulări din aplicație (doar proprietarul)
  [like] Destinație  / [dislike] Destinație   preferințe pentru învățare

Rulează în commands.yml; titlul și autorul vin din variabile de mediu, nu din shell.
"""
import base64, datetime as dt, json, os, re, sys, unicodedata
from zoneinfo import ZoneInfo
import requests

REPO = os.environ["GITHUB_REPOSITORY"]
API = f"https://api.github.com/repos/{REPO}"
H = {"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}", "Accept": "application/vnd.github+json"}
TITLE = os.environ.get("ISSUE_TITLE", "").strip()
NUM = os.environ["ISSUE_NUMBER"]
AUTHOR = os.environ.get("ISSUE_AUTHOR", "")
ASSOC = os.environ.get("ISSUE_ASSOC", "NONE")   # OWNER, COLLABORATOR, MEMBER, CONTRIBUTOR, NONE...
TRUSTED = ASSOC in ("OWNER", "COLLABORATOR", "MEMBER")
MODELS = {"claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"}


def gh(method, path, **kw):
    r = requests.request(method, f"{API}{path}", headers=H, timeout=30, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{method} {path}: {r.status_code} {r.text[:200]}")
    return r.json() if r.content else None


def read_json(path, default):
    try:
        f = gh("GET", f"/contents/{path}?ref=main")
        return json.loads(base64.b64decode(f["content"]).decode()), f["sha"]
    except RuntimeError as e:
        if " 404 " in str(e):
            return default, None
        raise


def write_json(path, data, sha, msg):
    body = {"message": msg, "branch": "main",
            "content": base64.b64encode((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()).decode()}
    if sha:
        body["sha"] = sha
    gh("PUT", f"/contents/{path}", json=body)


def reply(text, ok=True):
    gh("POST", f"/issues/{NUM}/comments", json={"body": text})
    gh("PATCH", f"/issues/{NUM}", json={"state": "closed", "state_reason": "completed" if ok else "not_planned"})
    print(text)


def norm(s):
    d = re.split(r"\s+[–—-]\s+|\s*[,+/(]\s*", s.strip())[0]
    return unicodedata.normalize("NFKD", d).encode("ascii", "ignore").decode().lower().strip()


def main():
    m = re.match(r"^\[(run|program|acces|like|dislike)\]\s*(.*)$", TITLE, re.I | re.S)
    if not m:
        print("Nu e o comandă a aplicației; ignor."); return
    cmd, arg = m.group(1).lower(), m.group(2).strip()[:200]
    sched, ssha = read_json("data/schedule.json", {"enabled": True, "times": [], "access": "owner", "max_manual_runs_per_day": 4})
    public = sched.get("access") == "public"

    if cmd in ("program", "acces") and not TRUSTED:
        return reply(f"⛔ @{AUTHOR}, doar proprietarul poate schimba programul sau accesul.", ok=False)
    if cmd in ("run", "like", "dislike") and not (TRUSTED or public):
        return reply(f"⛔ @{AUTHOR}, aplicația e privată acum. Proprietarul o poate deschide din pagina Rulări → Acces.", ok=False)

    if cmd == "run":
        tz = ZoneInfo("Europe/Bucharest")
        start = dt.datetime.now(tz).replace(hour=0, minute=0, second=0, microsecond=0).astimezone(dt.timezone.utc)
        runs = gh("GET", f"/actions/workflows/hunt.yml/runs?created=>={start:%Y-%m-%dT%H:%M:%SZ}&per_page=100")["workflow_runs"]
        manual = [r for r in runs if not (r.get("display_title") or "").startswith("🗓")]
        cap = int(sched.get("max_manual_runs_per_day", 4))
        if not TRUSTED and len(manual) >= cap:
            return reply(f"⏳ S-a atins limita de {cap} rulări manuale azi. Încearcă mâine sau așteaptă rularea programată.", ok=False)
        model = arg if arg in MODELS else ""
        gh("POST", "/actions/workflows/hunt.yml/dispatches",
           json={"ref": "main", "inputs": {"model": model, "trigger": "issue", "by": AUTHOR[:40]}})
        return reply(f"▶︎ Am pornit vânătoarea{f' cu {model}' if model else ''}. Durează câteva minute; rezultatul apare în aplicație.")

    if cmd == "program":
        a = arg.lower()
        if a in ("off", "oprit", "stop"):
            sched["enabled"] = False
        elif a in ("on", "pornit", "start"):
            sched["enabled"] = True
        else:
            times = sorted({f"{int(h):02d}:{int(mm):02d}" for h, mm in re.findall(r"\b([01]?\d|2[0-3])[:.]([0-5]\d)\b", arg)})
            if len(times) > 6:
                return reply("⛔ Maximum 6 ore pe zi.", ok=False)
            sched["times"], sched["enabled"] = times, bool(times)
        write_json("data/schedule.json", sched, ssha, f"Program: {', '.join(sched['times']) or 'doar manual'}{'' if sched['enabled'] else ' (oprit)'}")
        state = ", ".join(sched["times"]) if sched["enabled"] and sched["times"] else "oprit (doar manual)"
        return reply(f"🗓 Program salvat: {state} (ora României).")

    if cmd == "acces":
        val = "public" if arg.lower().startswith("pub") else "owner"
        sched["access"] = val
        write_json("data/schedule.json", sched, ssha, f"Acces: {val}")
        return reply("🔓 Oricine are linkul poate porni rulări (cu limită zilnică)." if val == "public"
                     else "🔒 Doar tu mai poți porni rulări și schimba programul.")

    if cmd in ("like", "dislike"):
        d = norm(arg)
        if not d:
            return reply("Lipsește destinația.", ok=False)
        fb, fsha = read_json("data/feedback.json", {"like": {}, "dislike": {}})
        other = "dislike" if cmd == "like" else "like"
        fb.setdefault(cmd, {})[d] = fb.get(cmd, {}).get(d, 0) + 1
        fb.setdefault(other, {}).pop(d, None)
        write_json("data/feedback.json", fb, fsha, f"Preferință: {cmd} {d}")
        return reply(("👍 Notat: caut mai des " if cmd == "like" else "👎 Notat: evit ") + f"„{d}”. Se aplică de la următoarea rulare.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Eroare: {e}", file=sys.stderr)
        sys.exit(1)
