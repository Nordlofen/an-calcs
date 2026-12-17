"""Kontrollfall för tvåpålsprojektering och notebookens projektformat."""
import importlib.util
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT.parent / "an-print" / "src")]

from an_calcs.betong.palfundament.projektering import foresla_antal, projektera_fyrapal, projektera_tvapal
from an_calcs.notebook import Palfundament


class TestProjektering(unittest.TestCase):
    def test_faltpale_natens_utbredning(self):
        f = Palfundament(n_p=1, L=1000, B=800)
        self.addCleanup(f.close)
        for choice, axes in (("x", "x"), ("y", "y"), ("ja", "xy")):
            f.uppdatera(extra_ok=choice)
            mesh = f.result["mesh"]
            base = {g["axis"]: g for g in mesh if not g["extra"]}
            extra = [g for g in mesh if g["extra"]]
            self.assertEqual([g["axis"] for g in extra], list(axes))
            for g in extra:
                ref = base[g["axis"]]
                self.assertEqual((g["end"], g["n"]), (ref["end"], ref["n"]))
                self.assertLess(g["y"], ref["y"])
        f.uppdatera(s_extra=150, phi_extra=12)
        for g in f.result["mesh"][2:]:
            span = 2*base["y" if g["axis"] == "x" else "x"]["end"]
            self.assertEqual(g["end"], base[g["axis"]]["end"])
            self.assertEqual(g["n"], (span-12)//150+1)

    def test_faltpale_ritning(self):
        f = Palfundament(n_p=1, paltyp="stal", profil="RR170", sammanhallning="nej")
        self.addCleanup(f.close)
        m = f.result
        self.assertTrue(m["field"])
        self.assertFalse({"checks", "members", "loads", "numbers", "nodes"} & m.keys())
        self.assertEqual((m["length"], m["width"], m["h"]), (800, 800, 570))
        self.assertEqual(m["spacing"]["dimension"], 168.3)
        self.assertEqual([len(g["offsets"]) for g in m["cages"]], [4, 4])
        f.uppdatera(n_k_x=4, n_k_y=5, extra_ok="x", s_k=50)
        self.assertEqual([(g["axis"], len(g["offsets"]), g["spacing"], g["y"]) for g in f.result["cages"]],
                         [("x", 4, 212, 106), ("y", 5, 159, 118)])
        self.assertEqual([g["axis"] for g in f.result["mesh"] if g["extra"]], ["x"])
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"FP.json"
            f.spara(path)
            saved = Palfundament.oppna(path)
            self.addCleanup(saved.close)
            self.assertEqual(saved.result, f.result)
        f.uppdatera(n_k_y=None, L=1000, s_k=250)
        self.assertEqual([len(g["offsets"]) for g in f.result["cages"]], [4, 5])
        f.uppdatera(korg="nej", sammanhallning="ja", n_k=2, paltyp="betong")
        self.assertEqual(f.result["cages"], [])
        self.assertEqual(f.result["cage"]["levels"], [190, 380])
        with self.assertRaisesRegex(ValueError, "ingen nodkontroll"):
            f.panel()
        with self.assertRaisesRegex(ValueError, "ingen dimensionering"):
            foresla_antal(f.inputs)
        with self.assertRaisesRegex(ValueError, "projekteringsunderlag"):
            f._pdf("berakning")
        f.uppdatera(korg="ja", n_k_x=1)
        self.assertIn("Antal byglar X", f.result["error"])
        f.uppdatera(n_k_x=4, t_bot=500)
        self.assertIn("plattjocklek", f.result["error"])

    def test_sprickvidd_aldre_projekt_och_manuella_bredder(self):
        for n in (2, 4):
            for typ in ("pelare", "vagg"):
                with self.subTest(n=n, typ=typ), tempfile.TemporaryDirectory() as td:
                    old = dict(format="palfundament-1", titel="PF", inputs=dict(
                        n_p=n, typ=typ, cc=1500, korg="ja", delta=40, w_max=0.25))
                    f = Palfundament()
                    self.addCleanup(f.close)
                    f._project_action("import_json", {"document": old})
                    spatial = n == 4 and typ == "pelare"
                    original = f.result
                    bands = original.get("bands") or {"x": original["numbers"]}
                    expected = [0.27937464275744717, 0.27983353711883846] if spatial else [0.23438036331173748]
                    self.assertEqual(len(bands), len(expected))
                    for b, wk in zip(bands.values(), expected):
                        self.assertAlmostEqual(b["w_k"], wk)
                    self.assertEqual(f.inputs["w_max"], .25)
                    f.uppdatera(b_sprick_x=750, b_sprick_y=775, varaktighet="kort",
                                vidhaftning="slat", sprickregel="EC2", w_max=1)
                    self.assertEqual(f.result["members"], original["members"])
                    for axis, b in (f.result.get("bands") or {"x": f.result["numbers"]}).items():
                        self.assertEqual(b["b_verksam"], 750 if axis == "x" else 775)
                        self.assertEqual((b["k_t"], b["k_1"], b["k_3"]), (.6, 1.6, 3.4))
                        self.assertAlmostEqual(b["A_c_eff"], b["b_verksam"]*b["h_c_eff"])
                    path = Path(td)/"test.json"
                    f.spara(path)
                    g = Palfundament.oppna(path)
                    self.addCleanup(g.close)
                    self.assertEqual(g.inputs, f.inputs)
                    self.assertEqual(g.result, f.result)
                    proposal = foresla_antal(g.inputs)
                    cases = proposal.get("bands") or {"x": proposal}
                    g.uppdatera(n=cases["x"]["n"])
                    for axis, trial in cases.items():
                        b = g.result["bands"][axis] if n == 4 else g.result["numbers"]
                        self.assertAlmostEqual(b["w_k"], trial["wk"])

    def test_sprickvidd_granser(self):
        for fn in (projektera_tvapal, projektera_fyrapal):
            with self.assertRaisesRegex(ValueError, "Snittbredd X"):
                fn(dict(b_sprick_x=801))
        with self.assertRaisesRegex(ValueError, "Snittbredd Y"):
            projektera_fyrapal(dict(cc=650, b_sprick_y=651))
        self.assertIn("stånggruppen", projektera_fyrapal(dict(b_sprick_x=719))["modell"]["bands"]["x"]["error"])
        self.assertEqual(projektera_fyrapal(dict(typ="vagg", b_sprick_y=900))["modell"]["bands"]["x"]["strip"], 800)

    def test_individuella_lagen(self):
        for n in (2, 4):
            for typ in ("pelare", "vagg"):
                with self.subTest(n=n, typ=typ):
                    f = Palfundament(n_p=n, typ=typ, tolerans=50)
                    self.addCleanup(f.close)
                    original = f.result
                    f.uppdatera(felslagning="individuell", dx_1=-40, dy_1=30, dx_2=90)
                    m = f.result
                    self.assertEqual(m["h"], original["h"])
                    for i in range(1, n+1):
                        self.assertEqual(m["nodes"][f"N{i}"], original["nodes"][f"N{i}"])
                        dx, dy = [(-40, 30), (90, 0), (0, 0), (0, 0)][i-1]
                        x, y = m["nominal"][i-1]
                        self.assertEqual(m["nodes"][f"N{n+i}"][:2], [x+dx, y+dy])
                    self.assertFalse(m["offsets"][0]["outside"])
                    self.assertTrue(m["offsets"][1]["outside"])
                    self.assertAlmostEqual(m["angle"], min(p["alpha"] for p in m["angles"]))
                    self.assertAlmostEqual(m["angle_max"], max(p["alpha"] for p in m["angles"]))
                    self.assertEqual(bool(m.get("transverse")), n == 2 or typ == "vagg")
                    for case, load in m["loads"].items():
                        self.assertGreater(load["residual"], 0)
                        for i, member in enumerate(m["members"][:n]):
                            self.assertAlmostEqual(-member[case]*m["z"]/member["length"], load["piles"][i])
                    f.uppdatera(felslagning="ingen", delta=60)
                    self.assertEqual(f.result["nodes"], original["nodes"])

    def test_sned_nodjamvikt(self):
        m = projektera_fyrapal(dict(felslagning="individuell", dx_1=50, dy_2=-65,
                                    dx_3=95, dy_4=75, lika_laster="nej", R_Ed_4=910))["modell"]
        self.assertEqual(m["area_model"], "rektangel")
        self.assertEqual(m["loads"]["uls"]["diagonal"],
                         max(range(4), key=lambda i: m["projections"][i]["areas"]["rektangel"]["eta"]))
        for case, load in m["loads"].items():
            for i, r in enumerate(load["piles"]):
                node = f"N{i+5}"
                balance = [0, 0, r]
                for member in m["members"]:
                    ends = (member["start"], member["end"])
                    if node not in ends:
                        continue
                    other = ends[1-ends.index(node)]
                    force = member.get(case+"_ends", {}).get(node, member[case])
                    for j in range(3):
                        balance[j] += force*(m["nodes"][other][j]-m["nodes"][node][j])/member["length"]
                self.assertLess(math.hypot(*balance), 1e-7)
            for axis, ids in (("x", (4, 6)), ("y", (5, 7))):
                self.assertEqual(m["members"][load[axis]][case],
                                 max(m["members"][i][case] for i in ids))

    def test_felslagning_projekt_och_granser(self):
        f = Palfundament(n_p=4, typ="vagg", felslagning="individuell", dx_4=-120, tolerans=100)
        self.addCleanup(f.close)
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"test.json"
            f.spara(path)
            g = Palfundament.oppna(path)
            self.addCleanup(g.close)
            self.assertEqual(g.result["offsets"], f.result["offsets"])
            self.assertEqual(g.result["nodes"]["N8"][:2], [-870, 750])
            self.assertEqual(g.result["loads"]["uls"]["diagonal"], 3)
        for dx in (-250, float("nan"), 700):
            with self.assertRaises(ValueError):
                projektera_tvapal(dict(felslagning="individuell", dx_1=dx))
        with self.assertRaisesRegex(ValueError, "Tvärkraft"):
            foresla_antal(dict(felslagning="individuell", dy_1=25))

    def test_lokala_lastfall(self):
        for n in (2, 4):
            for typ in ("pelare", "vagg"):
                with self.subTest(n=n, typ=typ):
                    # rx = 500 mm, ry = 400 mm för rumsligt fackverk.
                    f = Palfundament(n_p=n, typ=typ, cc=1200, b_x=400, b_y=800, h=1000,
                                    lika_laster="nej", R_Ed_1=750, R_Ed_2=1100, R_Ed_3=960,
                                    R_Ed_4=1500, R_SLS_1=790, R_SLS_2=450, R_SLS_3=620, R_SLS_4=500)
                    self.addCleanup(f.close)
                    m = f.result
                    uls, sls = m["loads"]["uls"], m["loads"]["sls"]
                    self.assertEqual((uls["governing"], sls["governing"]), (n, 1))
                    self.assertEqual(m["check"]["N_Ed"], sum(uls["piles"]))
                    self.assertGreater(uls["residual"], 0)
                    self.assertAlmostEqual(uls["relative"], uls["residual"]/math.hypot(*uls["piles"]))
                    self.assertEqual(uls["rank"], 9 if n == 2 else 18 if typ == "vagg" else 20)
                    ry = 400 if n == 4 and typ == "pelare" else 0
                    z = m["z"]
                    for case, load in m["loads"].items():
                        for i, r in enumerate(load["piles"]):
                            self.assertAlmostEqual(m["members"][i][case], -r*math.hypot(z, 500, ry)/z)
                        for bar in m["members"]:
                            if case+"_ends" not in bar:
                                continue
                            a, b = bar["start"], bar["end"]
                            run = 500 if m["nodes"][a][1] == m["nodes"][b][1] else ry
                            for node in (a, b):
                                expected = load["piles"][int(node[1])-n-1]*run/z
                                self.assertAlmostEqual(bar[case+"_ends"][node], expected)
                            self.assertAlmostEqual(bar[case], max(bar[case+"_ends"].values()))
                    self.assertAlmostEqual(m["check"]["C_Ed"], -m["members"][n-1]["uls"])
                    for axis, run in (("x", 500), ("y", ry)):
                        if not run:
                            continue
                        q = m["bands"][axis] if n == 4 else m["numbers"]
                        self.assertAlmostEqual(q["A_s_req"], 1000*max(uls["piles"])*run/z/(500/1.15))
                        self.assertAlmostEqual(q["sigma_s"], 1000*790*run/z/q["A_s"])
                    f.uppdatera(N_Ed=1250, N_SLS=880)
                    self.assertEqual(f.result["members"], m["members"])
                    self.assertEqual(f.result["loads"]["uls"]["residual"], uls["residual"])
                    self.assertNotIn("N_SLS", f.inputs)
                    self.assertNotIn("difference", sls)
                    self.assertNotIn("total", sls)
                    self.assertEqual(f.result["loads"]["sls"], sls)
                    self.assertEqual(f.result["loads"]["uls"]["difference"], sum(uls["piles"])-1250)
                    self.assertAlmostEqual(f.result["numbers"]["sigma_0"],
                                           m["numbers"]["sigma_0"]*1250/sum(uls["piles"]))

    def test_separat_montage(self):
        for fn in (projektera_tvapal, projektera_fyrapal):
            for typ in ("pelare", "vagg"):
                base = dict(typ=typ, h=1100, korg="nej", sammanhallning="nej")
                bare = fn(base)["modell"]
                horizontal = fn(dict(base, sammanhallning="ja", phi_h=16, n_k=2))["modell"]
                vertical = fn(dict(base, korg="ja", phi_k=10))["modell"]
                self.assertIsNone(bare["cage"])
                self.assertEqual(horizontal["cage"]["offsets"], [])
                self.assertEqual(len(horizontal["cage"]["levels"]), 2)
                self.assertEqual(horizontal["members"], bare["members"])
                self.assertEqual(vertical["cage"]["levels"], [])
                self.assertAlmostEqual(vertical["d"], bare["d"]-10)

    def test_aldre_projekt_med_overbyggnadslast_sls(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"aldre.json"
            for n in (2, 4):
                for typ in ("pelare", "vagg"):
                    with self.subTest(n=n, typ=typ):
                        f = Palfundament(n_p=n, typ=typ, lika_laster="nej", N_Ed=1500,
                                         R_SLS_1=710, R_SLS_2=520, projektuppgifter={"projekt": "Hus A"})
                        self.addCleanup(f.close)
                        old = f._document()
                        old["inputs"] = dict(f.inputs, N_SLS=880 if n == 4 else None)
                        path.write_text(json.dumps(old), encoding="utf-8")
                        g = Palfundament.oppna(path)
                        self.addCleanup(g.close)
                        self.assertEqual(g.inputs, f.inputs)
                        self.assertEqual(g.result["members"], f.result["members"])
                        self.assertNotIn("N_SLS", g._html())
                        g.uppdatera(R_SLS_1=720)
                        g.spara(path)
                        saved = json.loads(path.read_text(encoding="utf-8"))
                        self.assertEqual(saved, dict(f._document(), inputs=dict(f.inputs, R_SLS_1=720)))

    def test_individuella_laster_projekt(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"laster.json"
            f = Palfundament(n_p=4, typ="vagg", lika_laster="nej", R_Ed_3=1200, N_Ed=3200,
                             korg="nej", sammanhallning="ja", phi_h=10)
            self.addCleanup(f.close)
            f.spara(path)
            g = Palfundament.oppna(path)
            self.addCleanup(g.close)
            self.assertEqual(f.result, g.result)
            self.assertEqual(g.result["loads"]["uls"]["governing"], 3)
            g.uppdatera(n_p=2, R_Ed_3=-10, R_SLS_1=0, R_SLS_2=0)
            self.assertIsNone(g.result["loads"]["sls"]["relative"])
            self.assertEqual(g.result["check"]["T_SLS"], 0)
            g.uppdatera(n_p=4)
            self.assertIn("P3", g.result["error"])
            g.uppdatera(lika_laster="ja", N_Ed=None)
            self.assertEqual(g.result["check"]["N_Ed"], 3600)

    def test_korg(self):
        for fn in (projektera_tvapal, projektera_fyrapal):
            for typ in ("pelare", "vagg"):
                with self.subTest(fn=fn, typ=typ):
                    opts = dict(typ=typ, h=1200, n_k=2, s=60, phi=25, underst="y")
                    m = fn(opts)["modell"]
                    old = fn(dict(opts, korg="nej"))["modell"]
                    cage = m["cage"]
                    self.assertEqual(cage["levels"], [400, 800])
                    self.assertEqual(cage["axis"], "x" if "y" in m.get("bands", {}) else "y")
                    self.assertLessEqual(cage["spacing"], 300)
                    self.assertAlmostEqual(sum(cage["offsets"]), 0)
                    self.assertEqual(m["cover"], 100)
                    self.assertEqual(m["d"], old["d"]-12)
                    self.assertAlmostEqual(m["z"], old["z"]-12)
                    self.assertGreater(m["check"]["C_Ed"], old["check"]["C_Ed"])
                    if m.get("four"):
                        for axis, band in m["bands"].items():
                            before = old["bands"][axis]
                            self.assertEqual(band["c"], before["c"]+12)
                            self.assertEqual(band["A_s"], before["A_s"])
                            self.assertNotEqual(band["w_k"], before["w_k"])
                    else:
                        self.assertEqual(m["check"]["c"], 112)
                        self.assertEqual(m["bottom"], 124.5)
                    bare = fn(dict(opts, n_k=0, s_k=200))["modell"]
                    self.assertEqual(bare["cage"]["levels"], [])
                    for key in ("members", "nodes", "check", "bands", "numbers"):
                        self.assertEqual(m.get(key), bare.get(key))
                    auto = dict(opts, h=None, steg=0)
                    self.assertAlmostEqual(fn(auto)["modell"]["h"]-fn(dict(auto, korg="nej"))["modell"]["h"], 12)

    def test_auto_nodhojd(self):
        for n in (2, 4):
            for typ in ("pelare", "vagg"):
                for paltyp in ("stal", "betong"):
                    with self.subTest(n=n, typ=typ, paltyp=paltyp):
                        f = Palfundament(n_p=n, typ=typ, paltyp=paltyp, h=1200)
                        self.addCleanup(f.close)
                        self.assertIsNone(f.inputs["u"])
                        expected = 64 if n == 4 and typ == "pelare" else 44
                        auto = f.result
                        self.assertTrue(auto["auto_u"])
                        self.assertEqual(auto["values"]["u"], expected)
                        self.assertEqual(auto["cover"] + expected/2, auto["bottom"])
                        f.uppdatera(u=expected)
                        self.assertFalse(f.result["auto_u"])
                        self.assertEqual(auto["numbers"], f.result["numbers"])
                        self.assertEqual(auto["nodes"], f.result["nodes"])
                        f.uppdatera(a_p=25, korg="nej")
                        self.assertEqual(f.result["values"]["u"], expected)
                        f.uppdatera(u=None)
                        self.assertEqual(f.result["values"]["u"], expected + 2*(25-12))
        locked = projektera_fyrapal(dict(y_s=150, h_ing=120, u=None))["modell"]
        self.assertEqual(locked["values"]["u"], 60)
        multi = projektera_tvapal(dict(lager=2, s_v=25, u=None))["modell"]
        self.assertEqual(multi["values"]["u"], 89)
        for fn in (projektera_tvapal, projektera_fyrapal):
            with self.assertRaisesRegex(ValueError, "Undre nodhöjd"):
                fn(dict(u=0))

    def test_nodhojd_sparas(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"test.json"
            for u in (None, 73):
                f = Palfundament(n_p=4, u=u)
                self.addCleanup(f.close)
                f.spara(path)
                g = Palfundament.oppna(path)
                self.addCleanup(g.close)
                self.assertEqual(g.inputs["u"], u)
                g.uppdatera(a_p=20)
                self.assertEqual(g.result["values"]["u"], 104 if u is None else u)

    def test_nytt_fundament_i_befintligt_projekt_far_auto(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"projekt.json"
            old = Palfundament("PF01", state_file=path, u=75)
            self.addCleanup(old.close)
            old.spara()
            new = Palfundament("PF02", state_file=path)
            self.addCleanup(new.close)
            self.assertTrue(new.result["auto_u"])
            new._project_action("open_case", dict(state_file=str(path), key="PF01"))
            self.assertFalse(new.result["auto_u"])
            self.assertEqual(new.inputs["u"], 75)

    def test_fritt_over_paltopp(self):
        for fn in (projektera_tvapal, projektera_fyrapal):
            for typ in ("pelare", "vagg"):
                for paltyp in ("stal", "betong"):
                    for korg in ("ja", "nej"):
                        opts = dict(typ=typ, paltyp=paltyp, korg=korg, sammanhallning="ja",
                                    n_k=2, h_ing=100, phi_k=12, phi=20, underst="y")
                        with self.subTest(fn=fn, **opts):
                            base = fn(dict(opts, h=1200))["modell"]
                            m = fn(dict(opts, h=1200, a_p=25))["modell"]
                            c = 137 if korg == "ja" else 125
                            self.assertEqual(m["cover"], 100)
                            self.assertEqual(m["cage"]["levels"], [400, 800])
                            self.assertEqual(m["bottom"], base["bottom"]+25)
                            self.assertEqual(m["d"], base["d"]-25)
                            self.assertEqual(m["z"], base["z"]-25)
                            self.assertGreater(m["check"]["C_Ed"], base["check"]["C_Ed"])
                            if m.get("four"):
                                for axis, band in m["bands"].items():
                                    self.assertEqual(band["c"], c + (0 if axis == m["values"]["underst"] else 20))
                                    self.assertNotEqual(band["w_k"], base["bands"][axis]["w_k"])
                            else:
                                self.assertEqual(m["check"]["c"], c)
                            auto = fn(dict(opts, steg=0))["modell"]
                            raised = fn(dict(opts, steg=0, a_p=25))["modell"]
                            self.assertAlmostEqual(raised["h"], auto["h"]+25)
            with self.assertRaises(ValueError):
                fn(dict(a_p=-1))
            self.assertTrue(fn(dict(a_p=65, u=80, h=1200))["modell"]["node_warning"])
        locked = projektera_fyrapal(dict(y_s=140, h=1200, a_p=25))["modell"]
        self.assertEqual(locked["bottom"], 140)
        self.assertEqual(locked["bands"]["x"]["center"], 147)

    def test_korg_granser(self):
        for px in (dict(phi_k=0), dict(s_k=0), dict(n_k=0.5), dict(n_k=-1), dict(s_k=1)):
            with self.assertRaises(ValueError):
                projektera_tvapal(px)
            self.assertIsNone(projektera_tvapal(dict(px, korg="nej"))["modell"]["cage"])
        m = projektera_fyrapal(dict(y_s=150, phi_k=16, n_k=1, h=1200))["modell"]
        self.assertEqual(m["bottom"], 150)
        self.assertEqual(m["bands"]["x"]["center"], 126)
        self.assertEqual(m["cage"]["levels"], [600])

    def test_fyrapal_jamvikt(self):
        for options in ({}, dict(b_x=300, b_y=850, delta=45, h=950, R_SLS=450),
                        dict(paltyp="stal", profil="RD90", steg=0, R_SLS=0),
                        dict(typ="vagg", delta=50, lager=2, h=950)):
            m = projektera_fyrapal(options)["modell"]
            self.assertEqual(len(m["nodes"]), 8)
            self.assertEqual(len(m["members"]), 8 if m.get("wall") else 12)
            self.assertEqual(len(m["angles"]), 4 if m.get("wall") else 8)
            self.assertEqual(m["check"]["N_Ed"], 3600)
            for case, key in (("uls", "R_Ed"), ("sls", "R_SLS")):
                # Kontrollera varje nod i den färdiga modellen, inklusive övre tryckringen.
                for node, xyz in m["nodes"].items():
                    residual = [0, 0, m["values"][key]*(1 if xyz[2]<0 else -1)]
                    for bar in m["members"]:
                        if node not in (bar["start"], bar["end"]):
                            continue
                        other = bar["start"] if node == bar["end"] else bar["end"]
                        for k, coord in enumerate(m["nodes"][other]):
                            residual[k] += bar[case]*(coord-xyz[k])/bar["length"]
                    self.assertLess(math.hypot(*residual), 1e-7)

    def test_fyrapal_vinklar(self):
        m = projektera_fyrapal(dict(steg=0))["modell"]
        self.assertAlmostEqual(m["angle"], 58)
        self.assertLess(m["angles"][0]["theta"], 45)
        self.assertTrue(m["angle_check"]["ok"])
        self.assertAlmostEqual(m["z"], 625*math.sqrt(math.tan(math.radians(58))**2-1))
        m = projektera_fyrapal(dict(b_y=1500, korg="nej"))["modell"]
        self.assertFalse(m["angle_check"]["ok"])
        self.assertAlmostEqual(m["angle_max"], 71.81143944)
        self.assertEqual({a["joint"] for a in m["angles"] if not a["ok"]}, {"158", "267", "376", "485"})
        for px in (dict(alpha_target=45), dict(y_s=100),
                   dict(B=1800), dict(kant_y=100, delta=100), dict(n_p=3)):
            with self.assertRaises(ValueError):
                projektera_fyrapal(px)

    def test_fyrapal_vagg(self):
        opts = dict(typ="vagg", b_x=600, cc=650, L=1450, B=1450, h=550, delta=50,
                    paltyp="stal", profil="RR170", a_pl=350, n=6, s=90)
        m = projektera_fyrapal(opts)["modell"]
        self.assertEqual(m["by"], 1450)
        self.assertEqual(m["nodes"]["N1"], [-150, -375, 0])
        self.assertEqual(m["nodes"]["N3"], [150, 375, 0])
        self.assertEqual(m["nominal"][2], [325, 325])
        self.assertEqual(m["actual_cc"], 750)
        self.assertEqual(m["bands"]["x"]["gap"], 650 - 5*90 - 20)
        self.assertEqual(m["bands"]["x"]["side_cover"], (1450 - 650 - 5*90 - 20)/2)
        self.assertEqual(m["check"]["N_rad"], 1800)
        self.assertEqual(m["check"]["nodtyp"], "CCT")
        self.assertEqual(set(m["checks"]), {"1", "2", "0", "hx"})
        self.assertEqual(set(m["areas"]), {"rektangel"})
        self.assertEqual(set(m["bands"]), {"x"})
        self.assertEqual({a["joint"] for a in m["angles"]}, {"156", "265", "378", "487"})
        q = m["numbers"]
        self.assertEqual(q["b_eff"], 700)
        self.assertEqual(q["A_0"], 210000)
        self.assertEqual(q["A_hx"], 105000)
        self.assertAlmostEqual(q["sigma_0"], 900000/210000)
        self.assertEqual(q["k_i"], 0.85)
        same = projektera_tvapal(dict(opts, B=700))
        per_row = same["modell"]
        for bar, index in zip(m["members"], (0, 1, 1, 0, 3, 3, 2, 2)):
            self.assertEqual(m["nodes"][bar["start"]][1], m["nodes"][bar["end"]][1])
            for key in ("uls", "sls", "length"):
                self.assertAlmostEqual(bar[key], per_row["members"][index][key])
        results = {p["namn"]: p["value"] for group in ("delresultat", "slutresultat")
                   for p in same[group]["items"]}
        for key in ("sigma_0", "sigma_1", "sigma_2", "sigma_Rd", "A_2"):
            self.assertAlmostEqual(q[key], results[key])
        self.assertAlmostEqual(q["sigma_hx"], results["sigma_h"])
        self.assertAlmostEqual(m["bands"]["x"]["w_k"], results["w_k"])

    def test_fyrapal_vagg_auto(self):
        opts = dict(n_p=4, typ="vagg", steg=0, s=60, lager=2, y_s=200, underst="y",
                    lika="nej", phi_y=32, nodarea="sexhorning")
        m = projektera_fyrapal(opts)["modell"]
        self.assertAlmostEqual(m["h"], projektera_tvapal(dict(opts, n_p=2))["modell"]["h"])
        self.assertAlmostEqual(m["angle"], 58)
        self.assertEqual(m["bottom"], 144.5)
        self.assertEqual(m["area_model"], "rektangel")
        self.assertEqual(set(foresla_antal(opts)["bands"]), {"x"})
        wide = projektera_fyrapal(dict(opts, B=3500))["modell"]
        self.assertEqual(wide["numbers"]["b_eff"], 1500)
        with self.assertRaisesRegex(ValueError, "långsida"):
            projektera_fyrapal(dict(opts, kant_x=300, delta=250))

    def test_fyrapal_tryckytor(self):
        m = projektera_fyrapal({})["modell"]
        self.assertEqual(m["area_model"], "romb")
        self.assertAlmostEqual(m["numbers"]["sigma_0"], 14.4)
        self.assertAlmostEqual(m["numbers"]["sigma_1"], 10)
        for key, expected in (("romb", 73147.9089), ("rektangel", 78344.9682), ("sexhorning", 85694.7200)):
            case = projektera_fyrapal(dict(nodarea=key, korg="nej", u=80))["modell"]
            self.assertAlmostEqual(case["numbers"]["A_2"], expected, places=4)
            self.assertIs(case["checks"]["2"]["ok"], None if key == "sexhorning" else True)
        self.assertEqual(projektera_fyrapal(dict(b_y=600))["modell"]["area_model"], "rektangel")
        for options in (dict(b_y=600, nodarea="romb"), dict(u=15)):
            case = projektera_fyrapal(options)["modell"]
            self.assertTrue(case["node_warning"])
            self.assertIsNone(case["checks"]["2"]["ok"])

    def test_fyrapal_stalnivaer(self):
        m = projektera_fyrapal(dict(s=60, korg="nej"))["modell"]
        self.assertEqual(m["bottom"], 120)
        self.assertEqual([m["bands"][k]["d"] for k in "xy"], [890, 870])
        p = foresla_antal(dict(n_p=4, s=60, korg="nej"))["bands"]
        for axis in "xy":
            self.assertEqual(p[axis]["n"], 8)
            self.assertAlmostEqual(p[axis]["wk"], m["bands"][axis]["w_k"])
        m = projektera_fyrapal(dict(korg="nej", underst="y", lika="nej", phi_y=16, lager_y=2, s_v_y=25))["modell"]
        self.assertEqual(m["bands"]["y"]["center"], 128.5)
        self.assertEqual(m["bands"]["x"]["center"], 167)
        for fn in (projektera_tvapal, projektera_fyrapal):
            for typ in ("stal", "betong"):
                shifted = fn(dict(delta=50, paltyp=typ))["modell"]
                self.assertEqual(shifted["nominal"], fn(dict(paltyp=typ))["modell"]["nominal"])
                self.assertEqual(shifted["actual_cc"], 1600)

    def test_felslagning_flyttar_inte_armeringsremsor(self):
        for typ in ("pelare", "vagg"):
            for shift in (dict(delta=50), dict(felslagning="individuell", dx_1=-50, dy_1=-50)):
                with self.subTest(typ=typ, shift=shift):
                    m = projektera_fyrapal(dict(typ=typ, **shift))["modell"]
                    self.assertEqual(m["nodes"]["N5"][:2], [-800, -800])
                    for band in m["bands"].values():
                        self.assertEqual(band["side_cover"], 40)
                        self.assertEqual(band["gap"], 780)
                        self.assertEqual(band["strip"], 800)
                        self.assertEqual(band["b_verksam"], 800)

    def test_fyrapal_dragzon(self):
        px = dict(korg="nej", cc=750, L=1500, B=1500, b_x=500, b_y=500, t=150)
        for lower, upper in (("x", "y"), ("y", "x")):
            bands = projektera_fyrapal(dict(px, h=450, underst=lower))["modell"]["bands"]
            self.assertIn("w_k", bands[lower])
            self.assertNotIn("w_k", bands[upper])
            self.assertEqual(bands[upper]["error"], (
                f"Dragband {upper.upper()}: Armeringens centrum ligger 130 mm från underkant. "
                "Den effektiva dragzonen når 119 mm från underkant. "
                "Öka fundamenthöjden eller se över armeringsplaceringen."
            ))
        for band in projektera_fyrapal(dict(px, h=500))["modell"]["bands"].values():
            self.assertNotIn("error", band)
            self.assertIn("w_k", band)

    def test_fyrapal_projekt(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"fyra.json"
            f = Palfundament(n_p=4, B=2500, L=2300, delta=25)
            self.addCleanup(f.close)
            self.assertEqual(f.result["values"]["kant_y"], 350)
            self.assertEqual(f.result["nodes"]["N7"][:2], [775, 775])
            self.assertEqual(set(f.result["checks"]), {"1", "2", "0", "hx", "hy"})
            self.assertEqual(f.result["nominal"][2], [750, 750])
            with self.assertRaisesRegex(ValueError, "nodkontroll"):
                f.panel()
            f.spara(path)
            g = Palfundament.oppna(path)
            self.addCleanup(g.close)
            self.assertEqual(g.result, f.result)
            g.uppdatera(typ="vagg")
            g.spara(path)
            wall = Palfundament.oppna(path)
            self.addCleanup(wall.close)
            self.assertTrue(wall.result["wall"])
            self.assertEqual(g.result, wall.result)
            g.uppdatera(typ="pelare")
            self.assertEqual(g.result, f.result)
            g.uppdatera(n_p=2, B=None)
            self.assertEqual(len(g.result["nodes"]), 4)
            self.assertIn("checks", g.result)

    def test_symmetri_och_krafter(self):
        # 500 mm horisontell projektion, z = 500 mm ger 45 grader.
        model = projektera_tvapal(dict(cc=1200, b_x=400, alpha_target=45, steg=0,
                                      R_Ed=800, R_SLS=450))["modell"]
        self.assertAlmostEqual(model["h"], 697)
        self.assertEqual(model["nodes"]["N1"], [-100, 0, 0])
        self.assertEqual(model["nodes"]["N2"], [100, 0, 0])
        for member, factor in zip(model["members"], (-math.sqrt(2), -math.sqrt(2), -1, 1)):
            self.assertAlmostEqual(member["uls"], 800*factor)
            self.assertAlmostEqual(member["sls"], 450*factor)
        self.assertEqual(model["check"]["N_Ed"], 1600)
        self.assertEqual(model["angles"], [
            dict(strut="13", joint="134", theta=45, alpha=45),
            dict(strut="24", joint="243", theta=45, alpha=45),
        ])
        self.assertAlmostEqual(model["check"]["T_SLS"], 450)

    def test_faktisk_nodvinkel(self):
        for options, ok in [(dict(alpha_target=45, steg=0), True), (dict(alpha_target=70, steg=0), True),
                            (dict(alpha_target=45, steg=0, delta=10), False),
                            (dict(alpha_target=70, steg=100), False), (dict(h=600), False)]:
            case = projektera_tvapal(options)
            self.assertEqual(case["modell"]["angle_check"]["ok"], ok)
            self.assertEqual(case["slutresultat"]["table"]["rows"][-1][-1] == "Inom intervallet", ok)

    def test_vagg_och_lager(self):
        details = projektera_tvapal(dict(typ="vagg", b_x=300, b_y=None, lager=2, s_v=25))
        model = details["modell"]
        self.assertEqual(model["nodes"]["N1"][0], -75)
        self.assertEqual(model["by"], model["width"])
        self.assertEqual(model["bottom"], 144.5)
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
        self.assertAlmostEqual(b["check"]["T_Ed"], 900*725/1003)
        self.assertEqual(b["check"]["theta_min"], b["angle"])

    def test_ogiltiga(self):
        for px in [dict(alpha_target=90), dict(cc=300), dict(s=112), dict(delta=250),
                   dict(paltyp="stal", profil="RD75"), dict(paltyp="stal", t_p=110),
                   dict(paltyp="stal", a_pl=210), dict(paltyp="stal", t_pl=100),
                   dict(pallangd=0), dict(h_ing=-10),
                   dict(b_y=1000), dict(n=2.1), dict(R_Ed=-5), dict(R_SLS=math.nan),
                   dict(antal=4), dict(steg=-1), dict(lager=0)]:
            with self.subTest(px=px), self.assertRaises(ValueError):
                projektera_tvapal(px)

    def test_pallangd_och_avstand(self):
        for length, k in [(9.9, 3), (10, 4), (25, 4), (25.1, 5)]:
            for mode in ("spets", "friktion", "kohesion"):
                px = dict(pallangd=length, verkningssatt=mode, a_0=270)
                limit = (k + (mode == "kohesion")) * 270
                for diff in (-1, 0, 1):
                    m = projektera_tvapal(dict(px, cc=limit+diff, delta=10))["modell"]
                    self.assertAlmostEqual(m["spacing"]["minimum"], limit)
                    self.assertEqual(m["spacing"]["ok"], diff >= 0)

    def test_stal(self):
        for profile, limit in [("RR75", 300), ("RD90", 300), ("RD220", 800), ("RR220", 800),
                               ("RR115", 300+500*38.2/143), ("RD115", 300+500*25.4/130.2)]:
            m = projektera_tvapal(dict(paltyp="stal", profil=profile, a_pl=350,
                                       h_ing=120, a_0=None, pallangd=None))["modell"]
            self.assertAlmostEqual(m["spacing"]["minimum"], limit)
            self.assertEqual(m["width"], 850)
            self.assertEqual(m["check"]["a_0"], 350)
            self.assertEqual(m["bottom"], 142)
        m = projektera_tvapal(dict(paltyp="stal", cc=799, b_x=300, delta=10))["modell"]
        self.assertFalse(m["spacing"]["ok"])
        self.assertEqual(m["actual_cc"], 819)

    def test_remsbredd_och_forhandsvisning(self):
        f = Palfundament(a_0=270)
        self.addCleanup(f.close)
        self.assertEqual(f.result["side_cover"], 25)
        self.assertEqual(f.result["numbers"]["b_verksam"], 770)
        self.assertEqual(f.result["numbers"]["A_c_eff"], 770*f.result["numbers"]["h_c_eff"])
        f.uppdatera(s=120)
        self.assertIsNone(f.details)
        self.assertIn("warning", f.result)
        self.assertIn("nodes", f.result)
        self.assertNotIn("checks", f.result)
        f.uppdatera(s=90)
        self.assertEqual(f.result["strip"], 720)

    def test_antal_per_lager(self):
        # 7 st vid c/c 80 ger 0,20009 mm och får inte avrundas till godkänt.
        for px, n in [(dict(s=80), 8), (dict(phi=25), 5), (dict(lager=2), 3),
                      (dict(R_SLS=0), 5), (dict(s=80, n=20, paltyp="stal"), 8)]:
            with self.subTest(px=px):
                px["korg"] = "nej"
                original = px.copy()
                proposal = foresla_antal(px)
                self.assertEqual(px, original)
                self.assertEqual(proposal["n"], n)
                self.assertEqual(proposal["total"], n*px.get("lager", 1))
                self.assertLessEqual(proposal["eta"], 1)
                self.assertLessEqual(proposal["wk"], .2)
                self.assertGreaterEqual(proposal["side_cover"], 40)
        self.assertEqual(foresla_antal(dict(s=80, c_sida=110, korg="nej"))["side_cover"], 110)

    def test_vald_bredd(self):
        auto = projektera_tvapal(dict(a_0=270))["modell"]
        own = projektera_tvapal(dict(a_0=270, B=800, kant_y=None))["modell"]
        self.assertEqual((auto["width"], auto["side_cover"]), (770, 25))
        self.assertEqual((own["width"], own["side_cover"]), (800, 40))
        self.assertEqual(own["values"]["kant_y"], 265)
        self.assertEqual(own["strip"], 800)
        self.assertEqual(own["length"], auto["length"])
        self.assertEqual(own["h"], auto["h"])
        with self.assertRaisesRegex(ValueError, "SLS"):
            foresla_antal(dict(a_0=270, w_max=.21, korg="nej"))
        self.assertEqual(foresla_antal(dict(a_0=270, B=800, w_max=.21, korg="nej"))["n"], 8)

    def test_valda_matt(self):
        px = dict(typ="vagg", korg="nej", L=2200, B=850, h=985, delta=50, steg=None, alpha_target=None)
        m = projektera_tvapal(px)["modell"]
        self.assertEqual(m["values"]["kant_x"], 200)
        self.assertEqual(m["by"], 850)
        self.assertEqual(m["z"], 800)
        self.assertIsNone(m["h0"])
        self.assertAlmostEqual(m["check"]["T_Ed"], 900*675/800)
        for invalid in [dict(L=1800), dict(L=1900), dict(B=300), dict(h=300), dict(h=math.nan)]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                projektera_tvapal({**px, **invalid})

    def test_antal_begransningar(self):
        for px, reason in [({}, "SLS"), (dict(s=80, c_sida=110.1), "SLS"),
                           (dict(c_sida=350), "Två stänger"), (dict(R_Ed=4000), "ULS"),
                           (dict(s=40), "c/c"), (dict(lager=2, s_v=20), "mellan lagren"),
                           (dict(phi=6), "diametern")]:
            with self.subTest(px=px), self.assertRaisesRegex(ValueError, reason):
                foresla_antal(dict(px, korg="nej"))

    def test_widget(self):
        with tempfile.TemporaryDirectory() as td:
            f = Palfundament(titel="PF </script>", cc=1300)
            self.addCleanup(f.close)
            f.uppdatera(alpha_target=95)
            self.assertIsNone(f.details)
            with self.assertRaises(ValueError):
                f.exportera_html(Path(td)/"test.html")
            f.uppdatera(alpha_target=60, lager=2, R_SLS=0, B=850)
            self.assertEqual(f.result["check"]["T_SLS"], 0)
            path = Path(td)/"pf.json"
            f.spara(path)
            g = Palfundament.oppna(path)
            self.addCleanup(g.close)
            self.assertEqual(g.details, f.details)
            self.assertEqual(g.result["width"], 850)
            self.assertIsNone(g.inputs["h"])
            self.assertEqual(g.titel, f.titel)
            json.dumps(g.details, allow_nan=False)
            g.exportera_html(path.with_suffix(".html"))
            html = path.with_suffix(".html").read_text()
            self.assertIn("mount(document.querySelector", html)
            self.assertNotIn("PF </script>", html)

    @unittest.skipUnless(importlib.util.find_spec("playwright"), "Installera Playwright.")
    def test_angra_i_widget(self):
        from playwright.sync_api import sync_playwright, Error

        f = Palfundament(n_p=4, cc=1300, felslagning="individuell", dx_1=30, dy_1=40)
        self.addCleanup(f.close)
        with sync_playwright() as runtime:
            for channel in ("chrome", "msedge", None):
                try:
                    browser = runtime.chromium.launch(channel=channel, chromium_sandbox=True)
                    break
                except Error:
                    continue
            else:
                self.skipTest("Ingen lokal Chromium, Chrome eller Edge.")
            page = browser.new_page()
            page.set_default_timeout(4000)
            page.set_content("<main></main>")
            page.add_style_tag(content=f._css)
            page.add_script_tag(content=f._esm.replace("export default {", "window.widget = {"))
            page.evaluate("""values=>{
                const model={get:k=>values[k],set:(k,v)=>values[k]=v,on(){},save_changes(){}};
                window.widget.render({model,el:document.querySelector("main")});
                window.values=values;
            }""", {k: getattr(f, k) for k in ("schema", "inputs", "result", "titel",
                                               "projektuppgifter", "storage", "calculated_inputs")})
            cc = page.locator("input[name=cc]")
            cc.fill("1450")
            cc.press("Meta+z")
            self.assertEqual(cc.input_value(), "1300")
            cc.press("Meta+Shift+z")
            self.assertEqual(page.evaluate("values.inputs.cc"), 1450)
            page.locator("aside summary").filter(has_text="Felslagning").click()
            page.get_by_role("button", name="Nollställ felslagning").click()
            page.keyboard.press("Control+z")
            self.assertEqual(page.evaluate("[values.inputs.dx_1,values.inputs.dy_1]"), [30, 40])
            page.get_by_role("button", name="Gör om", exact=True).click()
            self.assertEqual(page.evaluate("[values.inputs.dx_1,values.inputs.dy_1]"), [0, 0])
            page.keyboard.press("Meta+z")
            cc.fill("1500")
            self.assertTrue(page.get_by_role("button", name="Gör om", exact=True).is_disabled())
            browser.close()

    @unittest.skipUnless(importlib.util.find_spec("playwright"), "Installera Playwright.")
    def test_berakningar_html(self):
        from playwright.sync_api import sync_playwright, Error

        with tempfile.TemporaryDirectory() as td, sync_playwright() as runtime:
            for channel in ("chrome", "msedge", None):
                try:
                    browser = runtime.chromium.launch(channel=channel, chromium_sandbox=True)
                    break
                except Error:
                    continue
            else:
                self.skipTest("Ingen lokal Chromium, Chrome eller Edge.")
            page = browser.new_page()
            page.set_default_timeout(5000)
            # Inspect the same bar geometry used for 3D, sections and the A3 sheet.
            scene = (ROOT / "src/an_calcs/notebook/palfundament_assets/scene.js").read_text(encoding="utf-8")
            page.add_script_tag(content=scene)
            for count in (2, 4):
                for typ in ("pelare", "vagg"):
                    f = Palfundament(n_p=count, typ=typ)
                    self.addCleanup(f.close)
                    initial = page.evaluate("m=>reinforcementBars(m)", f.result)
                    for shift in (dict(delta=50), dict(felslagning="individuell", dx_1=-50, dy_1=-50)):
                        f.uppdatera(**shift)
                        self.assertEqual(page.evaluate("m=>reinforcementBars(m)", f.result), initial)
                    for opts in (dict(), dict(underst="y"), dict(korg="nej"),
                                 dict(korg="ja", sammanhallning="nej"), dict(korg="nej")):
                        f.uppdatera(**opts)
                        model = f.result
                        drawn, nominal = page.evaluate("""m=>[reinforcementBars(m),reinforcementBars(m,true)]""", model)
                        self.assertEqual(len(drawn), len(nominal))
                        for bar, original in zip(drawn, nominal):
                            self.assertEqual(dict(bar, depth=original["depth"]), original)
                            outer = abs(original["depth"]) == (1100 if count == 4 else 350)
                            if outer and original["layer"] == "Armering" and model["cage"]:
                                self.assertLess(abs(bar["depth"]), abs(original["depth"]))
                                self.assertGreater(abs(bar["depth"]), abs(original["depth"])-80)
                            else:
                                self.assertEqual(bar, original)
            path = Path(td)/"rapport.html"
            fund = Palfundament(w_max=0.20264, korg="nej")
            self.addCleanup(fund.close)
            fund.exportera_html(path)
            page.goto(path.as_uri())
            page.get_by_role("button", name="Beteckningar", exact=True).click()
            page.locator(".glossary input").fill("alpha134")
            self.assertIn("vid N3", page.locator(".glossary tbody tr:visible").inner_text())
            page.get_by_role("button", name="Vinklar", exact=True).click()
            self.assertEqual(page.locator(".output tbody sub").all_text_contents(), ["13", "134", "24", "243"])
            page.get_by_role("button", name="Kontroller", exact=True).click()
            page.locator(".output tr.fail").filter(has_text="Sprickbredd").click()
            self.assertEqual(page.locator("tr.mark").get_attribute("data-id"), "w_k")
            self.assertIn("0,202644 > 0,20264 mm", page.locator(".comparisons tr.fail").inner_text())
            self.assertIn("Uppfyller inte", page.locator(".calcs summary .failed").inner_text())
            for opts in ({}, dict(typ="vagg", paltyp="stal", lager=2, s_v=18, h=590, delta=50)):
                fund.uppdatera(**opts)
                fund.exportera_html(path)
                page.reload()
                page.get_by_role("button", name="Beräkningar", exact=True).click()
                page.locator(".calcs, .diagram").evaluate_all("ds=>ds.forEach(d=>d.open=true)")
                self.assertEqual(page.locator(".diagram img").count(), 4)
                page.wait_for_function("Array.from(document.querySelectorAll('.diagram img')).every(i=>i.naturalWidth)")
                for key, formula, trig in (
                    ("C", "CEd=REdsin(θ13)", "sin"),
                    ("T", "TEd=REdtan(θ13)", "tan"),
                    ("Ts", "TSLS=RSLStan(θ13)", "tan"),
                ):
                    cells = page.locator(f".equations tr[data-id='{key}'] td")
                    self.assertEqual(cells.nth(1).text_content(), formula)
                    self.assertRegex(cells.nth(2).text_content(), trig + r"\([\d,]+°\)")
                self.assertEqual(page.locator("[data-id=x] msqrt").count(), 2)
                self.assertIn("θ13", page.locator("[data-id=a_2] math").first.text_content())
                self.assertIn("α134;α243", page.locator("[data-id=theta_min] math").first.text_content())
                self.assertEqual(page.locator("[data-id=a_v]").count(), int(bool(opts)))
                self.assertEqual(page.locator(".equations td:nth-child(3) mi").evaluate_all(
                    "ns=>ns.map(n=>n.textContent).filter(t=>!['π','max','min','ln','sin','cos','tan','arctan'].includes(t))"), [])
                for width in (390, 1270, 1640):
                    page.set_viewport_size(dict(width=width, height=960))
                    self.assertTrue(page.locator(".calcs .scroll").evaluate_all(
                        "ns=>ns.every(n=>n.scrollWidth<=n.clientWidth+1)"))
            four = Palfundament(n_p=4, korg="nej", cc=800, h=500, t=185, R_Ed=1600, R_SLS=630)
            self.addCleanup(four.close)
            four.exportera_html(path)
            page.reload()
            page.get_by_role("button", name="Beräkningar", exact=True).click()
            page.locator(".calcs").evaluate_all("ds=>ds.forEach(d=>d.open=true)")
            for key, formula, substitution, result in (
                ("C", "CEd=REdsin(θ15)", "1 600sin(36,4736°)", "2 691,6"),
                ("Tx", "Tx=CEd·cos(α156)", "2 691,5537·cos(55,3469°)", "1 530,4"),
                ("Ty", "Ty=CEd·cos(α158)", "2 691,5537·cos(55,3469°)", "1 530,4"),
                ("Tsx", "TSLS,x=RSLS·cos(α156)sin(θ15)", "630·cos(55,3469°)sin(36,4736°)", "602,6"),
                ("Tsy", "TSLS,y=RSLS·cos(α158)sin(θ15)", "630·cos(55,3469°)sin(36,4736°)", "602,6"),
            ):
                cells = page.locator(f".equations tr[data-id='{key}'] td")
                self.assertEqual(cells.nth(1).text_content(), formula)
                self.assertEqual(" ".join(cells.nth(2).text_content().split()), substitution)
                self.assertEqual(" ".join(cells.nth(3).inner_text().split()), result + " kN")
            page.get_by_role("button", name="Beteckningar", exact=True).click()
            page.locator(".glossary input").fill("stångdiameter")
            self.assertIn("ϕy", page.locator(".glossary").inner_text())
            page.locator(".glossary input").fill("α₁₅₈")
            self.assertIn("N5–N8", page.locator(".glossary tbody tr:visible").inner_text())
            four.uppdatera(typ="vagg", h=None, cc=1500, s=60)
            four.exportera_html(path)
            page.reload()
            page.get_by_role("button", name="Kontroller", exact=True).click()
            checks = page.locator(".output").inner_text()
            self.assertIn("Under vägg", checks)
            self.assertIn("Undre nod (CCT)", checks)
            self.assertNotIn("Dragband Y", checks)
            page.get_by_role("button", name="Beräkningar", exact=True).click()
            page.locator(".calcs").evaluate_all("ds=>ds.forEach(d=>d.open=true)")
            self.assertIn("Vägglast per fackverk", page.locator("[data-id=N_rad]").inner_text())
            self.assertIn("800 mm", page.locator("[data-id=b_eff]").inner_text())
            self.assertEqual(page.locator("[data-id=Ty], [data-id=ry], [data-id=sigma_hy]").count(), 0)
            four.uppdatera(korg="ja", sammanhallning="ja", n_k=2, delta=50)
            four.exportera_html(path)
            page.reload()
            page.get_by_role("button", name="Beräkningar", exact=True).click()
            page.locator(".calcs").evaluate_all("ds=>ds.forEach(d=>d.open=true)")
            base = page.locator("[data-id=c_base] td")
            for key in ("gap_x", "c_sida_x", "b_verksam_x"):
                cells = page.locator(f"[data-id={key}] td")
                self.assertIn("sp", cells.nth(1).text_content())
                self.assertIn("1 500", " ".join(cells.nth(2).text_content().split()))
            self.assertIn("700 mm", page.locator("[data-id=b_eff]").inner_text())
            self.assertEqual(base.nth(2).text_content(), "100+12")
            self.assertEqual(base.nth(3).text_content(), "112 mm")
            for label in ("Bärarmering", "Korg", "Sammanhållning"):
                page.get_by_role("checkbox", name=label, exact=True).uncheck()
            self.assertEqual(base.nth(3).text_content(), "112 mm")
            four.uppdatera(typ="pelare", lika_laster="nej", R_Ed_4=1400, R_SLS_1=800,
                           N_Ed=2300, korg="nej", sammanhallning="ja", delta=0)
            four.exportera_html(path)
            page.reload()
            page.get_by_role("button", name="Kontroller", exact=True).click()
            output = page.locator(".output")
            self.assertIn("Armering ULS · N7–N8 (P4)", output.inner_text())
            self.assertIn("Sprickbredd SLS · N5–N6 (P1)", output.inner_text())
            self.assertNotIn("Global jämförelse", output.inner_text())
            page.get_by_role("button", name="Beräkningar", exact=True).click()
            page.locator(".calcs").evaluate_all("ds=>ds.forEach(d=>d.open=true)")
            self.assertEqual(page.locator("[data-id=c_base]").count(), 0)
            self.assertEqual(page.locator("[data-id=Tx]").count(), 1)
            self.assertIn("α487", page.locator("[data-id=Tx] math").first.text_content())
            self.assertIn("α156", page.locator("[data-id=Tsx] math").first.text_content())
            self.assertIn("800", page.locator("[data-id=Tsx] td").nth(2).text_content())
            self.assertNotIn("Pelarlast (SLS)", output.inner_text())
            self.assertNotIn("SLS: ΣR", output.inner_text())
            self.assertIn("Global jämförelse", output.inner_text())
            self.assertIn("anslutande platta", output.inner_text())
            self.assertIn("1 400", " ".join(page.locator("[data-id=C] td").nth(2).text_content().split()))
            self.assertIn("2 300", " ".join(page.locator("[data-id=sigma_0] td").nth(2).text_content().split()))
            page.get_by_role("button", name="Plan", exact=True).click()
            page.get_by_role("button", name="Mät", exact=True).click()
            canvas = page.locator(".host canvas").first
            canvas.scroll_into_view_if_needed()
            size = canvas.bounding_box()
            # Orthogonal plan: the cap is fitted with the same scale along both axes.
            w, h = size["width"], size["height"]
            scale = min(w*.79/four.result["length"], min(h*.72, h-132)/four.result["width"])
            start = dict(x=w/2-750*scale, y=h/2+750*scale)
            canvas.hover(position=start)
            reading = page.locator(".ruler-bar")
            self.assertIn("N5", reading.inner_text())
            page.keyboard.press("Tab")
            self.assertNotIn("N5 (1/", reading.inner_text())
            page.keyboard.press("Shift+Tab")
            canvas.click(position=start)
            canvas.click(position=dict(x=w/2+750*scale, y=start["y"]))
            self.assertEqual("".join(reading.locator("output").inner_text().split()), "1500mm")
            page.keyboard.press("Escape")
            self.assertTrue(reading.is_visible())
            self.assertEqual(reading.locator("output").text_content(), "")
            page.keyboard.press("Escape")
            self.assertFalse(reading.is_visible())
            for n in (2, 4):
                for typ in ("pelare", "vagg"):
                    four.uppdatera(n_p=n, typ=typ, felslagning="individuell", dx_1=-50, dy_2=40)
                    four.exportera_html(path)
                    page.reload()
                    page.get_by_role("button", name="Beräkningar", exact=True).click()
                    page.locator(".calcs").evaluate_all("ds=>ds.forEach(d=>d.open=true)")
                    self.assertNotIn("Symmetri", output.inner_text())
                    self.assertEqual("Kvarstående tvärkraft" in output.inner_text(), n == 2 or typ == "vagg")
                    self.assertEqual(page.locator("[data-id=Tx], [data-id=T]").count(), 1)
            page.get_by_role("button", name="Plan", exact=True).click()
            page.get_by_role("button", name="Mät", exact=True).click()
            page.get_by_label("Mätstorhet").select_option("area")
            canvas.scroll_into_view_if_needed()
            canvas.click(position=dict(x=start["x"]-50*scale, y=start["y"]))
            self.assertEqual("".join(reading.locator("output").inner_text().split()), "90000mm²")
            page.keyboard.press("Escape")
            self.assertEqual(reading.locator("output").text_content(), "")
            # Keep replies under test control, as the notebook kernel can lag behind typing.
            wall = Palfundament(n_p=4, typ="vagg", b_x=300)
            self.addCleanup(wall.close)
            html = wall._html().replace('mount(document.querySelector("#pf-root"),', 'const data=')
            html = html.replace(');</script></html>', """;
              const events={};
              window.sent=[];window.info=()=>data.projektuppgifter;
              const model={get:k=>data[k],set:(k,v)=>data[k]=v,on:(k,v)=>events[k]=v,
                           send:msg=>window.pdfRequest=msg,
                           save_changes:()=>{if(sent.at(-1)!==data.inputs)sent.push(data.inputs)}};
              window.downloadPdf=()=>events['msg:custom']({pdf_request:pdfRequest.pdf_request},
                                                         [new TextEncoder().encode('%PDF-test')]);
              window.reply=(index,result)=>{
                data.calculated_inputs=sent[index];data.result=result;events['change:response']();
              };
              mount(document.querySelector('#pf-root'),data,model);</script></html>""")
            page.set_content(html)
            # A fresh notebook mount must retain the user's display settings, not the HTML report's.
            bars = page.get_by_role("checkbox", name="Bärarmering", exact=True)
            self.assertTrue(bars.is_checked())
            bars.uncheck()
            page.get_by_role("checkbox", name="Krafter", exact=True).check()
            page.get_by_role("button", name="Välj mått").click()
            page.locator(".measure-menu").get_by_text("Påltvärsnitt").click()
            opacity = page.locator(".opacity input")
            opacity.press("Home")
            perspective = page.get_by_role("button", name="Perspektiv", exact=True)
            perspective.click()
            page.get_by_role("button", name="Snitt X", exact=True).click()
            self.assertEqual(page.evaluate("sent.length"), 0)
            page.set_content(html)
            self.assertEqual(page.locator(".bar .tabs .active").inner_text(), "Snitt X")
            self.assertTrue(perspective.is_hidden())
            self.assertFalse(bars.is_checked())
            self.assertTrue(page.get_by_role("checkbox", name="Krafter", exact=True).is_checked())
            self.assertEqual(opacity.input_value(), "0")
            page.get_by_role("button", name="Välj mått").click()
            self.assertFalse(page.get_by_role("checkbox", name="Påltvärsnitt", exact=True).is_checked())
            page.get_by_role("button", name="3D", exact=True).click()
            self.assertEqual(perspective.get_attribute("aria-pressed"), "true")
            self.assertEqual(page.evaluate("sent.length"), 0)
            field = page.locator('[name=b_x]')
            field.evaluate("e=>e.closest('details').open=true")
            field.fill("2")
            page.wait_for_timeout(175)
            field.fill("20")
            page.wait_for_function("sent.length===1")
            self.assertEqual(page.evaluate("sent[0].b_x"), 20)
            wall.uppdatera(b_x=20)
            field.fill("200")
            page.evaluate("r=>reply(0,r)", wall.result)
            self.assertEqual(field.input_value(), "200")
            page.wait_for_function("sent.length===2")
            self.assertEqual(page.evaluate("sent[1].b_x"), 200)
            page.evaluate("r=>reply(0,r)", wall.result)
            self.assertTrue(page.get_by_role("button", name="Spara projekt").is_disabled())
            export = page.get_by_role("button", name="Exportera PDF")
            self.assertTrue(export.is_disabled())
            wall.uppdatera(b_x=200)
            page.evaluate("r=>reply(1,r)", wall.result)
            self.assertIn("±50;", page.locator("aside").inner_text())
            self.assertTrue(page.get_by_role("button", name="Spara projekt").is_enabled())
            wall.uppdatera(b_x=20)
            page.evaluate("r=>reply(0,r)", wall.result)
            self.assertIn("±50;", page.locator("aside").inner_text())
            self.assertEqual(field.input_value(), "200")
            gap = page.locator('[name=a_p]')
            gap.evaluate("e=>e.closest('details').open=true")
            gap.fill("25")
            page.wait_for_function("sent.length===3")
            self.assertEqual(page.evaluate("sent[2].a_p"), 25)
            wall.uppdatera(b_x=200, a_p=25)
            page.evaluate("r=>reply(2,r)", wall.result)
            page.get_by_role("button", name="Beräkningar", exact=True).click()
            self.assertEqual(page.locator("[data-id=c_base] td").nth(2).text_content(), "100+25+12")
            self.assertEqual(page.locator("[data-id=c_base] td").nth(3).text_content(), "137 mm")
            page.set_viewport_size(dict(width=390, height=850))
            page.locator("aside summary").filter(has_text="Projektuppgifter").click()
            stage = page.get_by_label("Projektskede", exact=True)
            self.assertEqual(stage.input_value(), "")
            for name in ("Programhandling", "Systemhandling", "Bygghandling"):
                stage.select_option(name)
                self.assertEqual(page.evaluate("info().projektskede"), name)
            page.get_by_label("Revision").fill("C")
            page.get_by_label("Beräkningsansvarig").fill("AN")
            page.get_by_label("Kommentar projekteringsunderlag").fill("Ritning")
            page.get_by_label("Kommentar beräkningsunderlag").fill("Beräkning")
            self.assertEqual(page.evaluate("info().kommentar_projektering"), "Ritning")
            self.assertEqual(page.evaluate("info().kommentar_berakning"), "Beräkning")
            self.assertEqual(page.evaluate("info().revision"), "C")
            export.click()
            dialog = page.locator(".pdf-dialog")
            self.assertTrue(dialog.evaluate("d=>d.scrollWidth<=d.clientWidth"))
            dialog.locator("select").select_option("projektering")
            appendix = dialog.get_by_label("Inkludera nomenklatur")
            self.assertTrue(appendix.is_hidden())
            dialog.locator("select").select_option("berakning")
            appendix.uncheck()
            dialog.get_by_role("button", name="Ladda ner").click()
            self.assertEqual(page.evaluate("pdfRequest.inputs.b_x"), 200)
            self.assertEqual(page.evaluate("pdfRequest.meta"), {"nomenklatur": False})
            with page.expect_download() as downloaded:
                page.evaluate("downloadPdf()")
            self.assertEqual(downloaded.value.suggested_filename, "PF01-Beräkningsunderlag.pdf")
            self.assertEqual(downloaded.value.path().read_bytes(), b"%PDF-test")
            field.fill("220")
            field.press("Enter")
            self.assertEqual(page.evaluate("sent.map(s=>[s.b_x,s.a_p])"),
                             [[20, 0], [200, 0], [200, 25], [220, 25]])
            wall.uppdatera(b_x=220)
            page.evaluate("r=>reply(3,r)", wall.result)
            height = page.locator("[name=u]")
            height.evaluate("e=>e.closest('details').open=true")
            auto = page.get_by_role("checkbox", name="Automatisk undre nodhöjd", exact=True)
            self.assertTrue(auto.is_checked())
            self.assertTrue(height.is_disabled())
            self.assertEqual(height.input_value(), "94")
            self.assertEqual(page.locator("[data-id=u] td").nth(2).text_content(), "2·(147−100)")
            auto.uncheck()
            page.wait_for_function("sent.length===5")
            self.assertEqual(page.evaluate("sent[4].u"), 94)
            self.assertTrue(height.is_enabled())
            wall.uppdatera(u=94)
            page.evaluate("r=>reply(4,r)", wall.result)
            auto.check()
            page.wait_for_function("sent.length===6")
            self.assertIsNone(page.evaluate("sent[5].u"))
            page.evaluate("r=>reply(5,r)", wall.result)
            kind = page.locator("[name=n_p]")
            kind.select_option("1")
            page.wait_for_function("sent.length===7")
            wall.uppdatera(**page.evaluate("sent[6]"))
            page.evaluate("r=>reply(6,r)", wall.result)
            self.assertTrue(page.locator(".results").is_hidden())
            self.assertTrue(page.locator("[name=cc]").is_hidden())
            self.assertEqual(page.locator("[name=h]").input_value(), "570")
            page.locator("aside summary").filter(has_text="Korgarmering").click()
            page.get_by_role("checkbox", name="Automatiskt antal byglar y").uncheck()
            page.locator("[name=n_k_y]").fill("5")
            page.locator("[name=n_k_y]").press("Enter")
            wall.uppdatera(**page.evaluate("sent[7]"))
            page.evaluate("r=>reply(7,r)", wall.result)
            self.assertEqual(page.locator(".output tbody tr").nth(1).locator("td").nth(2).inner_text(), "5")
            export.click()
            self.assertEqual(dialog.locator("select").input_value(), "projektering")
            self.assertEqual(dialog.locator("option:enabled").count(), 1)
            dialog.get_by_role("button", name="Avbryt").click()
            kind.select_option("4")
            page.wait_for_function("sent.length===9")
            wall.uppdatera(**page.evaluate("sent[8]"))
            page.evaluate("r=>reply(8,r)", wall.result)
            self.assertTrue(page.locator(".results").is_visible())
            self.assertTrue(page.locator("[name=n_k_y]").is_hidden())
            browser.close()

    def test_aldre_projekt_med_tackskikt_upptill(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td)/"pf.json"
            old = dict(format="palfundament-1", titel="PF01", inputs=dict(cc=1300, c_top=40, c_sida=45))
            path.write_text(json.dumps(old), encoding="utf-8")
            f = Palfundament.oppna(path)
            self.addCleanup(f.close)
            self.assertIsNotNone(f.details)
            self.assertIsNone(f.result["cage"])
            self.assertEqual(f.result["bottom"], 110)
            self.assertEqual(f.inputs["u"], 80)
            self.assertFalse(f.result["auto_u"])
            self.assertNotIn("c_top", f.inputs)
            self.assertEqual(f.inputs["c_sida"], 45)
            self.assertNotIn("Täckskikt upptill", f._html())

    def test_projektuppgifter(self):
        with tempfile.TemporaryDirectory() as td:
            fil = Path(td)/"Hus A.json"
            info = dict(projekt="Hus A", projektnr="0012", berakningsansvarig="AN", projektskede="Bygghandling",
                        revision="A", datum="2026-12-17", kommentar_projektering="Etapp </script>",
                        kommentar_berakning="Lastfall B")
            f = Palfundament("PF01", state_file=fil, projektuppgifter=info, a_p=25)
            self.addCleanup(f.close)
            f.spara()
            g = Palfundament("PF02", state_file=fil)
            self.addCleanup(g.close)
            self.assertEqual(g.projektuppgifter, dict(info, revision="", datum="", projektskede="",
                                                     kommentar_projektering="", kommentar_berakning=""))
            g._project_action("open_case", dict(state_file=str(fil), key="PF01"))
            self.assertEqual(g.inputs["a_p"], 25)
            self.assertEqual(g.projektuppgifter, info)
            self.assertNotIn("Etapp </script>", g._html())
            with self.assertRaisesRegex(ValueError, "datum"):
                g.projektuppgifter = {"datum": "2026-02-31"}
            with self.assertRaisesRegex(ValueError, "projektskede"):
                g.projektuppgifter = {"projektskede": "Ogiltigt"}
            self.assertEqual(g.projektuppgifter, info)
            g._project_action("import_json", {"document": dict(format="palfundament-1",
                                                               titel="Äldre", inputs={"cc": 1500, "N_SLS": 900})})
            self.assertNotIn("N_SLS", g.inputs)
            self.assertFalse(any(g.projektuppgifter.values()))
            self.assertEqual(g.inputs["a_p"], 0)
            g.projektuppgifter = {"kommentar": "Tidigare text"}
            self.assertEqual(g.projektuppgifter["kommentar_projektering"], "Tidigare text")
            self.assertEqual(g.projektuppgifter["kommentar_berakning"], "Tidigare text")

    def test_namngivna_fall(self):
        with tempfile.TemporaryDirectory() as td:
            fil = Path(td)/"Hus A"
            first = Palfundament("PF01", state_file=fil, cc=1300, R_Ed=1200, R_SLS=720)
            self.addCleanup(first.close)
            path = first.spara()
            self.assertEqual(path, fil.with_suffix(".json").resolve())
            other = Palfundament(key="PF02", state_file=fil, cc=1600)
            self.addCleanup(other.close)
            other.spara()
            first.uppdatera(cc=1400)
            stored = Palfundament("PF01", state_file=fil)
            self.addCleanup(stored.close)
            self.assertEqual(stored.inputs["cc"], 1300)
            self.assertEqual(stored.result["check"]["N_Ed"], 2400)
            self.assertEqual(stored.result["check"]["R_Ed"], 1200)
            self.assertNotIn(str(path), stored._html())
            destination = dict(state_file=str(fil), key="PF02")
            self.assertTrue(first._project_action("save", destination)["conflict"])
            self.assertEqual(first.key, "PF01")
            first._project_action("open_case", destination)
            self.assertEqual(first.inputs["cc"], 1600)
            self.assertEqual(first.storage["key"], "PF02")
            first.uppdatera(cc=1700)
            first._project_action("rename_saved_case", dict(destination, new_key="PF03"))
            self.assertEqual(first.key, "PF03")
            self.assertEqual(first.inputs["cc"], 1700)
            self.assertEqual(json.loads(path.read_text())["projects"]["PF03"]["inputs"]["cc"], 1600)
            first._project_action("delete_saved_case", dict(destination, key="PF03", confirmed=True))
            self.assertIsNone(first.storage)
            self.assertEqual(first.inputs["cc"], 1700)
            self.assertEqual(list(json.loads(path.read_text())["projects"]), ["PF01"])

    def test_import_kopplar_loss_efter_validering(self):
        with tempfile.TemporaryDirectory() as td:
            fil = Path(td)/"projekt.json"
            f = Palfundament("PF01", state_file=fil)
            self.addCleanup(f.close)
            f.spara()
            before = fil.read_bytes()
            with self.assertRaises(ValueError):
                f._project_action("import_json", {"document": dict(f._document(), inputs={"cc": -1})})
            self.assertEqual(f.key, "PF01")
            f._project_action("import_json", {"document": dict(f._document(), inputs={"cc": 1550, "c_top": 40})})
            self.assertIsNone(f.storage)
            self.assertNotIn("c_top", f.inputs)
            self.assertEqual(f.result["actual_cc"], 1550)
            with self.assertRaises(ValueError):
                f.spara()
            self.assertEqual(fil.read_bytes(), before)

    def test_panel_vald_pale(self):
        f = Palfundament(lika_laster="nej", R_Ed_1=750, R_Ed_2=950, R_SLS_1=670,
                         R_SLS_2=520, N_Ed=1300, korg="nej", sammanhallning="ja")
        self.addCleanup(f.close)
        panel = f.panel("P1")
        self.addCleanup(panel.widget.close)
        values = {p["namn"]: p["value"] for p in panel.calculate()["indata"]["items"]}
        self.assertEqual(values["R_Ed"], 750)
        self.assertAlmostEqual(values["C_Ed"], -f.result["members"][0]["uls"])
        self.assertAlmostEqual(values["T_Ed"], f.result["check"]["T_Ed"])
        self.assertEqual(values["N_Ed"], 1300)

    def test_panel(self):
        f = Palfundament(typ="vagg", b_x=300, lager=2, delta=80, paltyp="stal", h_ing=130, a_pl=270)
        self.addCleanup(f.close)
        panel = f.panel("P2")
        self.addCleanup(panel.widget.close)
        self.assertEqual(panel.calculate()["slutresultat"], f.details["slutresultat"])
        self.assertEqual(panel._field_widgets["d"].value, f.result["d"])
