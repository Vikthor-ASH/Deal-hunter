"""Învățare după fiecare rulare: istoric de prețuri, trenduri, ținte auto-ajustate, preferințe 👍/👎.

Citește data/latest.json (scris de hunt.py), data/feedback.json (din aplicație) și data/memory.json.
Scrie: data/memory.json (istoric), data/learned.json (ce folosește următoarea rulare)
și adnotează ofertele din raportul curent (trend, minim istoric, nou, preferat).
"""
import datetime as dt, json, pathlib, statistics, unicodedata, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA, AGENT = ROOT / "data", ROOT / "agent"
MAX_POINTS = 120


def jload(p, default):
    try:
        return json.loads(p.read_text())
    except Exception:
        return default


def key(o):
    """Cheie stabilă pe destinație: fără diacritice, prima parte înainte de –/,/+."""
    d = re.split(r"\s+[–—-]\s+|\s*[,+/(]\s*", o.get("destination", "").strip())[0]
    return unicodedata.normalize("NFKD", d).encode("ascii", "ignore").decode().lower().strip()


def pct(xs, q):
    xs = sorted(xs)
    if not xs:
        return None
    i = (len(xs) - 1) * q
    lo, hi = int(i), min(int(i) + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def main():
    cfg = jload(AGENT / "config.json", {})
    latest = jload(DATA / "latest.json", None)
    if not latest or not latest.get("offers"):
        print("Niciun raport de învățat."); return
    mem = jload(DATA / "memory.json", {"prices": {}, "seen": {}})
    fb = jload(DATA / "feedback.json", {"like": {}, "dislike": {}})
    when = (latest.get("meta") or {}).get("generated_at") or dt.datetime.now().isoformat()
    day = when[:10]

    for o in latest["offers"]:
        k = f"{key(o)}|{o.get('category', '')}"
        hist = mem["prices"].get(k, [])
        prev = [p for d, p in hist if d < when]
        price = float(o.get("total_pp_eur") or 0)
        tr = {"new": not prev}
        if prev:
            last = prev[-1]
            tr["prev_eur"] = last
            tr["delta_pct"] = round((price - last) / last * 100, 1) if last else 0
            tr["min_eur"] = min(prev)
            tr["is_low"] = price <= min(prev) * 1.02
        dk = key(o)
        tr["liked"] = fb.get("like", {}).get(dk, 0) > 0
        tr["disliked"] = fb.get("dislike", {}).get(dk, 0) > fb.get("like", {}).get(dk, 0)
        o["learn"] = tr
        if price > 0:
            hist = [h for h in hist if h[0] != when] + [[when, price]]
            mem["prices"][k] = hist[-MAX_POINTS:]
        mem["seen"][dk] = mem["seen"].get(dk, 0) + 1

    # ținte auto-ajustate: percentila 40 a prețurilor reale pe categorie (min. 10 puncte), în ±50% față de config
    base = cfg.get("targets_eur_pp", {})
    targets = dict(base)
    for cat, b in base.items():
        pts = [p for k, h in mem["prices"].items() if k.endswith(f"|{cat}") for _, p in h[-30:]]
        if len(pts) >= 10:
            targets[cat] = round(min(max(pct(pts, 0.4), b * 0.5), b * 1.5))

    like, dislike = fb.get("like", {}), fb.get("dislike", {})
    learned = {
        "updated": when,
        "targets_eur_pp": targets,
        "prefer": sorted([d for d in like if like[d] > dislike.get(d, 0)], key=lambda d: -like[d])[:10],
        "avoid": sorted([d for d in dislike if dislike[d] > like.get(d, 0)])[:15],
        "often_seen": [d for d, n in sorted(mem["seen"].items(), key=lambda x: -x[1])[:8] if n >= 6],
        "record_lows": sorted({key(o) for o in latest["offers"] if o["learn"].get("is_low")}),
    }
    latest.setdefault("meta", {})["learned"] = {"targets_eur_pp": targets, "points": sum(len(h) for h in mem["prices"].values())}

    (DATA / "memory.json").write_text(json.dumps(mem, ensure_ascii=False, indent=1))
    (DATA / "learned.json").write_text(json.dumps(learned, ensure_ascii=False, indent=2))
    txt = json.dumps(latest, ensure_ascii=False, indent=2)
    (DATA / "latest.json").write_text(txt)
    idx = jload(DATA / "index.json", [])
    if idx:
        (DATA / "history" / f"{idx[0]}.json").write_text(txt)
    print(f"Învățat: {len(latest['offers'])} oferte · ținte {targets} · preferate {learned['prefer']} · evitate {learned['avoid']}")


if __name__ == "__main__":
    main()
