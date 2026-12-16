"""Interaktiv projektering av tvåpålsfundament i Jupyter."""

import json
from pathlib import Path

import anywidget
import traitlets

from ..betong.palfundament.projektering import GRUPPER, STANDARD, projektera_tvapal


_ASSETS = Path(__file__).with_name("palfundament_assets")


def _asset(name):
    return (_ASSETS / name).read_text(encoding="utf-8")


class Palfundament(anywidget.AnyWidget):
    """Projektera ett symmetriskt tvåpålsfundament med en centrerad pelare eller vägg.

    Använd fund = Palfundament(cc=1500, alpha_target=58) och visa fund.
    fund.details innehåller beräkningen. Alla längder i mm, krafter i kN.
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
            self.details = projektera_tvapal(change["new"])
        except (ValueError, ArithmeticError) as err:
            self.result = {"error": str(err)}
        else:
            self.result = {**self.details["modell"], "checks": self.details["slutresultat"]["table"]["rows"]}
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
            raise ValueError(self.result["error"])
        panel = Panel(Palfundament_kontroll, key=f"{self.titel} {pale}")
        values = self.result["check"].copy()
        for key in ("theta", "theta_min"):
            values[key] = str(values[key])
        panel._apply_values(values)
        return panel

    def _project(self):
        if self.details is None:
            raise ValueError(self.result["error"])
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
