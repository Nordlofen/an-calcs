"""Kontrollfall för tvåpålsprojektering och notebookens projektformat."""
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT.parent / "an-print" / "src")]

from an_calcs.betong.palfundament.projektering import projektera_tvapal
from an_calcs.notebook import Palfundament


class TestProjektering(unittest.TestCase):
    def test_symmetri_och_krafter(self):
        # 500 mm horisontell projektion, z = 500 mm ger 45 grader.
        model = projektera_tvapal(dict(cc=1200, b_x=400, alpha_target=45, steg=0,
                                      R_Ed=800, R_SLS=450))["modell"]
        self.assertAlmostEqual(model["h"], 685)
        self.assertEqual(model["nodes"]["N1"], [-100, 0, 0])
        self.assertEqual(model["nodes"]["N2"], [100, 0, 0])
        for member, factor in zip(model["members"], (-math.sqrt(2), -math.sqrt(2), -1, 1)):
            self.assertAlmostEqual(member["uls"], 800*factor)
            self.assertAlmostEqual(member["sls"], 450*factor)
        self.assertEqual(model["check"]["N_Ed"], 1600)
        self.assertAlmostEqual(model["check"]["T_SLS"], 450)

    def test_vagg_och_lager(self):
        details = projektera_tvapal(dict(typ="vagg", b_x=300, b_y=None, lager=2, s_v=25))
        model = details["modell"]
        self.assertEqual(model["nodes"]["N1"][0], -75)
        self.assertEqual(model["by"], model["width"])
        self.assertEqual(model["bottom"], 132.5)
        dr = {p["namn"]: p["value"] for p in details["delresultat"]["items"]}
        self.assertEqual(dr["z"], model["z"])
        self.assertEqual(dr["A_0"], 300*model["width"])

    def test_avrundning_och_felslagning(self):
        a = projektera_tvapal({})["modell"]
        b = projektera_tvapal(dict(delta=100))["modell"]
        self.assertEqual(a["h"], 1200)
        self.assertEqual(a["h"], b["h"])
        self.assertEqual(b["nodes"]["N4"][0], 850)
        self.assertGreater(a["angle"], 58)
        self.assertLess(b["angle"], 58)
        self.assertAlmostEqual(b["check"]["T_Ed"], 900*725/1015)
        self.assertEqual(b["check"]["theta_min"], b["angle"])

    def test_ogiltiga(self):
        for px in [dict(alpha_target=90), dict(cc=300), dict(s=110), dict(delta=250),
                   dict(b_y=1000), dict(n=2.1), dict(R_Ed=-5), dict(R_SLS=math.nan),
                   dict(antal=4), dict(steg=-1), dict(lager=0)]:
            with self.subTest(px=px), self.assertRaises(ValueError):
                projektera_tvapal(px)

    def test_widget(self):
        with tempfile.TemporaryDirectory() as td:
            f = Palfundament(titel="PF </script>", cc=1300)
            self.addCleanup(f.close)
            f.uppdatera(alpha_target=95)
            self.assertIsNone(f.details)
            with self.assertRaises(ValueError):
                f.exportera_html(Path(td)/"test.html")
            f.uppdatera(alpha_target=60, lager=2, R_SLS=0)
            self.assertEqual(f.result["check"]["T_SLS"], 0)
            path = Path(td)/"pf.json"
            f.spara(path)
            g = Palfundament.oppna(path)
            self.addCleanup(g.close)
            self.assertEqual(g.details, f.details)
            self.assertEqual(g.titel, f.titel)
            json.dumps(g.details, allow_nan=False)
            g.exportera_html(path.with_suffix(".html"))
            html = path.with_suffix(".html").read_text()
            self.assertIn("mount(document.querySelector", html)
            self.assertNotIn("PF </script>", html)

    def test_panel(self):
        f = Palfundament(typ="vagg", b_x=300, lager=2, delta=80)
        self.addCleanup(f.close)
        panel = f.panel("P2")
        self.addCleanup(panel.widget.close)
        self.assertEqual(panel.calculate()["slutresultat"], f.details["slutresultat"])
