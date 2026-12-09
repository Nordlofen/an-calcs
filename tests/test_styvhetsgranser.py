import importlib.util
import json
import math
from pathlib import Path
import tempfile
import unittest

from an_calcs.geo import styvhetsgranser


HUS34 = ["Hus34", "PS", 0.8, 3.0, True, None, None, None,
         "homogen", 1.2, 1.2, 45, 1.3, None, None, None, 0.1]


def _berakna(form=None, **indata):
    namn = styvhetsgranser.panel_schema["px"][:-2]
    varden = dict(zip(namn, HUS34)) | indata
    px = [varden[nyckel] for nyckel in namn]
    if form is not None:
        px.append(form)
    return styvhetsgranser(px)


def _poster(details, sektion="slutresultat"):
    return {post["namn"]: post for post in details[sektion]["items"]}


class TestStyvhetsgranser(unittest.TestCase):
    def test_kvadratisk_pelarsula_i_hus34(self):
        resultat = _poster(styvhetsgranser(HUS34))
        self.assertEqual(list(resultat), ["K_min", "K_max"])
        self.assertAlmostEqual(resultat["K_min"]["value"], 46247.2492634681)
        self.assertAlmostEqual(resultat["K_max"]["value"], 363536.379253059)
        self.assertEqual({post["unit"] for post in resultat.values()}, {"kN/m"})

    def test_vs_med_varierande_jordmaktighet(self):
        details = _berakna(typ="VS", bx_min=2, bx_max=3, kvadratisk=None,
                           h_min=0.2, h_max=0.5, Ek=15, gamma_m=1.5, t_skikt=0.5)
        resultat = _poster(details)
        self.assertAlmostEqual(resultat["K_min"]["value"], 10_000 * (2 + 0.5 / 2) / 0.5)
        self.assertAlmostEqual(resultat["K_max"]["value"], 10_000 * (3 + 0.2 / 2) / 0.2)
        self.assertEqual({post["unit"] for post in resultat.values()}, {"kN/m/m"})
        styrande = _poster(details, "delresultat")
        self.assertEqual(styrande["h_vid_K_min"]["value"], 0.5)
        self.assertEqual(styrande["h_vid_K_max"]["value"], 0.2)

    def test_hissgropsplatta_med_tva_lager_och_stodlinjer(self):
        resultat = _poster(_berakna(typ="H-GR", bx_min=2, bx_max=3, kvadratisk=False,
                                    by_min=4, by_max=6, L_stod=18, jordprofil="lager", h_min=None, h_max=None,
                                    Ek=None, gamma_m=None, dz_lista=[0.5, 0.5], Ek_lista=[10, 30],
                                    gamma_m_lista=[1, 1.5], t_skikt=0.5))
        for suffix, bx, by in [("min", 2, 4), ("max", 3, 6)]:
            C = 0.5 / (10_000 * (bx + 0.25) * (by + 0.25)) + 0.5 / (20_000 * (bx + 0.75) * (by + 0.75))
            self.assertAlmostEqual(resultat[f"K_{suffix}"]["value"], 1 / C)
            self.assertAlmostEqual(resultat[f"K_linje_{suffix}"]["value"], 1 / (C * 18))
            self.assertEqual(resultat[f"K_linje_{suffix}"]["unit"], "kN/m/m")

    def test_ytstyvhetens_granser_styrs_av_omvanda_grundmatt(self):
        indata = dict(bx_min=1, bx_max=2, kvadratisk=False, by_min=3, by_max=4,
                      h_min=0.5, h_max=1, Ek=10, gamma_m=1, t_skikt=1)
        for typ in ("PS", "VS", "H-GR"):
            with self.subTest(typ=typ):
                resultat = _poster(_berakna(typ=typ, form="yta", **indata))
                k_min = 10_000 * (2 + 0.5) / 2 / 1
                k_max = 10_000 * (1 + 0.25) / 1 / 0.5
                if typ != "VS":
                    k_min *= (4 + 0.5) / 4
                    k_max *= (3 + 0.25) / 3
                self.assertEqual(list(resultat), ["k_min", "k_max"])
                self.assertAlmostEqual(resultat["k_min"]["value"], k_min)
                self.assertAlmostEqual(resultat["k_max"]["value"], k_max)
                self.assertEqual({post["unit"] for post in resultat.values()}, {"kN/m^2/m"})

    def test_hissgrop_kan_visa_endast_punktstyvhet_eller_linjestyvhet(self):
        punkt = _poster(_berakna(typ="H-GR", form="punkt"))
        linje = _poster(_berakna(typ="H-GR", form="linje", L_stod=18))
        bada = _poster(_berakna(typ="H-GR", form="punkt_linje", L_stod=18))
        self.assertEqual(punkt, _poster(styvhetsgranser(HUS34)))
        self.assertEqual(bada, punkt | linje)
        for suffix in ("min", "max"):
            self.assertAlmostEqual(linje[f"K_linje_{suffix}"]["value"], punkt[f"K_{suffix}"]["value"] / 18)

    def test_fast_geometri_och_profil_ger_lika_granser(self):
        resultat = _poster(_berakna(bx_min=0.8, bx_max=0.8))
        self.assertEqual(resultat["K_min"]["value"], resultat["K_max"]["value"])

    def test_grova_ps_skikt_kan_ge_granser_mellan_djupandpunkterna(self):
        details = _berakna(bx_min=1, bx_max=1, h_min=1.5, h_max=5.5, t_skikt=5, Ek=10, gamma_m=1)
        resultat = _poster(details)
        styrande = _poster(details, "delresultat")
        self.assertEqual(styrande["h_vid_K_min"]["value"], 2)
        self.assertEqual(styrande["h_vid_K_max"]["value"], 5)
        self.assertAlmostEqual(resultat["K_min"]["value"], 20_000)
        self.assertAlmostEqual(resultat["K_max"]["value"], 24_500)

    def test_ogiltiga_aktiva_indata(self):
        for indata, fel in [
            ({"bx_min": 4}, "Grundbredd min"),
            ({"kvadratisk": False, "by_min": 3, "by_max": 2}, "Grundlängd min"),
            ({"h_min": 3}, "Jordmäktighet min"),
            ({"Ek": math.nan}, "E-modul"),
            ({"form": "linje"}, "redovisningsform för PS"),
            ({"typ": "VS", "form": "punkt"}, "redovisningsform för VS"),
            ({"typ": "H-GR", "L_stod": 0}, "Stödlinjernas sammanlagda längd"),
            ({"jordprofil": "lager", "dz_lista": []}, "minst ett jordlager"),
            ({"jordprofil": "lager", "dz_lista": [0.5, 0.5], "Ek_lista": [10], "gamma_m_lista": [1]}, "samma längd"),
            ({"t_skikt": 1e-10}, "200 000 beräkningsskikt"),
        ]:
            with self.subTest(indata=indata), self.assertRaisesRegex(ValueError, fel):
                _berakna(**indata)


