"""Ceasul programului: rulează la 30 de minute (tick.yml) și pornește vânătoarea dacă e ora.

Programul e în data/schedule.json (ora României), editabil din aplicație.
Nu face commit: verifică în GitHub Actions dacă rularea programată pentru ora asta a pornit deja.
"""
import datetime as dt, json, os, pathlib, sys
from zoneinfo import ZoneInfo
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
TZ = ZoneInfo("Europe/Bucharest")
WINDOW = dt.timedelta(hours=3)   # dacă GitHub întârzie tick-ul, mai prindem ora până la 3h


def due_slot(sched, now):
    """Cea mai recentă oră programată <= acum (în ultimele 3h), sau None."""
    best = None
    for t in sched.get("times", []):
        h, m = map(int, t.split(":"))
        for day in (now.date(), now.date() - dt.timedelta(days=1)):
            s = dt.datetime.combine(day, dt.time(h, m), TZ)
            if s <= now and now - s <= WINDOW and (best is None or s > best):
                best = s
    return best


def main():
    sched = json.loads((ROOT / "data" / "schedule.json").read_text())
    now = dt.datetime.now(TZ)
    out = os.environ.get("GITHUB_OUTPUT")
    slot = due_slot(sched, now) if sched.get("enabled", True) else None
    go = False
    if slot:
        repo, tok = os.environ["GITHUB_REPOSITORY"], os.environ["GITHUB_TOKEN"]
        since = slot.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        r = requests.get(f"https://api.github.com/repos/{repo}/actions/workflows/hunt.yml/runs",
                         params={"created": f">={since}", "per_page": 50},
                         headers={"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"}, timeout=30)
        r.raise_for_status()
        done = any((x.get("display_title") or "").startswith("🗓") for x in r.json().get("workflow_runs", []))
        go = not done
        print(f"Ora programată {slot:%H:%M}: {'deja rulată' if done else 'PORNESC'}")
    else:
        print("Nicio oră programată acum." if sched.get("enabled", True) else "Programul e oprit.")
    if out:
        with open(out, "a") as f:
            f.write(f"go={'true' if go else 'false'}\n")


if __name__ == "__main__":
    sys.exit(main())
