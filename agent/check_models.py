"""Compară modelul din config.json cu lista de modele disponibile în API și semnalează schimbări."""
import json, pathlib, anthropic
cfg = json.loads((pathlib.Path(__file__).parent / "config.json").read_text())
ids = [m.id for m in anthropic.Anthropic().models.list(limit=100)]
notes = []
if cfg["model"] not in ids:
    notes.append(f"Modelul configurat `{cfg['model']}` nu mai apare în API. Schimbă-l în agent/config.json.")
same_family = [i for i in ids if i.split("-")[1:2] == cfg["model"].split("-")[1:2] and i != cfg["model"]]
if same_family:
    notes.append("Alte versiuni din aceeași familie: " + ", ".join(same_family[:5]))
notes.append("Disponibile acum: " + ", ".join(ids[:12]))
print("notice=" + " ".join(notes) if len(notes) > 1 or cfg["model"] not in ids else "notice=")