@unittest.skipUnless(importlib.util.find_spec("an_print") and importlib.util.find_spec("ipywidgets"),
                     "an-print och ipywidgets behövs för paneltestet")
class TestStyvhetsgranserPanel(unittest.TestCase):
    def test_panelens_berakningsknapp_och_redovisning(self):
        from IPython.utils.capture import capture_output
        from an_print import Panel

        with tempfile.TemporaryDirectory() as tmp:
            panel = Panel(styvhetsgranser, key="Hus34", state_file=Path(tmp) / "panel.json")
            self.assertEqual(panel._sections["Indata"].selected_index, 0)
            self.assertIsNone(panel._sections["Beräkningsinställningar"].selected_index)
            self.assertEqual([namn for namn, block in panel._block_widgets.items() if block["visa"].value], ["SR"])
            with capture_output():
                panel._on_calculate_clicked(None)
            self.assertIn("Undre gräns för punktstyvhet", panel.cb.html_sr)
            self.assertIn("46247", panel.cb.html_sr)
            self.assertIn("363536", panel.cb.html_sr)
            for block in ("MB", "ID", "DR", "EKV", "SR"):
                getattr(panel.cb, block)(visa=False)
                self.assertTrue(getattr(panel.cb, "latex_" + block.lower()))

    def test_sparat_fall_aterstaller_jordprofil_stodtyp_och_redovisning(self):
        from an_print import Panel

        with tempfile.TemporaryDirectory() as tmp:
            fil = Path(tmp) / "panel.json"
            panel = Panel(styvhetsgranser, key="Hissgrop", state_file=fil)
            falt = panel._field_widgets
            falt["typ"].value = "H-GR"
            falt["form_h_gr"].value = "linje"
            falt["L_stod"].value = 18
            falt["kvadratisk"].value = False
            falt["by_min"].value = 3.2
            falt["by_max"].value = 4
            falt["h_min"].value = 0.8
            falt["jordprofil"].value = "lager"
            panel._table_widgets["jordlager"].set_rows([{"dz": 0.4, "Ek": 20, "gamma_m": 1.5}])
            panel._block_widgets["DR"]["visa"].value = True
            px = panel.to_px()
            panel._save_last_values()
            Panel._LAST_VALUES.clear()
            Panel._LAST_BY_FUNCTION.clear()

            aterlast = Panel(styvhetsgranser, key="Hissgrop", state_file=fil)
            falt = aterlast._field_widgets
            self.assertEqual(aterlast.to_px(), px)
            self.assertTrue(aterlast._block_widgets["DR"]["visa"].value)
            self.assertEqual(list(_poster(styvhetsgranser(aterlast.to_px()))), ["K_linje_min", "K_linje_max"])
            falt["typ"].value = "VS"
            falt["jordprofil"].value = "homogen"
            self.assertEqual(falt["h_min"].value, 0.8)
            self.assertEqual(_poster(styvhetsgranser(aterlast.to_px()))["K_min"]["unit"], "kN/m/m")
            falt["typ"].value = "H-GR"
            falt["jordprofil"].value = "lager"
            self.assertEqual(aterlast.to_px(), px)

    def test_redovisningsval_foljer_stodtyp_och_aldre_fall_far_tidigare_form(self):
        from an_print import Panel

        with tempfile.TemporaryDirectory() as tmp:
            fil = Path(tmp) / "panel.json"
            fall = f"{styvhetsgranser.__module__}.{styvhetsgranser.__name__}:Gammalt"
            fil.write_text(json.dumps({fall: {"typ": "H-GR", "L_stod": 18}}))
            panel = Panel(styvhetsgranser, key="Gammalt", state_file=fil)
            falt = panel._field_widgets
            self.assertEqual(falt["typ"].value, "H-GR")
            self.assertEqual(falt["form_h_gr"].value, "punkt_linje")
            self.assertEqual([v for _, v in falt["form_h_gr"].options], ["punkt_linje", "punkt", "linje", "yta"])
            nycklar = {field["name"]: field for field in panel.schema["fields"]}
            self.assertFalse(panel._field_is_visible(nycklar["form"]))
            self.assertTrue(panel._field_is_visible(nycklar["L_stod"]))
            falt["form_h_gr"].value = "yta"
            self.assertFalse(panel._field_is_visible(nycklar["L_stod"]))
            falt["typ"].value = "PS"
            self.assertTrue(panel._field_is_visible(nycklar["form"]))
            self.assertFalse(panel._field_is_visible(nycklar["form_h_gr"]))
            self.assertEqual([v for _, v in falt["form"].options], ["punkt", "yta"])
            falt["form"].value = "yta"
            falt["typ"].value = "VS"
            self.assertEqual([v for _, v in falt["form"].options], ["linje", "yta"])
            self.assertEqual(falt["form"].value, "yta")
            self.assertEqual(list(_poster(styvhetsgranser(panel.to_px()))), ["k_min", "k_max"])
