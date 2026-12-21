"""Excel cu foaia „Oferte” (filtre, linkuri, lei + euro) și „Hack”."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

HDR = ["Destinație", "Date", "Plecare din", "Companie", "Direct/escale", "Bagaj inclus",
       "Zbor/pers. (€)", "Drum din Cluj/pers. (€)", "Cazare", "Notă", "Nopți", "Cazare/2 (€)",
       "Cel mai ieftin site cazare", "Total/pers. (€)", "Total/pers. (lei)", "Total 2 pers. (€)",
       "Total 2 pers. (lei)", "Categorie", "Anulare", "Estimare", "Sursă", "Link Booking", "Link Vio", "Link zbor"]
LINK = Font(color="0563C1", underline="single")


def _link(c):
    if isinstance(c.value, str) and c.value.startswith("http"):
        c.hyperlink = c.value; c.font = LINK


def write_xlsx(d, path):
    eur = d.get("fx", {}).get("eur_ron") or 0
    wb = Workbook(); ws = wb.active; ws.title = "Oferte"; ws.append(HDR)
    for o in d.get("offers", []):
        s = (o.get("stays") or [{}])[0]
        i = ws.max_row + 1
        ws.append([f'{o.get("flag","")} {o["destination"]}', f'{o.get("date_from")} – {o.get("date_to")}',
                   o.get("departure_airport"), o.get("airline"), "Direct" if o.get("direct") else "Cu escală",
                   o.get("baggage"), o.get("flight_pp_eur"), o.get("from_cluj_pp_eur") or 0,
                   f'{s.get("name","")} ({s.get("type","")}, {s.get("location","")})', s.get("rating"),
                   o.get("nights"), s.get("total_eur"), s.get("cheapest_site"), None, None, None, None,
                   o.get("category"), s.get("cancellation"), "da" if o.get("estimate") else "nu",
                   o.get("source"), s.get("link_booking"), s.get("link_vio"), o.get("link_flight")])
        ws[f"N{i}"] = f"=G{i}+H{i}+L{i}/2"; ws[f"O{i}"] = f"=ROUND(N{i}*{eur},0)"
        ws[f"P{i}"] = f"=N{i}*2"; ws[f"Q{i}"] = f"=ROUND(P{i}*{eur},0)"
        for col in "VWX": _link(ws[f"{col}{i}"])
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="1F4E78")
        c.alignment = Alignment(wrap_text=True)
    for col in "GHLNP":
        for c in ws[col][1:]: c.number_format = '#,##0.00 €'
    for col in "OQ":
        for c in ws[col][1:]: c.number_format = '#,##0 "lei"'
    for i, w in enumerate([26, 24, 12, 18, 12, 14, 10, 10, 44, 6, 6, 10, 24, 10, 10, 10, 11, 14, 18, 8, 30, 40, 30, 40], 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.auto_filter.ref = f"A1:X{ws.max_row}"; ws.freeze_panes = "B2"
    fx = d.get("fx", {})
    ws.append([]); ws.append([f'Curs BNR {fx.get("date")}: 1 EUR = {fx.get("eur_ron")} lei; 1 USD = {fx.get("usd_ron")} lei. '
                              f'Model: {d.get("meta",{}).get("model")}. „Estimare: da” = preț fără date exacte.'])
    h = d.get("hack")
    if h and h.get("segments"):
        hs = wb.create_sheet("Hack"); hs.append(["Segment", "Companie", "Preț/pers. (€)", "Notă", "Link"])
        for s in h["segments"]:
            hs.append([s.get("segment"), s.get("airline"), s.get("price_pp_eur"), s.get("note"), s.get("link")]); _link(hs.cell(hs.max_row, 5))
        n = hs.max_row
        hs.append(["TOTAL/pers.", None, f"=SUM(C2:C{n})", h.get("risk"), None])
        for c in hs[1]: c.font = Font(bold=True)
        for i, w in enumerate([48, 14, 14, 50, 60], 1): hs.column_dimensions[get_column_letter(i)].width = w
    wb.save(path)
