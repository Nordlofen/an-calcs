"""Interaktiv projektering av pålfundament i Jupyter."""

import json
from copy import deepcopy
from datetime import date
from functools import wraps
from pathlib import Path

import anywidget
import traitlets

from ..betong.palfundament._skisser import rapportfigurer
from ..betong.palfundament.projektering import (
    GRUPPER, STANDARD, foresla_antal, med_standard, projektera_fyrapal, projektera_tvapal, rita_faltpale,
)
from ._project_storage import ProjectStorage, _storage_settings


_ASSETS = Path(__file__).with_name("palfundament_assets")


def _asset(name):
    return (_ASSETS / name).read_text(encoding="utf-8")


_COMMENTS = ("kommentar_projektering", "kommentar_berakning")
_STAGES = ("Programhandling", "Systemhandling", "Bygghandling")
_PROJECT_FIELDS = ("projekt", "projektnr", "projektskede", "berakningsansvarig", "revision", "datum", *_COMMENTS)


def _uppgifter(data, *, defaults=None):
    if not isinstance(data, dict):
        raise ValueError("Ogiltiga projektuppgifter.")
    if "kommentar" in data:  # Older projects and export calls used one shared comment.
        data = data.copy()
        shared = data.pop("kommentar")
        for key in _COMMENTS:
            data.setdefault(key, shared)
    if set(data).difference(_PROJECT_FIELDS):
        raise ValueError("Ogiltiga projektuppgifter.")
    result = dict.fromkeys(_PROJECT_FIELDS, "") if defaults is None else defaults.copy()
    for key, text in data.items():
        limit = 160 if key in _COMMENTS else 80
        if not isinstance(text, str) or len(text) > limit:
            raise ValueError(f"{key}: ange text med högst {limit} tecken.")
        result[key] = text
    if result["projektskede"] and result["projektskede"] not in _STAGES:
        raise ValueError("Välj projektskede: " + ", ".join(_STAGES) + ".")
    if result["datum"]:
        try:
            result["datum"] = date.fromisoformat(result["datum"]).isoformat()
        except ValueError as exc:
            raise ValueError("Ange datum som ÅÅÅÅ-MM-DD.") from exc
    return result


def _unpack(data):
    if (not isinstance(data, dict) or data.get("format") != "palfundament-1"
            or not isinstance(data.get("titel"), str) or not isinstance(data.get("inputs"), dict)
            or "cc" not in data["inputs"]):
        raise ValueError("Ogiltigt projekt för pålfundament.")
    inputs = data["inputs"].copy()
    inputs.setdefault("korg", "nej")  # Äldre projekt har dragband direkt på pålen.
    inputs.setdefault("u", 80)  # Tidigare förval om måttet saknas. Sparat None är Auto.
    inputs.pop("c_top", None)  # Tidigare mått för skänklarnas ändar.
    return data["titel"], inputs, _uppgifter(data.get("projektuppgifter", {}))


def _projekt(inputs):
    if inputs.get("n_p") == 1:
        return rita_faltpale(inputs)
    if inputs.get("n_p") == 4:
        return projektera_fyrapal(inputs)
    return projektera_tvapal(inputs, forhandsvisa=True)


