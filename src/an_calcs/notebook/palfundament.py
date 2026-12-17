"""Interaktiv projektering av tvåpålsfundament i Jupyter."""

import json
from copy import deepcopy
from functools import wraps
from pathlib import Path

import anywidget
import traitlets

from ..betong.palfundament.projektering import GRUPPER, STANDARD, foresla_antal, projektera_tvapal


_ASSETS = Path(__file__).with_name("palfundament_assets")


def _asset(name):
    return (_ASSETS / name).read_text(encoding="utf-8")


class Palfundament(anywidget.AnyWidget):
    """Projektera ett symmetriskt tvåpålsfundament med en centrerad pelare eller vägg.

    Använd fund = Palfundament(cc=1500, alpha_target=58) och visa fund.
    Lås t.ex. bredden med fund.uppdatera(B=800), återgå med fund.uppdatera(B=None).
    fund.details innehåller beräkningen. Längder i mm utom pallangd i m, krafter i kN.
    Välj paltyp="stal", profil="RR220", t_p=10, a_pl=300, t_pl=30 för stålrör.
    Spara med fund.spara("PF01.json"), öppna med Palfundament.oppna("PF01.json").
    """

    _esm = "\n".join(_asset(f) for f in ("vendor.js", "scene.js", "widget.js"))
    _css = _asset("widget.css")
    schema = traitlets.Dict().tag(sync=True)
    inputs = traitlets.Dict().tag(sync=True)
    result = traitlets.Dict().tag(sync=True)
    response = traitlets.Int().tag(sync=True)
    titel = traitlets.Unicode("PF01").tag(sync=True)

    def __init__(self, *, titel="PF01", **indata):
        super().__init__(titel=titel, schema=GRUPPER)
        self.on_msg(self._message)
        self.inputs = {**STANDARD, **indata}

    @traitlets.observe("inputs")
    def _calculate(self, change):
        self.details = None
        try:
            details = projektera_tvapal(change["new"], forhandsvisa=True)
        except (ValueError, ArithmeticError) as err:
            self.result = {"error": str(err)}
        else:
            if "warning" in details["modell"]:
                self.result = details["modell"]
            else:
                self.details = details
                numbers = {p["namn"]: p["value"] for key in ("indata", "delresultat", "slutresultat")
                           for p in details[key]["items"] if isinstance(p["value"], (int, float))}
                self.result = dict(details["modell"], numbers=numbers,
                                   checks=details["slutresultat"]["table"]["rows"])
        # Dolda fält eller två lika felmeddelanden kan ge oförändrat resultat.
        self.response += 1

    def uppdatera(self, **indata):
        """Ersätt ett eller flera fält och räkna om."""
        if set(indata) - STANDARD.keys():
            raise ValueError("Okända indata.")
        self.inputs = {**self.inputs, **indata}

    def panel(self, pale="P1"):
        """Öppna en fristående kopia av nodkontrollen i an-print."""
        from an_print import Panel
        from ..betong.palfundament import Palfundament_kontroll

        if pale not in ("P1", "P2"):
            raise ValueError("Välj P1 eller P2.")
        if self.details is None:
            raise ValueError(self.result.get("error") or self.result["warning"])
        values = self.result["check"].copy()
        # Egen låst ingjutningsnivå för kopian, utan att ändra fristående paneler.
        @wraps(Palfundament_kontroll)
        def kontroll(px):
            return Palfundament_kontroll(px)

        kontroll.panel_schema = deepcopy(Palfundament_kontroll.panel_schema)
        fields = {f["name"]: f for f in kontroll.panel_schema["fields"]}
        fields["c"]["default"] = values["c"]
        fields["d"]["computed"]["fields"].append("c")
        panel = Panel(kontroll, key=f"{self.titel} {pale}")
        for key in ("theta", "theta_min"):
            values[key] = str(values[key])
        panel._apply_values(values)
        return panel

    def _project(self):
        if self.details is None:
            raise ValueError(self.result.get("error") or self.result["warning"])
        return dict(format="palfundament-1", titel=self.titel, inputs=self.inputs)

    def spara(self, fil):
        """Spara projektets indata i en portabel JSON-fil."""
        Path(fil).write_text(json.dumps(self._project(), ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def oppna(cls, fil):
        """Återställ projektet och beräkna om från sparade indata."""
        data = json.loads(Path(fil).read_text(encoding="utf-8"))
        if data.get("format") != "palfundament-1":
            raise ValueError("Okänt projektformat.")
        return cls(titel=data["titel"], **data["inputs"])

    def _html(self):
        data = dict(self._project(), schema=self.schema, result=self.result)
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

    def _message(self, widget, message, buffers):
        if message.get("action") == "html" and self.details is not None:
            self.send({"html": self._html()})
        elif message.get("action") == "foresla":
            try:
                suggestion = foresla_antal(self.inputs)
            except (ValueError, ArithmeticError) as err:
                suggestion = {"error": str(err)}
            self.send({"suggestion": suggestion, "request": message["request"]})
