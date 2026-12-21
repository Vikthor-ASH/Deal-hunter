"""Vânătorul de oferte: rulează căutarea cu Claude (web search) și scrie data/*.json + xlsx.

Rulare locală:  ANTHROPIC_API_KEY=... python agent/hunt.py [--model claude-...] [--slot dimineata|seara]
În GitHub Actions rulează automat (vezi .github/workflows/hunt.yml).
"""
import argparse, datetime as dt, json, os, re, sys, pathlib
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parent.parent
AGENT = ROOT / "agent"
DATA = ROOT / "data"
APP_VERSION = (ROOT / "VERSION").read_text().strip()


def load_cfg():
    cfg = json.loads((AGENT / "config.json").read_text())
    try:  # ce a învățat agent/learn.py la rulările anterioare
        cfg["learned"] = json.loads((DATA / "learned.json").read_text())
        cfg["targets_eur_pp"] = {**cfg["targets_eur_pp"], **cfg["learned"].get("targets_eur_pp", {})}
    except (FileNotFoundError, ValueError):
        cfg["learned"] = {}
    return cfg


def learned_notes(cfg):
    L = cfg.get("learned") or {}
    notes = []
    if L.get("prefer"):
        notes.append("Utilizatorul a apreciat (👍) aceste destinații; caută-le cu prioritate dacă au oferte bune: " + ", ".join(L["prefer"]) + ".")
    if L.get("avoid"):
        notes.append("Utilizatorul NU vrea (👎) aceste destinații; nu le include: " + ", ".join(L["avoid"]) + ".")
    if L.get("often_seen"):
        notes.append("Apar des în rapoartele anterioare; include-le doar dacă prețul a scăzut, altfel caută destinații noi: " + ", ".join(L["often_seen"]) + ".")
    if L.get("record_lows"):
        notes.append("La ultima rulare aveau prețul cel mai mic din istoric (verifică dacă se mai țin): " + ", ".join(L["record_lows"]) + ".")
    return ("\n\nCE AM ÎNVĂȚAT DIN RULĂRILE ANTERIOARE\n- " + "\n- ".join(notes)) if notes else ""


def build_prompt(cfg, now, slot):
    t = (AGENT / "prompt.md").read_text()
    schema = (AGENT / "schema.json").read_text()
    targets = ", ".join(f"{k} ≤{v} €" for k, v in cfg["targets_eur_pp"].items())
    return (t.replace("{home_city}", cfg["home_city"])
             .replace("{travellers}", cfg["travellers"])
             .replace("{today}", now.strftime("%A %d.%m.%Y %H:%M"))
             .replace("{slot}", slot)
             .replace("{horizon_months}", str(cfg["horizon_months"]))
             .replace("{exclude}", "; ".join(cfg["exclude"]) or "nimic")
             .replace("{holidays}", ", ".join(cfg["holidays"]))
             .replace("{targets}", targets)
             .replace("{home_airport}", cfg["home_airport"])
             .replace("{offers_min}", str(cfg["offers_min"]))
             .replace("{offers_max}", str(cfg["offers_max"]))
             .replace("{schema}", schema)) + learned_notes(cfg)


def call_claude(cfg, model, prompt):
    import anthropic
    client = anthropic.Anthropic()
    tools = [{"type": cfg["web_search_tool"], "name": "web_search", "max_uses": cfg["max_searches"]}]
    messages = [{"role": "user", "content": prompt}]
    for _ in range(8):  # web search poate întoarce pause_turn: continuăm conversația
        # streaming e obligatoriu pentru cereri lungi (max_tokens mare + căutări web)
        with client.messages.stream(model=model, max_tokens=cfg["max_tokens"], tools=tools, messages=messages) as stream:
            resp = stream.get_final_message()
        if resp.stop_reason == "pause_turn":
            messages.append({"role": "assistant", "content": resp.content})
            continue
        break
    text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
    usage = getattr(resp, "usage", None)
    return text, (usage.model_dump() if usage else {})


def parse_json(text):
    text = text.strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.M).strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0:
        raise ValueError("Modelul nu a întors JSON")
    return json.loads(text[start:end + 1])


def enrich(d, cfg, model, now, slot, usage):
    eur = float(d.get("fx", {}).get("eur_ron") or 0) or None
    for o in d.get("offers", []):
        o["total_pp_eur"] = round(float(o.get("total_pp_eur") or 0), 2)
        o["total_2_eur"] = round(o["total_pp_eur"] * 2, 2)
        o["total_2_ron"] = round(o["total_2_eur"] * eur) if eur else None
        tgt = cfg["targets_eur_pp"].get(o.get("category"))
        if tgt and o["total_pp_eur"] < 0.6 * tgt:
            o["hot"] = True
    d["offers"] = sorted(d.get("offers", []), key=lambda o: o["total_pp_eur"])
    d["meta"] = {"generated_at": now.isoformat(), "slot": slot, "model": model,
                 "app_version": APP_VERSION, "usage": usage}
    return d


def write_outputs(d, now, slot):
    DATA.mkdir(exist_ok=True); (DATA / "history").mkdir(exist_ok=True); (DATA / "xlsx").mkdir(exist_ok=True)
    stem = f"{now:%Y-%m-%d}-{slot}"
    for p in (DATA / "latest.json", DATA / "history" / f"{stem}.json"):
        p.write_text(json.dumps(d, ensure_ascii=False, indent=2))
    hist = sorted((DATA / "history").glob("*.json"), reverse=True)
    (DATA / "index.json").write_text(json.dumps([h.stem for h in hist[:120]], ensure_ascii=False))
    sys.path.insert(0, str(AGENT))
    from to_xlsx import write_xlsx
    write_xlsx(d, DATA / "xlsx" / f"Oferte {stem}.xlsx")
    write_xlsx(d, DATA / "xlsx" / "latest.xlsx")
    return stem


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model"); ap.add_argument("--slot")
    ap.add_argument("--from-file", help="sare peste API și folosește un JSON existent (test)")
    a = ap.parse_args()
    cfg = load_cfg()
    now = dt.datetime.now(ZoneInfo("Europe/Bucharest"))
    slot = a.slot or ("dimineata" if now.hour < 14 else "seara")
    model = a.model or os.environ.get("HUNT_MODEL") or cfg["model"]
    if a.from_file:
        d, usage = json.loads(pathlib.Path(a.from_file).read_text()), {}
    else:
        prompt = build_prompt(cfg, now, slot)
        last_err = None
        for m in [model] + [x for x in cfg.get("fallback_models", []) if x != model]:
            try:
                text, usage = call_claude(cfg, m, prompt)
                d = parse_json(text); model = m; break
            except Exception as e:  # model retras/indisponibil sau JSON greșit → următorul model
                last_err = e; print(f"[{m}] eșec: {e}", file=sys.stderr)
        else:
            raise SystemExit(f"Toate modelele au eșuat: {last_err}")
    d = enrich(d, cfg, model, now, slot, usage)
    print("Scris:", write_outputs(d, now, slot), "|", len(d["offers"]), "oferte |", model)


if __name__ == "__main__":
    main()
