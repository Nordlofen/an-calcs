"""Kontrollera exporterade sidor, data och länkar för alla fyra projekteringsfallen."""
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT.parent / "an-print" / "src")]

from an_calcs.notebook import Palfundament


class TestFundamentPdf(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("playwright") and importlib.util.find_spec("pymupdf"),
                         "PDF-tester kräver notebook-tilläggen.")
    def test_faltpale_a3(self):
        import pymupdf
        f = Palfundament(n_p=1, paltyp="stal", profil="RR170", n_k_x=4, n_k_y=5, extra_ok="ja")
        self.addCleanup(f.close)
        with pymupdf.open(stream=f._pdf(), filetype="pdf") as doc:
            self.assertEqual(len(doc), 1)
            self.assertAlmostEqual(doc[0].rect.width, 1191, delta=2)
            text = " ".join(doc[0].get_text().split())
            for part in ("Fältpålefundament", "P1 centrerad i fundamentet.", "Stående C-byglar X 4 Ø12",
                         "Stående C-byglar Y 5 Ø12", "Fundament L × B × h 800 × 800 × 570",
                         "h avser total höjd inklusive bottenplattans tjocklek.",
                         "Stålrörspålar eller betongpålar Ingjutning till ÖK plåt 100", "Basnät X och Y",
                         "Förstärkning X och Y", "dragen armering i bottenplattans överkant utförs separat."):
                self.assertIn(part, text)
            self.assertEqual(text.count("Se armeringsunderlag bottenplatta"), 2)
            self.assertEqual(text.count("h = 570"), 2)
            self.assertNotRegex(text, "¹|Fundamenthöjden inkluderar|Fritt över|Täckskikt")
            self.assertNotRegex(text, "RR170|Ytterdiameter|Tryckplåt per påle")
            self.assertNotRegex(text, r"Bottenplatta / förtjockning|\b(200|370)\b")
            self.assertNotRegex(text, "Betong|Armeringsstål|FEM-Design|samma utbredning|Ø10 c/c")
            self.assertNotRegex(text, "ULS|SLS|Felslagning|Beräkningsunderlag|NaN|undefined")
        f.uppdatera(paltyp="betong", h_ing=120)
        for choice, label in (("x", "X"), ("y", "Y"), ("nej", "Ej föreskriven")):
            with self.subTest(extra_ok=choice):
                f.uppdatera(extra_ok=choice)
                with pymupdf.open(stream=f._pdf(), filetype="pdf") as doc:
                    text = " ".join(doc[0].get_text().split())
                self.assertIn("Stålrörspålar eller betongpålar Ingjutning 120", text)
                self.assertNotRegex(text, "Pållängd|Fritt över|Täckskikt|1 st 300")
                reference = "Se armeringsunderlag bottenplatta"
                expected = label if choice == "nej" else f"{label} {reference}"
                self.assertIn(f"Basnät X och Y {reference} Förstärkning {expected} Principskiss", text)

    def test_skydda_mot_gamla_indata(self):
        fund = Palfundament()
        self.addCleanup(fund.close)
        request = dict(action="pdf", pdf_request="1", underlag="bada", meta={},
                       inputs=fund.inputs.copy(), titel=fund.titel)
        with patch.object(fund, "send") as send, patch.object(fund, "_pdf", return_value=b"%PDF") as render:
            fund._message(None, request, [])
            send.assert_called_once_with({"pdf_request": "1"}, buffers=[b"%PDF"])
            fund.uppdatera(b_x=200)
            fund._message(None, request, [])
            self.assertIn("ändrats", send.call_args.args[0]["error"])
            render.assert_called_once()
        with self.assertRaisesRegex(ValueError, "projektering"):
            fund._pdf("annat")
        fund.uppdatera(cc=-1)
        with self.assertRaises(ValueError):
            fund._pdf()

    @unittest.skipUnless(importlib.util.find_spec("playwright") and importlib.util.find_spec("pymupdf"),
                         "PDF-tester kräver notebook-tilläggen.")
    def test_pdf(self):
        import pymupdf

        cases = [
            ("projektering", dict(typ="vagg", korg="nej", n_k=2)),
            ("projektering", dict(n_p=4, a_p=25, h=1000)),
            ("berakning", dict(typ="vagg", felslagning="individuell", dx_1=-40, alpha_target=45, steg=0, u=None)),
            ("berakning", dict(alpha_target=70, steg=0, u=80)),
            ("berakning", dict(n_p=4, b_y=1500, korg="nej", u=None)),
            ("berakning", dict(n_p=4, typ="vagg", felslagning="individuell", dx_4=-40, u=None, N_Ed=3200)),
            ("berakning", dict(n_p=4, typ="vagg", felslagning="individuell", dx_4=-80,
                               lika_laster="nej", R_Ed_1=901)),
            ("berakning", dict(n_p=4, nodarea="sexhorning", lika_laster="nej", R_Ed_3=1200, R_SLS_2=1100)),
            ("berakning", dict(n_p=4, nodarea="auto")),
            ("berakning", dict(felslagning="individuell", dy_1=40, N_Ed=1600)),
            ("bada", dict(korg="nej", sammanhallning="nej", lager=2, delta=50)),
            ("bada", dict(n_p=4, typ="vagg", paltyp="stal", profil="RR170", a_pl=350,
                          b_x=250, cc=800, h=650, L=1600, B=1600, n=6, phi=25, s=100)),
            ("bada", dict(n_p=4, lika="nej", n_y=6, phi_y=16, nodarea="romb",
                               b_sprick_x=750, varaktighet="kort", vidhaftning="slat", sprickregel="EC2",
                               felslagning="individuell", dx_2=30, tolerans=20, N_Ed=2500,
                               lika_laster="nej", R_Ed_2=1200)),
        ]
        for kind, params in cases:
            with self.subTest(params=params), tempfile.TemporaryDirectory() as td:
                stage = {"projektering": "Programhandling", "berakning": "Systemhandling",
                         "bada": "Bygghandling"}[kind] if params.get("n_p") == 4 else ""
                fund = Palfundament(titel="PF <A>", projektuppgifter=dict(
                    projektskede=stage, berakningsansvarig="Anna Test", datum="2026-12-17", kommentar_projektering="Hus <B>",
                    kommentar_berakning="Lastfall <C>"), **params)
                self.addCleanup(fund.close)
                path = Path(td)/"test.pdf"
                try:
                    fund.exportera_pdf(path, kind, projekt="Hus B", revision="B",
                                       nomenklatur=params.get("n_p") == 4)
                except RuntimeError as err:
                    if "kräver Chrome" in str(err):
                        self.skipTest(str(err))
                    raise
                with pymupdf.open(path) as doc:
                    pages = list(doc)
                    for page in pages:
                        self.assertNotIn("EJ BYGGHANDLING", page.get_text())
                        for label in ("PROGRAMHANDLING", "SYSTEMHANDLING", "BYGGHANDLING"):
                            self.assertEqual(page.get_text().count(label), int(label == stage.upper()))
                    start = int(kind != "berakning")
                    if start:
                        sheet = pages[0]
                        self.assertAlmostEqual(sheet.rect.width, 1191, delta=2)
                        self.assertAlmostEqual(sheet.rect.height, 842, delta=2)
                        self.assertTrue(sheet.get_images())
                        drawing = sheet.get_text()
                        quantities = " ".join(drawing.split())
                        self.assertIn("Armeringsstål", quantities)
                        self.assertIn("Täckskikt sidor, TB", quantities)
                        self.assertIn("h avser total höjd inklusive bottenplattans tjocklek.", quantities)
                        self.assertEqual(quantities.count("¹ Fundamenthöjden inkluderar bottenplattans tjocklek."), 1)
                        height = f"{fund.result['h']:,.0f}".replace(",", " ")
                        self.assertEqual(quantities.count(f"h = {height}¹"), 2)
                        self.assertIn("Betong, brutto", quantities)
                        self.assertIn("Armering totalt", quantities)
                        if params.get("paltyp") == "stal":
                            # 12 bärjärn (109,94 kg), 6 stående (13,11 kg) och 2 liggande (5,89 kg).
                            self.assertIn("1,664 m³ Armering totalt ≈ 128,9 kg", quantities)
                        elif params.get("a_p"):
                            self.assertIn("5,29 m³ Armering totalt ≈ 330,1 kg", quantities)
                        elif params.get("n_k") == 2:
                            self.assertIn("2,208 m³ Armering totalt ≈ 84,1 kg", quantities)
                        elif params.get("lager") == 2:
                            self.assertIn("2,3 m³ Armering totalt ≈ 168,6 kg", quantities)
                        self.assertIn("Dimensioneringsförutsättningar", drawing)
                        self.assertIn("Största beaktade felslagning", drawing)
                        self.assertNotIn("tolerans", drawing.lower())
                        if params.get("lika_laster") == "nej":
                            self.assertIn("ULS [kN]", drawing)
                            self.assertIn("1 200", " ".join(drawing.split()))
                        else:
                            self.assertIn("900 kN/påle", drawing)
                        self.assertNotIn("Lastfall <C>", drawing)
                        if params.get("a_p"):
                            self.assertIn("UK korg 125 mm", drawing)
                            self.assertIn("Fritt över påltopp", drawing)
                        self.assertNotIn("ANMÄRKNING", drawing)
                        self.assertNotIn("Principiell armering", drawing)
                        self.assertNotIn("detaljprojekteras separat", drawing)
                        self.assertNotIn("KONTROLLER ATT GRANSKA", drawing)
                        if params.get("typ") == "vagg":
                            self.assertIn("tvärs väggen", drawing)
                            self.assertIn("längs väggen", drawing)
                        if params.get("n_p") == 4:
                            wall = params.get("typ") == "vagg"
                            # Same position in plan, both sections and the schedule.
                            for pos in range(1, 4 if wall else 5):
                                self.assertEqual(drawing.splitlines().count(str(pos)), 4)
                            widths = [(d["width"] or 0)*25.4/72 for d in sheet.get_drawings()]
                            plan_width = 1.08 if wall else 0.52
                            self.assertTrue(any(abs(w-plan_width) < .01 for w in widths))
                        for text in ("Hus B", "PF <A>", "Snitt A", "Snitt B", "Armeringsförteckning",
                                     "BERÄKNINGSANSVARIG", "Anna Test", "2026-12-17", "Hus <B>"):
                            self.assertIn(text, drawing)
                        if params.get("korg") == "nej":
                            self.assertNotIn("Stående C-byglar", drawing)
                        if params.get("paltyp") == "stal":
                            self.assertIn("RR170", drawing)
                            self.assertIn("350 × 350 × 30", drawing)
                    if kind == "projektering":
                        self.assertEqual(len(doc), 1)
                        continue
                    report = pages[start:]
                    n = fund.inputs["n_p"]
                    overview = report[0].get_text().splitlines()
                    for i in range(1, n+1):
                        self.assertIn(f"N{i}", overview)
                        self.assertIn(f"P{i} · N{n+i}", overview)
                    self.assertEqual(doc.pagemode, "UseOutlines")
                    toc = doc.get_toc()
                    if start:
                        self.assertEqual(toc[0], [1, "Projekteringsunderlag · A3", 1])
                    self.assertEqual(toc[start], [1, "Översikt", start+1])
                    self.assertIn([2, "Kontroller", start+1], toc)
                    text = " ".join(" ".join(page.get_text().split()) for page in report)
                    self.assertIn([1, "1 Indata och laster", start+2], toc)
                    self.assertIn([2, "1.1 Geometri, material och armering", start+2], toc)
                    chapter = section = 0
                    for level, name, _ in toc[toc.index([1, "1 Indata och laster", start+2]):]:
                        if level == 1:
                            chapter += 1
                            section = 0
                            self.assertTrue(name.startswith(f"{chapter} "), name)
                            self.assertEqual(text.count(name.split(" ", 1)[1]), 1, name)
                        else:
                            section += 1
                            self.assertTrue(name.startswith(f"{chapter}.{section} "), name)
                        self.assertNotIn("forts.", name)
                    self.assertEqual(text.count("Per dragband:"), 2 if n == 4 and params.get("typ") != "vagg" else 1)
                    self.check_members_and_nodes(fund.result, pages, toc, text)
                    for _, name, number in toc[start+1:]:
                        self.assertIn(name, " ".join(pages[number-1].get_text().split()))
                    self.assertGreaterEqual(len(report), 5)
                    for i, page in enumerate(report, 1):
                        self.assertAlmostEqual(page.rect.width, 595, delta=2)
                        self.assertAlmostEqual(page.rect.height, 842, delta=2)
                        self.assertIn(f"{i} av {len(report)}", page.get_text())
                        # Chromium uses Type3 for MathML. Subscripts and nested fractions are smaller.
                        sizes = [span["size"] for block in page.get_text("dict")["blocks"]
                                 for line in block.get("lines", []) for span in line["spans"]
                                 if span["font"].startswith("Type3")]
                        if sizes:
                            self.assertAlmostEqual(max(sizes), 9, delta=0.05)
                    links = report[0].get_links()
                    self.assertGreater(len(links), 5)
                    self.assertTrue(all(start <= link["page"] < len(doc) for link in links))
                    self.assertEqual("Auto · antagen symmetri" in text, fund.inputs["u"] is None)
                    self.assertNotIn("Betong, brutto", text)
                    angles = fund.result["angles"]
                    self.assertEqual(len(angles), 8 if n == 4 and params.get("typ") != "vagg" else n)
                    within = sum(45 <= p["alpha"] <= 70 for p in angles)
                    count = f"{within} av {len(angles)} inom intervallet"
                    first = " ".join(report[0].get_text().split())
                    self.assertIn("45° ≤ α ≤ 70°", first)
                    self.assertIn(count, first)
                    heading = "2.2 Vinkelkontroll mellan trycksträva och dragband"
                    number = next(i for level, title, i in toc if level == 2 and title == heading)
                    self.assertTrue(any(link["page"] == number-1 for link in links))
                    detail = " ".join(pages[number-1].get_text().split()).split(heading)[1]
                    self.assertIn(count, detail)
                    for p in angles:
                        i, j, k = p["joint"]
                        axis = p.get("axis", "x").upper()
                        self.assertIn(f"P{int(j)-n} · N{j} N{i}–N{j} N{j}–N{k} {axis}", detail)
                    self.assertEqual(detail.count("Under 45°"), sum(p["alpha"] < 45 for p in angles))
                    self.assertEqual(detail.count("Över 70°"), sum(p["alpha"] > 70 for p in angles))
                    shifted = any(d["dr"] for d in fund.result["offsets"])
                    if params.get("dx_4"):
                        self.assertIn("P4 · 900 kN", text)
                        self.assertIn("P3 · 900 kN", text)
                    if n == 2:
                        self.assertIn("P1 · 900 kN", text)
                        self.assertIn("P2 · 900 kN", text)
                    self.assertEqual("Felslagning i plan" in text, shifted)
                    if shifted:
                        for i in range(1, n+1):
                            # The overview, offset plan and pile load table share the same IDs.
                            self.assertGreaterEqual(text.count(f"P{i} · N{n+i}"), 3)
                    if params.get("dx_2"):
                        for item in ("Toleransradie 20 mm", "Största Δr: 30 mm", "Egen snittbredd",
                                     "Korttid", "Slät stång", "EC2 · rekommenderat"):
                            self.assertIn(item, text)
                    self.assertNotRegex(text, "undefined|NaN|null")
                    self.assertIn("Beräkningsansvarig: Anna Test", text)
                    self.assertIn("Lastfall <C>", text)
                    self.assertNotIn("Hus <B>", text)
                    self.assertEqual("Bilaga · Nomenklatur" in text, params.get("n_p") == 4)
                    for key in ("Per dragband:", "Sprickbredd", "Tryck i nodzonerna", "Insatta värden"):
                        self.assertIn(key, text)
                    for removed in ("Omfattning.", "Avgränsning.", "Att granska.", "projekterade remsor",
                                    "Lastöverföring vid excentricitet", "Rang ", "Residual", "ΣR − N",
                                    "Montagearmering ingår inte i bärande area"):
                        self.assertNotIn(removed, text)
                    self.assertIn("Lokal nodjämvikt. Dragband och diagonala trycksträvor dimensioneras "
                                  "utifrån lokal jämvikt vid respektive pålnod. För varje dragband är det "
                                  "största erforderliga kraftbeloppet vid dess ändnoder dimensionerande. "
                                  "Övre horisontella trycksträvor antas ha samma kraftbelopp som motsvarande dragband.", text)
                    intro = "Pålreaktionerna kan även innefatta laster från anslutande bottenplatta"
                    differs = fund.result["loads"]["uls"]["difference"] != 0
                    self.assertEqual(text.count(intro), int(differs))
                    if differs:
                        load = "vägglasten" if params.get("typ") == "vagg" else "pelarlasten"
                        self.assertIn(f"{intro} och behöver därför inte summera till den dimensionerande "
                                      f"{load}. Origo i fundamentets centrum.", text)
                    if params.get("dy_1"):
                        self.assertEqual(text.count("Tvärkraft per påle:"), 2)
                    if params.get("nodarea") == "romb":
                        self.assertIn("Ej beräknad", text)
                        self.assertIn("Pålläge utanför tolerans", text)
                        self.assertIn("Dragband och sprickbredd · Y", text)
                    if params.get("paltyp") == "stal":
                        self.assertIn("83,5 %", text)
                        self.assertIn("0,167 ≤ 0,200 mm", text)
                        self.assertNotIn("Dragband Y", text)

    def check_members_and_nodes(self, result, pages, toc, text):
        headings = {s.split(" ", 1)[0]: (s, pages[i-1]) for level, s, i in toc if level == 2}
        uls, sls = result["loads"]["uls"], result["loads"]["sls"]
        diagonal = result["members"][uls["diagonal"]]
        end = diagonal["end"]
        lower, page = headings["3.1"]
        self.assertTrue(lower.startswith(f"3.1 Undre nod ({result['check']['nodtyp']}) · {end}"))
        self.assertTrue(page.get_images())
        self.assertNotIn("N5–N8", lower)
        self.assertNotIn("N1–N4", headings["3.2"][0])
        self.assertNotRegex(text, "Vald modell|Vald yta:|Hela blocket:|Analogi med övre nod|Vy längs")
        model = {"romb": "Romb", "rektangel": "Rektangel", "sexhorning": "Sexhörning"}
        caption = f"Projektion av pålnod {end} · {model[result.get('area_model', 'rektangel')]}"
        self.assertEqual(text.count(caption), 2)
        self.assertIn("3D-vy ej skalenlig.", text)
        self.assertTrue(all("–N" not in name for name, _ in headings.values()))
        if result["numbers"]["A_2"] is None:
            self.assertIn("Tryckarea ej beräknad", text)
            self.assertNotIn("Verksam tryckarea:", text)
        else:
            self.assertIn("Diagonalens tryckarea", text)
            self.assertIn("Verksam tryckarea:", text)
            appendix = text.partition("Bilaga · Nomenklatur")[2]
            if appendix:
                area = f"{result['numbers']['A_2']:,.0f}".replace(",", " ")
                self.assertRegex(appendix, rf"[A𝐴]2 Diagonalens tryckarea {area} mm²")

        table = headings["2.4"][1].get_text("dict")
        highlighted = [span for block in table["blocks"] for line in block.get("lines", [])
                       for span in line["spans"] if span["color"] == 0x00665D]
        self.assertIn("Dimensionerande värde", text)
        self.assertIn("Diagonal trycksträva", text)
        self.assertIn("Horisontell trycksträva", text)
        axes = "xy" if "y" in uls else "x"
        self.assertEqual(len(highlighted), 1 + 3*len(axes))
        for chapter, axis in enumerate(axes, 4):
            for sub, load, key in ((2, uls, "uls_node"), (3, sls, "sls_node")):
                tie = result["members"][load[axis]]
                self.assertTrue(headings[f"{chapter}.{sub}"][0].endswith(tie[key]))
        if end == "N8" and result.get("wall"):
            self.assertEqual(headings["3.2"][0], "3.2 Övre nod (CCC) · N4")
            self.assertEqual(headings["4.1"][0], "4.1 Dragband X · N8")
            if uls["piles"][0] == 901:
                self.assertIn("N8 (diagonal) · N5 (påltopp)", lower)
        if result.get("area_model") == "sexhorning":
            self.assertEqual(headings["4.1"][0], "4.1 Dragband X · ULS N7 · SLS N6")
