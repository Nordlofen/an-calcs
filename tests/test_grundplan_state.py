import ast
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(SOURCE))
HAS_NOTEBOOK = all(importlib.util.find_spec(name) for name in ("anywidget", "PIL", "pypdfium2"))
if HAS_NOTEBOOK:
    from PIL import Image
    from an_calcs.notebook import Grundplan, Palfundament


@unittest.skipUnless(HAS_NOTEBOOK, "Installera an-calcs[notebook] för notebooktesterna.")
class TestGrundplanState(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = Path(self.tmp.name).resolve()
        self.drawing = self.folder / "plan.png"
        self.store = self.folder / "projects.json"
        Image.new("RGB", (800, 600), "white").save(self.drawing)

    def plan(self, *args, **kwargs):
        plan = Grundplan(*args, **kwargs)
        self.addCleanup(plan.close)
        return plan

    def command(self, plan, **message):
        with patch.object(plan, "send") as send:
            plan._on_message(None, message, [])
            return send.call_args.args[0]

    def test_shared_project_keeps_cases_separate_in_both_save_orders(self):
        for first in ("grundplan", "palfundament"):
            with self.subTest(first=first):
                path = self.folder / (first + ".json")
                target = dict(key="A", state_file=str(path))
                plan = self.plan(self.drawing, **target)
                plan.lagg_till(.2, .3, littera="VS1")
                fund = Palfundament(**target, n_p=4, cc=1300)
                self.addCleanup(fund.close)
                owner, other = (plan, fund) if first == "grundplan" else (fund, plan)
                owner.spara()
                before = path.read_bytes()
                def keys(view):
                    return next(c["keys"] for c in view._save_choices() if c["path"] == str(path))

                self.assertEqual(keys(other), [])
                self.assertEqual(path.read_bytes(), before)
                self.assertTrue(other._save_as(**target))
                self.assertEqual(json.loads(path.read_bytes())["projects"], json.loads(before)["projects"])
                plan.titel = "Hus A"
                plan.spara()
                fund.uppdatera(cc=1400)
                fund.spara()
                restored = self.plan(**target)
                self.assertEqual(restored.titel, "Hus A")
                self.assertEqual(restored.taggar, plan.taggar)
                opened = Palfundament()
                self.addCleanup(opened.close)
                self.assertTrue(opened._project_action("save", target)["conflict"])
                opened._project_action("open_case", target)
                self.assertEqual(opened.inputs["cc"], 1400)
                opened._project_action("rename_saved_case", dict(target, new_key="B"))
                self.assertEqual(keys(plan), ["A"])
                self.assertEqual(keys(opened), ["B"])
                self.assertTrue(self.command(plan, action="delete_saved_case", **target, confirmed=True)["ok"])
                saved = Palfundament("B", state_file=path)
                self.addCleanup(saved.close)
                self.assertEqual(saved.inputs, fund.inputs)
                self.assertEqual(keys(self.plan(**target)), [])
                self.assertEqual(json.loads(path.read_bytes())["format"], owner._STATE_FORMAT)

    def test_shared_project_rejects_portable_overwrite_and_invalid_sections(self):
        plan = self.plan(self.drawing, key="Plan", state_file=self.store)
        plan.spara()
        fund = Palfundament("PF01", state_file=self.store)
        self.addCleanup(fund.close)
        before = self.store.read_bytes()
        with self.assertRaisesRegex(ValueError, "export"):
            fund.spara(self.store)
        with patch.object(Path, "replace", side_effect=OSError("Skrivfel")):
            with self.assertRaises(OSError):
                fund.spara()
        self.assertEqual(self.store.read_bytes(), before)
        for changes in (dict(palfundament_projects=[]), dict(version=2), dict(format="okänd")):
            invalid = json.dumps(dict(json.loads(before), **changes)).encode()
            self.store.write_bytes(invalid)
            with self.assertRaises(ValueError):
                fund.spara()
            self.assertEqual(self.store.read_bytes(), invalid)

    def test_first_ui_save_binds_destination_and_generates_pasteable_arguments(self):
        plan = self.plan(self.drawing)
        ident = plan.lagg_till(.2, .3, littera="VS1")
        plan.berakna(ident)
        key = "Fall '1' \\ ÅÄÖ"
        filename = "Projekt 'A'.json"
        with patch("os.getcwd", return_value=str(self.folder)):
            reply = self.command(plan, action="save", key=key, state_file=filename)
            self.assertTrue(reply["ok"])
            self.assertEqual(plan.state_file, self.folder / filename)
            args = {item.arg: ast.literal_eval(item.value) for item in
                    ast.parse("Grundplan(" + reply["storage"]["arguments"] + ")", mode="eval").body.keywords}
            self.assertEqual(args, {"key": key, "state_file": filename})
            restored = self.plan(**args)
        self.assertEqual(restored.taggar, plan.taggar)
        self.assertEqual(plan.key, key)
        self.assertNotIn("download", reply)

    def test_ui_destination_validation_and_write_failure_do_not_change_binding(self):
        plan = self.plan(self.drawing, key="Original", state_file=self.store)
        plan.spara()
        before = self.store.read_bytes()
        for payload in ({"key": "", "state_file": "new.json"}, {"key": "Ny", "state_file": ""},
                        {"key": "Ny"}, {"state_file": "new.json"}, {"key": "Ny", "state_file": "x.pdf"}):
            reply = self.command(plan, action="save", **payload)
            self.assertFalse(reply["ok"])
        destination = self.folder / "new.json"
        with patch.object(Path, "replace", side_effect=OSError("Skrivfel")):
            reply = self.command(plan, action="save", key="Ny", state_file=str(destination))
        self.assertFalse(reply["ok"])
        self.assertEqual((plan.key, plan.state_file), ("Original", self.store))
        self.assertEqual(self.store.read_bytes(), before)
        self.assertFalse(destination.exists())

    def test_project_name_without_extension_saves_and_reopens_the_same_json_file(self):
        name = "26017 - Norrbodahöjden"
        filename = name + ".json"
        plan = self.plan(self.drawing)
        ident = plan.lagg_till(.2, .3, littera="VS1")
        plan.berakna(ident)
        with patch("os.getcwd", return_value=str(self.folder)):
            reply = self.command(plan, action="save", key="Hus1", state_file="  " + name + "  ")
            self.assertTrue(reply["ok"])
            self.assertEqual(plan.state_file, self.folder / filename)
            self.assertTrue(plan.state_file.exists())
            self.assertFalse((self.folder / name).exists())
            self.assertEqual(reply["storage"]["arguments"], f"state_file={filename!r}, key='Hus1'")
            restored = self.plan(key="Hus1", state_file=name)
            self.assertEqual(restored.taggar, plan.taggar)
            reply = self.command(plan, action="save", key="Hus1", state_file=filename)
            self.assertTrue(reply["ok"])
            self.assertEqual(plan.state_file.name, filename, "An explicit .json is never duplicated")
            another = self.plan(self.drawing)
            previous = plan.state_file.read_bytes()
            reply = self.command(another, action="save", key="Hus1", state_file=name)
            self.assertTrue(reply["conflict"], "The normalized name still protects existing projects")
            self.assertEqual(plan.state_file.read_bytes(), previous)

    def test_ui_existing_destination_requires_confirmation_and_preserves_other_keys(self):
        old = self.plan(self.drawing, key="A", state_file=self.store)
        old.titel = "Tidigare A"
        old.spara()
        other = self.plan(self.drawing, key="B", state_file=self.store)
        other.titel = "Behåll B"
        other.spara()
        new = self.plan(self.drawing)
        new.titel = "Nytt A"
        before = self.store.read_bytes()
        reply = self.command(new, action="save", key="A", state_file=str(self.store))
        self.assertTrue(reply["conflict"])
        self.assertFalse(reply["ok"])
        self.assertIsNone(new.key)
        self.assertEqual(self.store.read_bytes(), before)
        reply = self.command(new, action="save", key="A", state_file=str(self.store), overwrite=True)
        self.assertTrue(reply["ok"])
        projects = json.loads(self.store.read_text())["projects"]
        self.assertEqual(projects["A"]["title"], "Nytt A")
        self.assertEqual(projects["B"]["title"], "Behåll B")
        new.titel = "Ändra samma projekt"
        reply = self.command(new, action="save", key="A", state_file=str(self.store))
        self.assertTrue(reply["ok"], "Normal save to the current destination needs no collision confirmation")

    def test_save_choices_include_known_file_and_local_projects_only(self):
        known = self.plan(self.drawing, key="B", state_file=self.store)
        known.spara()
        self.plan(self.drawing, key="A", state_file=self.store).spara()
        nearby = self.folder / "nearby"
        nearby.mkdir()
        (nearby / "unrelated.json").write_text('{"unrelated":true}')
        (nearby / "corrupt.json").write_text("invalid JSON")
        self.plan(self.drawing, key="C", state_file=nearby / "hus_c.json").spara()
        with patch("os.getcwd", return_value=str(nearby)):
            reply = self.command(known, action="save_choices")
        self.assertTrue(reply["ok"])
        by_file = {item["state_file"]: item for item in reply["choices"]}
        self.assertEqual(set(by_file), {str(self.store), "hus_c.json"})
        self.assertEqual(by_file[str(self.store)]["keys"], ["A", "B"])
        self.assertEqual(by_file["hus_c.json"]["keys"], ["C"])
        self.assertNotIn("projects", by_file["hus_c.json"], "Choice metadata omits drawings and calculation inputs")

    def test_delete_open_case_preserves_working_document_and_history_but_unbinds_storage(self):
        plan = self.plan(self.drawing, key="Hus A", state_file=self.store)
        ident = plan.lagg_till(.2, .3, littera="VS.1")
        plan.spara()
        other = self.plan(self.drawing, key="Hus B", state_file=self.store)
        other.titel = "Behåll B"
        other.spara()
        saved_b = json.loads(self.store.read_text())["projects"]["Hus B"]
        self.command(plan, action="update", id=ident, values={"F_vy": 120})
        before, history = plan._document(), plan.state["history"]
        with patch("os.getcwd", return_value=str(self.folder)):
            reply = self.command(plan, action="delete_saved_case", key="Hus A",
                                 state_file="projects", confirmed=True)
        self.assertTrue(reply["ok"])
        self.assertTrue(reply["detached"])
        self.assertEqual(reply["keys"], ["Hus B"])
        self.assertIsNone(reply["storage"])
        self.assertEqual(json.loads(self.store.read_text())["projects"], {"Hus B": saved_b})
        self.assertEqual(plan._document(), before, "Unsaved edits and drawing remain in the working view")
        self.assertEqual(plan.state["history"], history)
        self.assertEqual((plan.key, plan.state_file, plan._state_file_argument), (None, None, None))
        self.assertIsNone(plan.state["storage"])
        plan.angra()
        self.assertIsNone(plan.key, "Working-view Undo must not restore a deleted storage binding")
        plan.gor_om()
        self.assertEqual(plan._document(), before)
        with self.assertRaisesRegex(ValueError, "key"):
            plan.spara()
        self.assertEqual(set(json.loads(self.store.read_text())["projects"]), {"Hus B"})

    def test_deleting_another_case_or_same_key_in_another_file_keeps_current_binding(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        self.plan(self.drawing, key="B", state_file=self.store).spara()
        alternate = self.folder / "alternate.json"
        self.plan(self.drawing, key="A", state_file=alternate).spara()
        before = plan._document()
        for key, path in (("B", self.store), ("A", alternate)):
            reply = self.command(plan, action="delete_saved_case", key=key,
                                 state_file=str(path), confirmed=True)
            self.assertTrue(reply["ok"])
            self.assertFalse(reply["detached"])
            self.assertEqual(reply["storage"]["key"], "A")
            self.assertEqual((plan.key, plan.state_file), ("A", self.store))
            self.assertEqual(plan._document(), before)
        self.assertEqual(set(json.loads(self.store.read_text())["projects"]), {"A"})
        self.assertEqual(json.loads(alternate.read_text())["projects"], {})

    def test_last_case_leaves_valid_empty_file_and_working_view_can_save_under_new_key(self):
        key = "Fall '1' \\ ÅÄÖ"
        plan = self.plan(self.drawing, key=key, state_file=self.store)
        ident = plan.lagg_till(.2, .3)
        plan.spara()
        reply = self.command(plan, action="delete_saved_case", key=key,
                             state_file=str(self.store), confirmed=True)
        self.assertTrue(reply["ok"])
        self.assertEqual(reply["keys"], [])
        self.assertTrue(self.store.exists())
        self.assertEqual(json.loads(self.store.read_text())["projects"], {})
        reply = self.command(plan, action="save", key="Nytt fall", state_file=str(self.store))
        self.assertTrue(reply["ok"])
        self.assertEqual(set(json.loads(self.store.read_text())["projects"]), {"Nytt fall"})
        self.assertEqual(self.plan(key="Nytt fall", state_file=self.store).taggar[0]["id"], ident)

    def test_delete_requires_confirmation_and_existing_valid_destination(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        before = self.store.read_bytes()
        for confirmation in (None, False, 1, "true"):
            reply = self.command(plan, action="delete_saved_case", key="A",
                                 state_file=str(self.store), confirmed=confirmation)
            self.assertFalse(reply["ok"])
            self.assertEqual(self.store.read_bytes(), before)
        missing = self.folder / "missing.json"
        for payload in ({"key": "Absent", "state_file": str(self.store)},
                        {"key": "A", "state_file": str(missing)},
                        {"key": None, "state_file": str(self.store)},
                        {"key": "", "state_file": str(self.store)}, {"key": "A"}):
            reply = self.command(plan, action="delete_saved_case", confirmed=True, **payload)
            self.assertFalse(reply["ok"])
            self.assertEqual(self.store.read_bytes(), before)
            self.assertEqual((plan.key, plan.state_file), ("A", self.store))
        self.assertFalse(missing.exists())
        self.store.write_text("invalid JSON")
        reply = self.command(plan, action="delete_saved_case", key="A", state_file=str(self.store), confirmed=True)
        self.assertFalse(reply["ok"])
        self.assertEqual(self.store.read_text(), "invalid JSON")
        self.assertEqual((plan.key, plan.state_file), ("A", self.store))

    def test_failed_delete_write_preserves_file_binding_and_working_document(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        before = self.store.read_bytes(), plan._document(), plan.state
        with patch.object(Path, "replace", side_effect=OSError("Skrivfel")):
            reply = self.command(plan, action="delete_saved_case", key="A",
                                 state_file=str(self.store), confirmed=True)
        self.assertFalse(reply["ok"])
        self.assertEqual(reply["error"], "Skrivfel")
        self.assertEqual((self.store.read_bytes(), plan._document(), plan.state), before)
        self.assertEqual((plan.key, plan.state_file), ("A", self.store))
        self.assertEqual(set(self.folder.iterdir()), {self.drawing, self.store})

    def test_rename_open_case_preserves_saved_and_unsaved_documents_and_updates_arguments(self):
        plan = self.plan(self.drawing, key="Hus A", state_file=self.store)
        ident = plan.lagg_till(.2, .3, littera="VS.1")
        plan.spara()
        self.plan(self.drawing, key="Hus B", state_file=self.store).spara()
        saved = json.loads(self.store.read_text())["projects"]
        self.command(plan, action="update", id=ident, values={"F_vy": 120})
        working, history = plan._document(), plan.state["history"]
        new_key = "Hus 'A' \\ ÅÄÖ"
        with patch("os.getcwd", return_value=str(self.folder)):
            reply = self.command(plan, action="rename_saved_case", key="Hus A", state_file="projects",
                                 new_key="  " + new_key + "  ")
        self.assertTrue(reply["ok"])
        self.assertTrue(reply["changed"])
        self.assertTrue(reply["renamed_current"])
        self.assertEqual(json.loads(self.store.read_text())["projects"],
                         {new_key: saved["Hus A"], "Hus B": saved["Hus B"]})
        self.assertEqual(plan._document(), working, "Renaming must not replace unsaved working edits")
        self.assertEqual(plan.state["history"], history)
        self.assertEqual((plan.key, plan.state_file), (new_key, self.store))
        self.assertEqual(plan.state["storage"], reply["storage"])
        args = {item.arg: ast.literal_eval(item.value) for item in
                ast.parse("Grundplan(" + reply["storage"]["arguments"] + ")", mode="eval").body.keywords}
        self.assertEqual(args, {"key": new_key, "state_file": str(self.store)})
        restored = self.plan(**args)
        self.assertEqual(restored._tag(ident)["values"], saved["Hus A"]["tags"][0]["values"])
        plan.angra()
        self.assertEqual(plan.key, new_key, "Working-view Undo keeps the renamed storage binding")
        plan.gor_om()
        self.assertEqual(plan._document(), working)
        plan.spara()
        self.assertEqual(json.loads(self.store.read_text())["projects"][new_key], working)
        self.assertNotIn("Hus A", json.loads(self.store.read_text())["projects"])

    def test_rename_other_case_and_same_key_in_other_file_preserves_current_binding(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        self.plan(self.drawing, key="B", state_file=self.store).spara()
        alternate = self.folder / "alternate.json"
        self.plan(self.drawing, key="A", state_file=alternate).spara()
        before = plan._document()
        for key, path in (("B", self.store), ("A", alternate)):
            saved = json.loads(path.read_text())["projects"][key]
            reply = self.command(plan, action="rename_saved_case", key=key,
                                 state_file=str(path), new_key="Nytt namn")
            self.assertTrue(reply["ok"])
            self.assertFalse(reply["renamed_current"])
            self.assertEqual((plan.key, plan.state_file), ("A", self.store))
            self.assertEqual(reply["storage"]["key"], "A")
            self.assertEqual(plan._document(), before)
            projects = json.loads(path.read_text())["projects"]
            self.assertNotIn(key, projects)
            self.assertEqual(projects["Nytt namn"], saved)

    def test_rename_rejects_duplicates_invalid_names_and_missing_cases_without_writing(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        self.plan(self.drawing, key="B", state_file=self.store).spara()
        before = self.store.read_bytes(), plan._document(), plan.state
        for new_key in ("B", " B ", "", "   ", None, 42, "a" * 201):
            reply = self.command(plan, action="rename_saved_case", key="A",
                                 state_file=str(self.store), new_key=new_key)
            self.assertFalse(reply["ok"])
            self.assertEqual((self.store.read_bytes(), plan._document(), plan.state), before)
        missing = self.folder / "missing.json"
        for payload in ({"key": "Absent", "state_file": str(self.store)},
                        {"key": "A", "state_file": str(missing)},
                        {"key": None, "state_file": str(self.store)},
                        {"key": "A"}):
            reply = self.command(plan, action="rename_saved_case", new_key="Ny", **payload)
            self.assertFalse(reply["ok"])
            self.assertEqual((self.store.read_bytes(), plan._document(), plan.state), before)
        self.assertFalse(missing.exists())
        self.store.write_text("invalid JSON")
        reply = self.command(plan, action="rename_saved_case", key="A", state_file=str(self.store), new_key="Ny")
        self.assertFalse(reply["ok"])
        self.assertEqual(self.store.read_text(), "invalid JSON")
        self.assertEqual((plan.key, plan.state_file), ("A", self.store))

    def test_rename_to_same_name_is_a_noop_and_preserves_relative_storage_argument(self):
        with patch("os.getcwd", return_value=str(self.folder)):
            plan = self.plan(self.drawing, key="A", state_file="projects.json")
            plan.spara()
            before = self.store.read_bytes()
            with patch.object(plan, "_write_json") as write:
                reply = self.command(plan, action="rename_saved_case", key="A", state_file=str(self.store), new_key=" A ")
            self.assertTrue(reply["ok"])
            self.assertFalse(reply["changed"])
            write.assert_not_called()
            self.assertEqual(self.store.read_bytes(), before)
            reply = self.command(plan, action="rename_saved_case", key="A", state_file=str(self.store), new_key="Ny")
        self.assertTrue(reply["ok"])
        self.assertEqual(reply["storage"]["arguments"], "state_file='projects.json', key='Ny'")

    def test_failed_rename_write_preserves_file_binding_and_cleans_temporary_file(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        before = self.store.read_bytes(), plan._document(), plan.state
        with patch.object(Path, "replace", side_effect=OSError("Skrivfel")):
            reply = self.command(plan, action="rename_saved_case", key="A", state_file=str(self.store), new_key="Ny")
        self.assertFalse(reply["ok"])
        self.assertEqual(reply["error"], "Skrivfel")
        self.assertEqual((self.store.read_bytes(), plan._document(), plan.state), before)
        self.assertEqual((plan.key, plan.state_file), ("A", self.store))
        self.assertEqual(set(self.folder.iterdir()), {self.drawing, self.store})

    def test_key_restores_drawing_results_and_metadata_without_original_file(self):
        plan = self.plan(self.drawing, key="Hus A", state_file=self.store)
        ident = plan.lagg_till(.2, .7, littera="VS3", indata={"F_vy": 120})
        plan.berakna(ident)
        plan.titel = "Projekt A"
        plan.underrubrik = "Revision B"
        plan.etikettstorlek = 140
        self.assertFalse(self.store.exists(), "Lagring sker först när Spara används")
        self.assertEqual(plan.spara(), self.store)
        self.drawing.unlink()
        restored = self.plan("Hus A", state_file=self.store)
        self.assertEqual(restored.key, "Hus A")
        self.assertEqual(restored.background, plan.background)
        self.assertEqual(restored.taggar, plan.taggar)
        self.assertEqual(restored.resultat, plan.resultat)
        self.assertEqual((restored.titel, restored.underrubrik, restored.etikettstorlek),
                         ("Projekt A", "Revision B", 140))
        seed = self.plan(self.drawing, key="Hus A", state_file=self.store, titel="Ignorera")
        self.assertEqual(seed.taggar, plan.taggar, "Sparat projekt går före en startritning")

    def test_keys_are_independent_and_saved_only_on_request(self):
        first = self.plan(self.drawing, key="A", state_file=self.store)
        second = self.plan(self.drawing, key="B", state_file=self.store)
        a = first.lagg_till(.1, .2, indata={"F_vy": 100})
        b = second.lagg_till(.5, .6, indata={"F_vy": 200})
        first.spara()
        second.spara()
        previous = self.store.read_bytes()
        first.uppdatera(a, indata={"F_vy": None})
        self.assertEqual(self.store.read_bytes(), previous)
        first.spara()
        restored_a = self.plan("A", state_file=self.store)
        restored_b = self.plan("B", state_file=self.store)
        self.assertIsNone(restored_a._tag(a)["values"]["F_vy"])
        self.assertEqual(restored_b._tag(b)["values"]["F_vy"], 200)
        self.assertEqual(self.plan("C", state_file=self.store).taggar, [], "En ny key är ett eget tomt projekt")
        copy = first.spara(self.folder / "portable.json")
        portable = Grundplan.oppna(copy)
        self.addCleanup(portable.close)
        self.assertIsNone(portable.key)
        self.assertEqual(portable.taggar, restored_a.taggar)
        self.assertEqual(set(json.loads(self.store.read_text())["projects"]), {"A", "B"})

    def test_state_file_configuration_priority_and_legacy_constructor(self):
        with patch.object(Grundplan, "_STATE_FILE", None), patch.object(Grundplan, "STATE_FILENAME", str(self.store)):
            self.assertEqual(self.plan("A").state_file, self.store)
            configured = self.folder / "configured.json"
            Grundplan.configure_state_file(configured)
            self.assertEqual(self.plan("A").state_file, configured)
            self.assertEqual(self.plan("A", state_file=self.store).state_file, self.store)
            Grundplan.configure_state_file(None)
            self.assertEqual(self.plan("A").state_file, self.store)
        legacy = self.plan(str(self.drawing))
        self.assertIsNone(legacy.key)
        self.assertIsNone(legacy.state_file)
        self.assertEqual(legacy.background["name"], "plan.png")
        with self.assertRaisesRegex(ValueError, "key"):
            self.plan(state_file=self.store)
        with self.assertRaisesRegex(ValueError, "tom"):
            self.plan(key=" ")

    def test_fresh_python_process_loads_default_store_near_notebook(self):
        code = """
from pathlib import Path
from an_calcs.notebook import Grundplan
plan = Grundplan(Path('plan.png'), key='grundA')
tag = plan.lagg_till(.2, .3, littera='VS7', indata={'F_vy': 120})
plan.berakna(tag)
plan.spara()
assert plan.state_file == Path('.an_calcs_grundplan_state.json').resolve()
plan.close()
"""
        env = {**os.environ, "PYTHONPATH": str(SOURCE)}
        subprocess.run([sys.executable, "-c", code], cwd=self.folder, env=env, check=True, capture_output=True, text=True)
        self.drawing.unlink()
        code = """
from an_calcs.notebook import Grundplan
plan = Grundplan('grundA')
assert plan.taggar[0]['label'] == 'VS7'
assert plan.taggar[0]['status'] == 'calculated'
assert plan.taggar[0]['values']['F_vy'] == 120
assert plan.background['name'] == 'plan.png'
plan.close()
"""
        subprocess.run([sys.executable, "-c", code], cwd=self.folder, env=env, check=True, capture_output=True, text=True)

    def test_corrupt_store_and_failed_write_preserve_existing_data(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        plan.spara()
        previous = self.store.read_bytes()
        plan.titel = "Ändrad"
        with patch.object(Path, "replace", side_effect=OSError("Skrivfel")):
            with self.assertRaisesRegex(OSError, "Skrivfel"):
                plan.spara()
        self.assertEqual(self.store.read_bytes(), previous)
        self.assertEqual(set(self.folder.iterdir()), {self.drawing, self.store}, "Temporär skrivfil städas bort")
        for invalid in (b"not json", b'{}', b'{"format":"an-calcs-grundplan-state","version":1,"projects":{"A":null}}'):
            self.store.write_bytes(invalid)
            with self.assertRaises(ValueError):
                self.plan("A", state_file=self.store)
            self.assertEqual(self.store.read_bytes(), invalid)
        self.store.write_bytes(b"not json")
        with self.assertRaises(ValueError):
            plan.spara()
        self.assertEqual(self.store.read_bytes(), b"not json")

    def test_ui_saves_locally_and_json_export_stays_portable(self):
        plan = self.plan(self.drawing, key="A", state_file=self.store)
        ident = plan.lagg_till(.2, .3)
        plan.berakna(ident)
        with patch.object(plan, "send") as send:
            plan._on_message(None, {"action": "save", "request": 1}, [])
            reply = send.call_args.args[0]
            self.assertTrue(reply["ok"])
            self.assertEqual(reply["saved_file"], str(self.store))
            self.assertNotIn("download", reply)
            plan._on_message(None, {"action": "export_json", "request": 2}, [])
            reply = send.call_args.args[0]
            self.assertEqual(json.loads(reply["download"])["format"], "an-calcs-grundplan")
            self.assertNotIn("storage", json.loads(reply["download"]))
        self.assertEqual(plan.state["storage"]["path"], str(self.store))
        self.assertNotIn(str(self.store).encode(), plan._html_bytes(), "Resultat-HTML innehåller inga lokala lagringssökvägar")


if __name__ == "__main__":
    unittest.main()
