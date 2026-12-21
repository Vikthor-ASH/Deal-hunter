# ✈️ Vânătorul de oferte

**📱 Aplicația:** https://vikthor-ash.github.io/Deal-hunter/ · **⚙︎ Rulări și program:** https://vikthor-ash.github.io/Deal-hunter/runs.html

Aplicație de telefon (PWA) care caută singură, de două ori pe zi, cele mai ieftine vacanțe **zbor + cazare** din Cluj pentru 2 persoane: city break, soare, exotic și escapade de sărbători. Ofertele apar sortate după preț, cu linkuri directe de rezervare, costuri ascunse și un Excel pentru fiecare raport.

**Ce poți face din aplicație**
- vezi ofertele curente, filtrate pe categorii, plecare din Cluj, lei/euro;
- deschizi orice raport mai vechi din istoric și descarci Excel-ul lui;
- pornești o vânătoare acum, alegi orele la care rulează automat sau o oprești (pagina *Rulări și program*), fără niciun token;
- dai 👍/👎 ofertelor: vânătorul învață ce-ți place;
- decizi cine o poate folosi: doar tu sau oricine are linkul (cu limită zilnică de rulări);
- o instalezi pe ecranul telefonului ca pe o aplicație obișnuită.

**Cum învață singur (după fiecare rulare, `agent/learn.py`)**
- ține istoricul prețurilor pe destinație și marchează *↓ scăderi* și *📉 minim istoric*;
- își ajustează țintele de preț pe categorie din prețurile reale văzute (după ~10 observații);
- caută mai des destinațiile cu 👍, nu le mai aduce pe cele cu 👎 și caută destinații noi în locul celor care apar mereu.

**Cum merg butoanele fără token:** fiecare buton deschide un *issue* precompletat (`[run]`, `[program] 07:47, 19:47`, `[acces] public`, `[like] Napoli`…). Apeși *Create*, iar workflow-ul `commands.yml` execută comanda, răspunde în issue și îl închide. Programul stă în `data/schedule.json`; `tick.yml` verifică la 30 de minute dacă e ora și pornește `hunt.yml`.

```
aplicație (butoane) → issue [comandă] → commands.yml ─┐
tick.yml (la 30 min, data/schedule.json) ─────────────┴→ hunt.yml → agent/hunt.py → agent/learn.py
                                     ↓ data/latest.json, istoric, Excel, memory.json, learned.json
GitHub Pages  →  index.html + runs.html (PWA, instalabilă)
```

## Instalare (o singură dată, ~10 minute)

1. **Creează repo-ul** `Deal-hunter` pe https://github.com/Vikthor-ASH (Public, ca Pages să fie gratuit) și urcă tot conținutul acestui folder.
   Din terminal: `git init && git add . && git commit -m "v1.0.0" && git branch -M main && git remote add origin https://github.com/Vikthor-ASH/Deal-hunter.git && git push -u origin main`
2. **Cheia API**: Settings → Secrets and variables → Actions → *New repository secret* → `ANTHROPIC_API_KEY` = cheia ta de pe https://console.anthropic.com. Activează și **Web search** în consola Anthropic (Settings → Privacy/Tools), dacă e cerut.
3. **GitHub Pages**: Settings → Pages → *Deploy from a branch* → `main` / `/ (root)`. După ~1 minut aplicația e la `https://vikthor-ash.github.io/Deal-hunter/`.
4. **Pe telefon**: deschide adresa → *Add to Home Screen* (iPhone: Share → Adaugă pe ecranul principal; Android: meniul ⋮ → Instalează aplicația).
5. **Test**: Actions → *Vânătoare de oferte* → **Run workflow**.

## Modele și versiuni

- Modelul e în `agent/config.json` (`model`), cu `fallback_models`: dacă unul e retras sau dă eroare, se trece automat la următorul.
- Poți forța alt model fără să modifici codul: variabila de repo `HUNT_MODEL` (Settings → Variables) sau câmpul *model* la **Run workflow**.
- În fiecare luni, `models.yml` verifică lista de modele din API și deschide un *issue* dacă modelul tău nu mai există sau a apărut o versiune nouă din aceeași familie.
- Dependabot propune lunar actualizări pentru acțiuni și pachete Python.
- Versiunea aplicației e în `VERSION`; fiecare raport memorează modelul și versiunea folosite (le vezi în ⚙︎ din aplicație).

## Personalizare

- `agent/prompt.md`: instrucțiunile vânătorului (metoda Berta, onestitate).
- `agent/config.json`: oraș/aeroport de plecare, ținte de preț, sărbători, câte oferte, câte căutări web.
- `agent/schema.json`: forma datelor pe care le citește aplicația.
- Ora rulării: din aplicație, pagina **Rulări și program** (sau direct în `data/schedule.json`, ora României).

## Cost

Fiecare rulare consumă tokeni Claude plus căutări web (facturate separat de Anthropic). Ține `max_searches` mic dacă vrei cost redus și urmărește consumul în consola Anthropic. GitHub Actions și Pages sunt gratuite pentru repo-uri publice.

## Rulare locală

```bash
pip install -r requirements.txt
ANTHROPIC_API_KEY=... python agent/hunt.py            # o vânătoare reală
python -m http.server 8000                              # apoi http://localhost:8000
```

Prețurile marcate „~” sunt estimări (preț „de la”, fără date exacte). Verifică mereu pe site înainte de rezervare.