class Palfundament(ProjectStorage, anywidget.AnyWidget):
    """Projektera ett fältpålefundament, tvåpålsfundament eller fyrpålsfundament.

    Palfundament(n_p=1, h=570, t_bot=200) ger enbart ritningsunderlag för en
    centrerad fältpåle. ÖK: phi_nat, s_nat och extra_ok="nej"/"ja"/"x"/"y".

    felslagning="individuell": dx_1, dy_1 osv. i mm, tolerans är valfri radie.
    Korgarmering: korg="ja", phi_k=12 mm, s_k=300 mm (max c/c), n_k=1 nivå.
    Välj liggande byglar separat med sammanhallning="ja" och phi_h i mm.
    lika_laster="nej": R_Ed_1, R_SLS_1 osv. i kN. N_Ed=None summerar pålreaktionerna
    i ULS. Egen last ändrar inte lokala stavkrafter eller LS-residual.
    Stående korgbyglar höjer bärarmeringen men tillgodoräknas inte som dragband.
    a_p=0: fritt mått i mm från ÖK påle/plåt till UK korg eller första bärlager.
    b_sprick_x och b_sprick_y i mm per dragband, None väljer automatisk snittbredd.
    Sprickvidd: varaktighet="lang"/"kort", vidhaftning="god"/"slat", sprickregel="EKS12"/"EC2".
    Palfundament(n_p=4, typ="vagg") ger två parallella tvåpålsfackverk i X.
    Väggen löper längs Y över hela B. Lastfördelning och armering i Y verifieras inte.
    Palfundament(n_p=4) ger en centrerad pelare, separata band och lokal nodjämvikt.
    y_s=None använder medelvärdet av stålnivåerna. Ange y_s i mm för att låsa nivån.
    u=None (förval) ger automatisk undre nodhöjd: dubbla avståndet från ÖK
    påle/plåt till fackverksnoden. Ett tal anger eget mått i mm.
    Nodareorna är modellantaganden, inte en verifiering av hela den rumsliga noden.
    Använd fund = Palfundament(cc=1500, alpha_target=58) och visa fund.
    Lås t.ex. bredden med fund.uppdatera(B=800), återgå med fund.uppdatera(B=None).
    fund.details innehåller beräkningen. Längder i mm utom pallangd i m, krafter i kN.
    Välj paltyp="stal", profil="RR220", t_p=10, a_pl=300, t_pl=30 för stålrör.
    Palfundament("PF01", state_file="Hus A") återställer ett fall. Spara med fund.spara().
    Samma state_file kan användas för Grundplan och Pålfundament. Fallnamn är separata.
    Projektuppgifter per fundament: projektuppgifter={"projekt": "Hus A", "berakningsansvarig": "AN"}.
    projektskede: "Programhandling", "Systemhandling" eller "Bygghandling". Tomt ger ingen märkning.
    kommentar_projektering och kommentar_berakning sparas separat i projektuppgifter.
    Tomt datum ger exportdagen. Ange nomenklatur=False för A4 utan beteckningsbilaga.
    PDF: fund.exportera_pdf("PF01.pdf", underlag="bada") för A3 och A4 i samma fil.
    Exportera med fund.spara("PF01.json"), öppna med Palfundament.oppna("PF01.json").
    """

    _esm = "\n".join(_asset(f) for f in (
        "vendor.js", "nodes.js", "scene.js", "projects.js", "report.js", "nomenclature.js", "widget.js"))
    _css = _asset("widget.css")
    schema = traitlets.Dict().tag(sync=True)
    inputs = traitlets.Dict().tag(sync=True)
    result = traitlets.Dict().tag(sync=True)
    calculated_inputs = traitlets.Dict().tag(sync=True)
    response = traitlets.Int().tag(sync=True)
    projektuppgifter = traitlets.Dict().tag(sync=True)
    titel = traitlets.Unicode("PF01").tag(sync=True)
    storage = traitlets.Dict(default_value=None, allow_none=True).tag(sync=True)
    STATE_FILENAME = ".an_calcs_palfundament_state.json"
    _STATE_FORMAT = "an-calcs-palfundament-state"

    @traitlets.validate("projektuppgifter")
    def _validate_project(self, proposal):
        return _uppgifter(proposal["value"])

    def __init__(self, key=None, *, state_file=None, titel="PF01", projektuppgifter=None, **indata):
        self._init_storage(key, state_file)
        if self.key is not None:
            projects = self._projects(self._read_state_file())
            if self.key in projects:
                titel, indata, projektuppgifter = _unpack(projects[self.key])
            elif projects:
                previous = _uppgifter(next(reversed(projects.values())).get("projektuppgifter", {}))
                shared = {k: previous[k] for k in ("projekt", "projektnr", "berakningsansvarig")}
                projektuppgifter = {**shared, **(projektuppgifter or {})}
        super().__init__(titel=titel, schema=GRUPPER, storage=self._storage(),
                         projektuppgifter=_uppgifter(projektuppgifter or {}))
        self.on_msg(self._message)
        self.inputs = med_standard(indata)

    def _publish(self):
        self.storage = self._storage()

    @traitlets.observe("inputs")
    def _calculate(self, change):
        self.details = None
        try:
            details = _projekt(change["new"])
        except (ValueError, ArithmeticError) as err:
            self.result = {"error": str(err)}
        else:
            if details["modell"].get("four") or details["modell"].get("field"):
                self.details = details
                self.result = details["modell"]
            elif "warning" in details["modell"]:
                self.result = details["modell"]
            else:
                self.details = details
                numbers = {p["namn"]: p["value"] for key in ("indata", "delresultat", "slutresultat")
                           for p in details[key]["items"] if isinstance(p["value"], (int, float))}
                geometry = details["modell"]
                figures = rapportfigurer(geometry, numbers)
                if geometry["individual"]:
                    # Den symmetriska principskissen förutsätter att theta och alfa är lika.
                    figures.pop("Fackverksgeometri", None)
                self.result = dict(geometry, numbers=numbers, figures=figures,
                                   checks=details["slutresultat"]["table"]["rows"])
        # Dolda fält eller två lika felmeddelanden kan ge oförändrat resultat.
        # Koppla även fel och dolda fält till precis den indata som beräknades.
        self.calculated_inputs = change["new"].copy()
        self.response += 1

    def uppdatera(self, **indata):
        """Ersätt ett eller flera fält och räkna om."""
        indata.pop("N_SLS", None)  # Äldre notebook-anrop.
        if set(indata) - STANDARD.keys():
            raise ValueError("Okända indata.")
        self.inputs = med_standard({**self.inputs, **indata})

    def panel(self, pale="P1"):
        """Öppna en fristående kopia av nodkontrollen i an-print."""
        from an_print import Panel
        from ..betong.palfundament import Palfundament_kontroll

        if self.inputs["n_p"] == 1:
            raise ValueError("Fältpålefundament har ingen nodkontroll.")
        if self.inputs["n_p"] == 4:
            raise ValueError("Fristående nodkontroll gäller två pålar. Se fliken Kontroller för fyra pålar.")
        if pale not in ("P1", "P2"):
            raise ValueError("Välj P1 eller P2.")
        if self.details is None:
            raise ValueError(self.result.get("error") or self.result["warning"])
        if self.result.get("transverse"):
            raise ValueError(self.result["transverse"])
        values = self.result["check"].copy()
        i = int(pale[1])-1
        values.update(R_Ed=self.result["loads"]["uls"]["piles"][i],
                      C_Ed=-self.result["members"][i]["uls"], theta=self.result["members"][i]["angle"])
        # Egen låst ingjutningsnivå för kopian, utan att ändra fristående paneler.
        @wraps(Palfundament_kontroll)
        def kontroll(px):
            return Palfundament_kontroll(px)

        kontroll.panel_schema = deepcopy(Palfundament_kontroll.panel_schema)
        fields = {f["name"]: f for f in kontroll.panel_schema["fields"]}
        fields["c"]["default"] = values["c"]
        fields["c"]["help"] = "Ingjutningsdjup plus fritt avstånd och eventuell korgbygels diameter."
        fields["d"]["computed"]["fields"].append("c")
        panel = Panel(kontroll, key=f"{self.titel} {pale}")
        for key in ("theta", "theta_min"):
            values[key] = str(values[key])
        panel._apply_values(values)
        return panel

    def _document(self):
        if self.details is None:
            raise ValueError(self.result.get("error") or self.result["warning"])
        return dict(format="palfundament-1", titel=self.titel, inputs=self.inputs,
                    projektuppgifter=_uppgifter(self.projektuppgifter))

    @classmethod
    def oppna(cls, fil):
        """Öppna ett portabelt fall utan koppling till en lokal projektfil."""
        titel, inputs, info = _unpack(json.loads(Path(fil).read_text(encoding="utf-8")))
        fund = cls(titel=titel, projektuppgifter=info)
        fund.inputs = med_standard(inputs)
        return fund

    def _html(self):
        data = dict(self._document(), schema=self.schema, result=self.result)
        payload = json.dumps(data, allow_nan=False).replace("<", r"\u003c")
        js = self._esm.replace("</script", r"<\/script")
        return ('<!doctype html><html lang="sv"><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width, initial-scale=1">'
                '<title>Pålfundament</title><style>body{margin:0 auto;max-width:1600px}'
                + self._css + '</style><div id="pf-root"></div><script type="module">'
                + js + '\nmount(document.querySelector("#pf-root"),' + payload + ');</script></html>')

    def exportera_html(self, fil):
        """Skriv en fristående resultatvy med låsta indata och interaktiv 3D."""
        Path(fil).write_text(self._html(), encoding="utf-8")

    def _pdf(self, underlag="bada", **meta):
        from .palfundament_pdf import skapa_pdf

        info = self._document()["projektuppgifter"]
        nomenklatur = meta.pop("nomenklatur", True)
        if "handlaggare" in meta:
            meta.setdefault("berakningsansvarig", meta.pop("handlaggare"))
        return skapa_pdf(self.result, self.titel, underlag, _uppgifter(meta, defaults=info), nomenklatur)

    def exportera_pdf(self, fil, underlag="bada", *, nomenklatur=True, **uppgifter):
        """Skriv 'projektering' (A3), 'berakning' (A4) eller 'bada'. Nyckelord ersätter
        projektuppgifter endast för denna export. Fältpålar ger endast A3.
        handlaggare är alias för berakningsansvarig.
        """
        data = self._pdf(underlag, nomenklatur=nomenklatur, **uppgifter)
        Path(fil).write_bytes(data)

    def _project_action(self, action, msg):
        key, filename = msg.get("key"), msg.get("state_file")
        if action == "save_choices":
            return {"choices": self._save_choices()}
        if action == "save":
            if "key" not in msg and "state_file" not in msg:
                self.spara()
            elif not self._save_as(key, filename, overwrite=msg.get("overwrite") is True):
                return {"conflict": True, "error": "Fallet finns redan. Ersätt det sparade fallet?"}
            return {"saved_file": str(self.state_file)}
        if action == "rename_saved_case":
            return self._rename_saved_case(key, filename, msg.get("new_key"))
        if action == "delete_saved_case":
            return self._delete_saved_case(key, filename, confirmed=msg.get("confirmed"))
        if action == "open_case":
            if not isinstance(key, str):
                raise ValueError("Välj ett sparat fall.")
            binding = _storage_settings(key, filename)
            document = self._projects(self._read_state_file(binding[1])).get(binding[0])
        elif action == "import_json":
            binding = (None, None, None)
            document = msg["document"]
        else:
            raise ValueError("Okänt projektkommando.")
        titel, inputs, info = _unpack(document)
        _projekt(inputs)
        self._key, self._state_file, self._state_file_argument = binding
        self.titel = titel
        self.projektuppgifter = info
        self.inputs = med_standard(inputs)
        self._publish()
        return {}

    def _message(self, widget, message, buffers):
        if message.get("action") == "html" and self.details is not None:
            self.send({"html": self._html()})
        elif message.get("action") == "pdf":
            reply = {"pdf_request": message.get("pdf_request")}
            try:
                if message.get("inputs") != self.calculated_inputs or message.get("titel") != self.titel:
                    raise ValueError("Indata har ändrats. Försök igen när beräkningen är klar.")
                data = self._pdf(message["underlag"], **message["meta"])
            except (ImportError, OSError, RuntimeError, ValueError, TypeError, KeyError) as err:
                self.send(dict(reply, error=str(err)))
            else:
                self.send(reply, buffers=[data])
        elif message.get("action") == "foresla":
            try:
                suggestion = foresla_antal(self.inputs)
            except (ValueError, ArithmeticError) as err:
                suggestion = {"error": str(err)}
            self.send({"suggestion": suggestion, "request": message["request"]})
        elif "project_request" in message:
            try:
                reply = self._project_action(message["action"], message)
            except (OSError, ValueError, TypeError, ArithmeticError, KeyError) as err:
                reply = {"error": str(err)}
            self.send(dict(reply, project_request=message["project_request"]))
