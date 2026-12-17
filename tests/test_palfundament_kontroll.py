"""Lokala kontroller, redovisning och panel för pålplintar."""
import contextlib
import io
import json
import math
import pathlib
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parent / "an-print" / "src"))

from an_calcs.betong.palfundament import Palfundament_kontroll
from an_print import Panel
from an_print.calcblock import CalcBlock


FALL = dict(
    betong="C40/50", stal="B500B", nodtyp="CCT", a_0=270, u=80,
    theta=56.31, theta_min=56.31, R_Ed=1200, C_Ed=1442.22,
    T_Ed=800, T_SLS=560, phi=20, n=8, s=100, h=1000, d=920,
    c=70, w_max=0.2,
)
OVRE = dict(ovre=True, t=150, typ="pelare", b_x=500, b_y=500, C_h=800, N_Ed=2400)


def resultat(**andra):
    details = Palfundament_kontroll({**FALL, **andra})
    json.dumps(details, allow_nan=False)
    return {i["namn"]: i["value"] for block in ("indata", "delresultat", "slutresultat")
            for i in details[block]["items"]}


class TestKontroll(unittest.TestCase):
    def test_tvapalar_nod_och_dragband(self):
        # Tvåpålsarket s. 5–8: största upplagskraft i fall 1, dragkraft i fall 3.
        theta = math.atan2(961.6, 462.5)
        R = 1710 * 750 / 1300
        r = resultat(betong="C30/37", a_0=275, h=1350, d=1202, c=140, u=96, t=480.8,
                     theta=math.degrees(theta), theta_min=64.31, R_Ed=R, C_Ed=R / math.sin(theta),
                     T_Ed=589.06, phi=16, n=7, s=70)
        self.assertAlmostEqual(r["z"], 961.6)
        self.assertAlmostEqual(r["sigma_1"], 13.05, places=2)
        self.assertAlmostEqual(r["sigma_Rd"], 16.46, places=2)
        self.assertAlmostEqual(r["A_s_req"] / r["A_phi"], 6.74, places=2)
        self.assertEqual(r["n_ULS"], 7)

    def test_trepalar_radiell_felslagning(self):
        # Trepålsarket: jämför pålnod, vertikalt pelartryck och ett dragband.
        theta = math.atan2(794, 1100 / math.sqrt(3) + 100 - 125)
        T = 1500 / math.tan(theta) / math.sqrt(3)
        # Liksidig triangel: dragbandet ligger 30 grader från strävans projektion.
        vinkel = math.acos(math.cos(theta) * math.cos(math.radians(30)))
        r = resultat(betong="C35/45", nodtyp="CTT", a_0=275, u=92, t=120, d=854, c=136,
                     theta=math.degrees(theta), theta_min=math.degrees(vinkel),
                     R_Ed=1500, C_Ed=1500 / math.sin(theta), T_Ed=T, C_h=T, N_Ed=4500,
                     ovre=True, typ="pelare", b_x=500, b_y=500)
        self.assertAlmostEqual(r["z"], 794)
        self.assertAlmostEqual(r["a_2"], 274, places=0)
        self.assertAlmostEqual(r["sigma_1"], 19.8, places=1)
        self.assertAlmostEqual(r["sigma_2"], 25.1, places=1)
        self.assertAlmostEqual(r["sigma_0"], 18.0)
        self.assertAlmostEqual(r["A_s_req"], 1530, delta=1)  # 500/1,15 i stället för 435 MPa.

    def test_fyrpalar_felslagning_i_tva_riktningar(self):
        # Fyrpålsarket s. 4–8, 15: fall b, per pålrad. Undvik avrundade vinklar.
        L = 425 * math.sqrt(2) + 100
        for u, z, sigma in [(80, 1085, 17.95), (120, 1065, 16.73)]:
            with self.subTest(u=u):
                theta = math.atan2(z, L)
                T = 1100 * L / z / math.sqrt(2)
                r = resultat(betong="C45/55", nodtyp="CTT", u=u, theta=math.degrees(theta),
                             theta_min=math.degrees(math.acos(math.cos(theta) / math.sqrt(2))),
                             R_Ed=1100, C_Ed=1100 / math.sin(theta), T_Ed=T, T_SLS=0.8 * T)
                self.assertAlmostEqual(r["sigma_2"], sigma, places=2)
                self.assertAlmostEqual(r["A_s_req"] / r["A_phi"], 3.7, places=1)
                self.assertEqual(r["n_ULS"], 4)

    def test_fib_61_exempel_1_3(self):
        # S. 21–22: fib avrundar nodmåttet till 0,40 m och breddar till 0,55 m.
        # Panelen behåller pålens bredd och räknar utan mellanavrundning.
        r = resultat(a_0=350, u=200, theta=56, theta_min=56, R_Ed=2150, C_Ed=2580, T_Ed=1426)
        a_fib = round(r["a_2"], -1)
        self.assertEqual(a_fib, 400)
        self.assertAlmostEqual(r["sigma_2"], 18.34, places=2)
        breddad = r["sigma_2"] * 350 * r["a_2"] / (550 * a_fib)
        self.assertAlmostEqual(breddad, 11.73, places=2)

    def test_samma_grupper_i_hela_redovisningen(self):
        for val in ({}, OVRE, dict(OVRE, typ="vagg", b_fund=900)):
            details = Palfundament_kontroll({**FALL, **val})
            namn = ["Material", "Fackverksgeometri", "Undre nod",
                    "Dragbandsarmering (ULS)", "Sprickbredd (SLS)"]
            if val:
                namn.insert(3, "Övre nod")
            for block in ("indata", "delresultat", "ekvationer"):
                grupper = [item["grupp"] for item in details[block]["items"]]
                self.assertEqual(list(dict.fromkeys(grupper)), namn)
                self.assertEqual(grupper, sorted(grupper, key=namn.index))
            self.assertFalse(any("grupp" in p for p in details["slutresultat"]["items"]))

    def test_nod_vinkel_och_strava(self):
        r = resultat(theta=49.44, theta_min=55)
        self.assertAlmostEqual(r["a_2"], 270 * math.sin(math.radians(49.44)) + 80 * math.cos(math.radians(49.44)))
        self.assertAlmostEqual(r["sigma_1"], 1200000 / 270**2)
        self.assertAlmostEqual(r["sigma_Rd"], 20.944)
        self.assertAlmostEqual(r["sigma_2"], 1442220 / (270 * r["a_2"]))
        self.assertTrue({"A_str", "sigma_Rd_diag", "sigma_diag", "eta_diag", "status_diag"}.isdisjoint(r))
        self.assertEqual(resultat(theta_min=54.999)["k_0"], 1)
        self.assertEqual(resultat(nodtyp="CCC", theta_min=70)["k_0"], 1)
        self.assertEqual(resultat(nodtyp="CTT")["k_i"], 0.75)
        self.assertEqual(resultat(C_Ed=1800)["status_2"], "Uppfyller inte")

    def test_ovre_utan_vinkelhojning(self):
        r = resultat(**OVRE)
        self.assertAlmostEqual(r["sigma_Rd_CCC"], 22.4)
        self.assertAlmostEqual(r["sigma_h"], 800000 / 75000)
        self.assertAlmostEqual(r["sigma_0"], 9.6)
        self.assertNotIn("eta_hor", r)
        self.assertAlmostEqual(r["eta_h"], 800000 / 75000 / 22.4)
        self.assertNotIn("sigma_0", resultat(N_Ed=float("nan")))

    def test_geometri_och_vagg(self):
        r = resultat()
        self.assertEqual((r["a_c"], r["a_t"], r["z"]), (75, 40, 845))
        p = resultat(**dict(OVRE, b_x=300, b_y=600))
        self.assertEqual((p["A_0"], p["A_h"]), (180000, 90000))
        v = resultat(**dict(OVRE, typ="vagg", b_x=250, b_y=None, b_fund=1200, t=180))
        self.assertEqual((v["b_y"], v["b_eff"], v["A_0"], v["A_h"]), (1200, 1200, 300000, 216000))
        self.assertEqual((v["z"], v["sigma_0"]), (830, 8))
        self.assertEqual(v["b_verksam"], 800)

    def test_nodtyp_i_slutresultat(self):
        for nod, val in [("CCC", {}), ("CCT", OVRE), ("CTT", dict(OVRE, typ="vagg", b_fund=900))]:
            with self.subTest(nod=nod):
                cb = CalcBlock(Palfundament_kontroll(dict(FALL, nodtyp=nod, **val)))
                cb.SR()
                namn = [f"Påltopp ({nod})", f"Diagonal vid pålnod ({nod})"]
                if val:
                    namn += ["Horisontellt tryck i övre nod (CCC)",
                             "Tryck under vägg (CCC)" if val["typ"] == "vagg" else "Tryck under pelare (CCC)"]
                namn += ["Dragband ULS", "Stångdiameter", "Sprickbredd SLS"]
                if nod != "CCC":
                    namn.append("Minsta vinkel mellan trycksträva och dragband")
                self.assertEqual([r[0] for r in cb.details["slutresultat"]["table"]["rows"]], namn)
                for rad in namn:
                    self.assertIn(rad, cb.html_sr)
                    self.assertIn(r"\text{" + rad + "}", cb.latex_sr)

    def test_resultattabell_och_valt_band(self):
        r = resultat()
        self.assertAlmostEqual(r["A_s_req"], 1840)
        self.assertEqual(r["n_ULS"], 6)
        self.assertAlmostEqual(r["A_s"], 800 * math.pi)
        self.assertNotIn("A_s_min", r)
        self.assertNotIn("status_min7", r)
        tabell = Palfundament_kontroll(FALL)["slutresultat"]["table"]
        self.assertEqual(len(tabell["rows"]), 6)
        self.assertEqual(tabell["highlight"], [4])
        self.assertEqual(tabell["rows"][4][-1], "Uppfyller inte")
        self.assertEqual(tabell["notes"], [
            "Vald dragbandsarmering: 8 Ø20",
            "Erforderlig dragbandsarmering (ULS): 6 Ø20",
        ])
        self.assertEqual(len(Palfundament_kontroll({**FALL, **OVRE})["slutresultat"]["table"]["rows"]), 8)

    def test_vinkelrad_avser_dragband_inte_horisontalplan(self):
        for angle, ok in [(44.999, False), (45, True), (70, True), (70.001, False)]:
            tab = Palfundament_kontroll(dict(FALL, theta=50, theta_min=angle))["slutresultat"]["table"]
            self.assertTrue(tab["latex_rows"][-1][1].startswith(r"\alpha_{\min}"))
            self.assertEqual(tab["rows"][-1][-1], "Inom intervallet" if ok else "Utanför intervallet")
            self.assertEqual(len(tab["rows"])-1 in tab["highlight"], not ok)
        self.assertNotIn("status_vinkel", resultat(nodtyp="CCC"))

    def test_pallast_visas_inte_i_slutresultat(self):
        cb = CalcBlock(Palfundament_kontroll(dict(FALL, **OVRE, R_Ed="1123,75")))
        cb.SR()
        for text in (cb.latex_sr, cb.html_sr):
            self.assertNotIn("Angiven pållast", text)
            self.assertNotIn("1123,75", text)

    def test_sprickbredd_endast_dragband(self):
        r = resultat()
        self.assertAlmostEqual(r["alpha_e"], 5.67851717)
        self.assertAlmostEqual(r["x"], 164.21286, 4)
        self.assertAlmostEqual(r["A_c_eff"], 160000)
        self.assertAlmostEqual(r["delta_eps"], 0.6 * r["sigma_s"] / 200000)
        self.assertAlmostEqual(r["s_r_max"], 356.45072, 4)
        self.assertAlmostEqual(r["w_k"], 0.23826976)
        self.assertEqual(r["status_w"], "Uppfyller inte")
        self.assertEqual(resultat(T_SLS=0)["w_k"], 0)
        self.assertEqual(resultat(u=120, **OVRE)["w_k"], r["w_k"])
        self.assertAlmostEqual(resultat(sprickregel="EC2")["s_r_max"], r["s_r_max"] + 98)
        self.assertGreater(resultat(T_SLS=800)["delta_eps"], resultat(T_SLS=800, varaktighet="kort")["delta_eps"])

    def test_bredd_och_glest(self):
        r = resultat(n=4, lager=2, d=900)
        self.assertEqual(r["b_verksam"], 400)
        self.assertEqual(r["A_s"], resultat()["A_s"])
        manuellt = resultat(n=4, lager=2, d=900, bredd="manuell", b_sprick=500)
        self.assertLess(manuellt["x"], r["x"])
        for fall, b in ((r, 400), (manuellt, 500)):
            self.assertEqual(fall["b_verksam"], b)
            self.assertAlmostEqual(b * fall["x"]**2 / 2, fall["alpha_e"] * fall["A_s"] * (900 - fall["x"]))
            self.assertAlmostEqual(fall["A_c_eff"], b * fall["h_c_eff"])
        self.assertIn("k_3", resultat(s=400, n=2))
        glest = resultat(s=401, n=2, bredd="manuell", b_sprick=800)
        self.assertNotIn("k_3", glest)
        self.assertAlmostEqual(glest["s_r_max"], 1.3 * (1000 - glest["x"]))

    def test_ogiltiga_indata(self):
        for andra in (dict(theta=""), dict(theta_min=None), dict(u=0), dict(OVRE, typ="vagg"),
                      dict(t=1840), dict(OVRE, b_y=0),
                      dict(n=3.5), dict(s=20), dict(lager=0), dict(ovre=True),
                      dict(bredd="manuell", b_sprick=600),
                      dict(T_SLS=math.inf), dict(nodtyp=""), dict(d=980), dict(d=890), dict(kryptal=2)):
            with self.subTest(andra=andra), self.assertRaises(ValueError):
                resultat(**andra)

    def test_nodarea_och_horisontell_stravarea(self):
        px = {**FALL, **OVRE, "theta": 30, "u": 100}
        details = Palfundament_kontroll(px)
        self.assertTrue({"A_str", "A_str_h"}.isdisjoint(i["namn"] for i in details["indata"]["items"]))
        dr = {i["namn"]: i["value"] for i in details["delresultat"]["items"]}
        self.assertAlmostEqual(dr["A_2"], 270 * (135 + 50 * math.sqrt(3)))
        self.assertEqual(dr["A_h"], 75000)
        self.assertNotIn("sigma_hor", dr)
        self.assertNotIn("A_str", dr)
        self.assertNotIn("A_{str}", str(details["ekvationer"]))
        self.assertNotIn("A_str_h", resultat())
        with self.assertWarnsRegex(UserWarning, "ignoreras"):
            self.assertEqual(Palfundament_kontroll(dict(px, A_str=90000, A_str_h=60000)), details)

    def test_panel_skisser_och_fallbara_avsnitt(self):
        with tempfile.TemporaryDirectory() as td, contextlib.redirect_stdout(io.StringIO()):
            panel = Panel(Palfundament_kontroll, key="skisser", state_file=pathlib.Path(td) / "fall.json")
            w = panel._field_widgets
            self.assertTrue({"tvardrag", "A_str", "A_str_h"}.isdisjoint(w))
            self.assertTrue({"tvardrag_h", "A_0", "b_eff"}.isdisjoint(w))
            grupper = panel.schema["sections"][0]["sections"]
            self.assertEqual(len(grupper), 5)
            self.assertTrue({"b", "b_tot", "A_s_extra", "sigma_s_lim"}.isdisjoint(w))
            self.assertEqual([k for k, block in panel._block_widgets.items() if block["visa"].value], ["SR"])
            for grupp in grupper:
                self.assertEqual(panel._sections[grupp["title"]].selected_index, 0)
            panel._sections["Material"].selected_index = None
            self.assertEqual(panel._sections["Undre nod och diagonal"].selected_index, 0)
            self.assertEqual(panel._sections["Indata"].selected_index, 0)
            undre, ovre, plan, snitt = [r["widget"] for r in panel._figure_records]
            self.assertIn("ej angiven", undre.value)
            self.assertEqual(ovre.layout.display, "none")
            w["theta"].value = "56,31"
            self.assertIn("56,31°", undre.value)
            w["ovre"].value = True
            w["t"].value = 180
            self.assertNotEqual(ovre.layout.display, "none")
            self.assertIn("180 mm", ovre.value)
            w["typ"].value = "vagg"
            w["b_fund"].value = 1250
            self.assertIn("1250 mm", ovre.value)
            self.assertIn("Vägg", ovre.value)
            w["n"].value = 4
            w["lager"].value = 2
            w["s_v"].value = 30
            self.assertIn("d = 865 mm", snitt.value)
            self.assertIn("400 mm", plan.value)
            self.assertIn("b = 400 mm", snitt.value)
            self.assertEqual(snitt.value.count("<circle "), 8)
            for widget in (undre, ovre, plan, snitt):
                self.assertIsNotNone(ET.fromstring(widget.value).find("{*}svg"))
            w["bredd"].value = "manuell"
            w["b_sprick"].value = 500
            self.assertIn("500 mm", plan.value)
            self.assertIn("b = 500 mm", snitt.value)
            w["theta"].value = "fel"
            self.assertIn('role="status"', undre.value)
            w["theta"].value = "60"
            self.assertIn("60°", undre.value)

    def test_preliminart_avstand_i_samma_lager(self):
        with tempfile.TemporaryDirectory() as td, contextlib.redirect_stdout(io.StringIO()):
            panel = Panel(Palfundament_kontroll, key="avstand", state_file=pathlib.Path(td) / "fall.json")
            w = panel._field_widgets
            hjalp = panel._field_rows["s"].children[-1]
            self.assertTrue(w["s"].continuous_update)
            self.assertEqual(w["d_g"].value, 16)
            for phi, dg, minimum in [(20, 16, 41), (32, 16, 64), (12, 8, 32), (20, 32, 57)]:
                w["phi"].value, w["d_g"].value = phi, dg
                self.assertIn(f"Minst c/c {minimum} mm ({minimum-phi} mm fritt)", hjalp.value)
                for s in (minimum-0.1, minimum, minimum+1):
                    w["s"].value = s
                    self.assertEqual("anp-help-error" in hjalp._dom_classes, s < minimum)
                    self.assertEqual("För tätt" in hjalp.value, s < minimum)
            w["d_g"].value = 0
            self.assertIn("anp-help-error", hjalp._dom_classes)
            panel._apply_values({"s": 40})
            self.assertIn("För tätt", hjalp.value)
            w["d_g"].value = 8
            self.assertNotIn("anp-help-error", hjalp._dom_classes)
            self.assertEqual(resultat(s=40)["d_g"], 16)
            self.assertEqual(resultat(s=40)["w_k"], resultat(s=40, d_g=8)["w_k"])

    def test_avstand_och_tyngdpunkt(self):
        auto = {k: v for k, v in FALL.items() if k not in ("c", "d")}
        for m, sv, d in [(1, -3, 890), (2, 25, 867.5), (3, 25, 845)]:
            details = Palfundament_kontroll(dict(auto, lager=m, s_v=sv))
            dr = {p["namn"]: p["value"] for p in details["delresultat"]["items"]}
            self.assertEqual((dr["d"], dr["z"]), (d, d-75))
            self.assertEqual("a_v" in dr, m > 1)
            self.assertEqual("status_av" in dr, m > 1)
            self.assertEqual(dr["a_min"], 21)
            self.assertEqual(dr["a_h"], 80)
            if m > 1:
                self.assertEqual(dr["a_v"], sv)
        with self.assertRaisesRegex(ValueError, "ryms inte"):
            Palfundament_kontroll(dict(auto, h=165, lager=2, s_v=25))
        with self.assertRaises(ValueError):
            Palfundament_kontroll(dict(auto, lager=2, s_v=-1))

    def test_lageravstand_i_panel(self):
        with tempfile.TemporaryDirectory() as td, contextlib.redirect_stdout(io.StringIO()):
            panel = Panel(Palfundament_kontroll, key="lager", state_file=pathlib.Path(td) / "fall.json")
            panel._apply_values(dict(FALL, lager=2, theta="60", theta_min="60"))
            w = panel._field_widgets
            self.assertTrue(w["c"].disabled and w["d"].disabled)
            self.assertEqual((w["c"].value, w["d"].value), (100, 867.5))
            for phi, dg, a in [(20, 16, 21), (25, 16, 25), (16, 8, 20)]:
                w["phi"].value, w["d_g"].value = phi, dg
                self.assertIn(f"Minst {a} mm fritt (c/c {phi+a} mm)", panel._field_rows["s_v"].children[-1].value)
                for gap in (a-1, a, a+1):
                    w["s"].value, w["s_v"].value = phi+gap, gap
                    dr = {p["namn"]: p["value"] for p in panel.calculate()["delresultat"]["items"]}
                    self.assertEqual(dr["a_min"], a)
                    for key, status in (("s", "status_ah"), ("s_v", "status_av")):
                        self.assertEqual(dr[status], "Uppfyller" if gap >= a else "Uppfyller inte")
                        self.assertEqual("anp-help-error" in panel._field_rows[key].children[-1]._dom_classes, gap < a)
                    self.assertEqual(dr["d"], 900-phi-gap/2)
            w["lager"].value = 1
            w["h"].value = 900
            self.assertEqual(w["d"].value, 792)
            self.assertNotIn("s_v", [p["namn"] for p in panel.calculate()["indata"]["items"]])

    def test_panel_och_sparat_fall(self):
        def rensa():
            Panel._LAST_VALUES.clear()
            Panel._LAST_BY_FUNCTION.clear()
        rensa()
        self.addCleanup(rensa)
        with tempfile.TemporaryDirectory() as td, contextlib.redirect_stdout(io.StringIO()):
            fil = pathlib.Path(td) / "fall.json"
            panel = Panel(Palfundament_kontroll, state_file=fil)
            w = panel._field_widgets
            self.assertEqual(w["theta"].value, "")
            self.assertEqual(w["theta_min"].value, "")
            self.assertIsNone(panel._sections["Beräkningsinställningar"].selected_index)
            self.assertEqual(panel._sections["Indata"].selected_index, 0)
            auto = {k: v for k, v in {**FALL, **OVRE}.items() if k not in ("c", "d")}
            for k, v in auto.items():
                w[k].value = "56,31" if k.startswith("theta") else v
            panel._sections["Övre nod"].selected_index = None
            self.assertEqual(panel.calculate(), Palfundament_kontroll(auto))
            tidigare = Palfundament_kontroll(dict(auto, d=890, c=100))
            self.assertEqual(Palfundament_kontroll(panel.to_px()[:-1]), tidigare)
            px = panel.schema["px"][:-2]
            gammal = panel.to_px()[:-2]  # Utan d_g och s_v.
            self.assertEqual(Palfundament_kontroll(gammal), tidigare)
            px[11:17] = ["b_eff", "C_h", "A_0", "N_Ed", "tvardrag_h"]
            gammal[11:17] = [500, 800, 250000, 2400, "utan"]
            with self.assertWarnsRegex(UserWarning, "ignoreras"):
                self.assertEqual(Palfundament_kontroll(gammal), tidigare)
            gammal.insert(9, "med")
            px.insert(9, "tvardrag")
            with self.assertWarnsRegex(UserWarning, "tvardrag"):
                self.assertEqual(Palfundament_kontroll(gammal), tidigare)
            gammal[px.index("gamma_c"):px.index("gamma_c")] = [800, 0, 200]
            gammal.insert(px.index("h"), 800)
            with self.assertWarnsRegex(UserWarning, "ignoreras"):
                self.assertEqual(Palfundament_kontroll(gammal), tidigare)
            gammal.insert(10, 90000)
            gammal.insert(18, 60000)
            with self.assertWarnsRegex(UserWarning, "ignoreras"):
                self.assertEqual(Palfundament_kontroll(gammal), tidigare)
            self.assertIsInstance(panel.cb, CalcBlock)
            for render in (panel.cb.MB, panel.cb.ID, panel.cb.DR, panel.cb.EKV, panel.cb.SR):
                render()
            self.assertIn(r"A_s=n\cdot m\cdot A_\phi", panel.cb.latex_ekv)
            self.assertIn("n&middot; m&middot;", panel.cb.html_ekv)
            self.assertIn("Sprickbredd SLS", panel.cb.latex_sr)
            self.assertIn(r"\sigma_{Ed,2}", panel.cb.latex_sr)
            self.assertNotIn(r"\sigma_{Ed,diag}", panel.cb.latex_sr)
            self.assertNotIn("Diagonal i fält", panel.cb.html_sr)
            self.assertIn(r"\textbf{Uppfyller inte}", panel.cb.latex_sr)
            self.assertIn(r"w_k = ", panel.cb.latex_sr)
            self.assertIn(r"\eta =", panel.cb.latex_sr)
            self.assertIn("<table", panel.cb.html_sr)
            w["bredd"].value = "manuell"
            w["b_sprick"].value = 750
            w["ovre"].value = False
            w["nodtyp"].value = "CCC"
            expected = panel.calculate()
            panel._save_last_values()
            rensa()
            restored = Panel(Palfundament_kontroll, state_file=fil)
            self.assertEqual(restored.calculate(), expected)
            self.assertEqual(restored._field_widgets["theta_min"].value, "56,31")
            self.assertNotIn("theta_min", [i["namn"] for i in expected["indata"]["items"]])
