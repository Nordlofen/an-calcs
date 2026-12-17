"""Panelpresentation för pålfundament. Ändrar inte beräkningens fältordning."""

from html import escape
from math import isfinite

from ._avstand import minsta_fria


# Som för Betongtvärsnitt: isolera panelens egna regler från andra notebookceller.
_STIL = """
<style>
.pf { padding: 16px 22px; }
.pf .anp-subsections { gap: 0; }
.pf .anp-subsections > .anp-section { padding: 9px 0; }
.pf .anp-subsections > .anp-section:first-child { border: 0; }
.pf .anp-subsections .anp-section-summary { top: 12px; }
.pf .anp-subsections :is(.p-Collapse-header,.jupyter-widget-Collapse-header) { font-weight: 600; }
.pf .anp-figure figcaption:empty { display: none; }
.pf .anp-figure-widget { max-width: 380px; }
.pf .anp-with-figure { gap: 18px; }
.pf .anp-grid:has(> .anp-field .pf-symbol) { align-items: start; row-gap: 3px; }
.pf .anp-field:has(.pf-symbol) {
    display: grid; position: relative; gap: 3px 6px;
    grid-template-columns: minmax(0,1fr) auto;
    grid-template-rows: subgrid; grid-row: span 3;
}
.pf .anp-field:has(.pf-symbol) > :first-child { align-self: end; }
.pf .anp-field:has(.pf-symbol) > :nth-child(2) {
    overflow: visible; align-self: end; z-index: 1; pointer-events: none;
}
.pf .anp-field:has(.pf-symbol) > :nth-child(2) .widget-html-content { overflow: visible; }
.pf .anp-field:has(.pf-symbol) > :nth-child(n+3) { grid-column: 1 / -1; }
.pf .anp-field:has(.pf-symbol) > .anp-input { margin-bottom: 5px; }
.pf .anp-field:has(.pf-symbol) .anp-field-meta { position: relative; font-size: 0; min-height: 0; }
.pf .pf-symbol { font-size: 13px; font-weight: 500; }
.pf .pf-symbol sub { line-height: 0; }
.pf .pf-unit {
    position: absolute; top: calc(100% + 3px); right: 9px; height: 36px;
    display: flex; align-items: center; font-size: 12px; pointer-events: none;
}
.pf .anp-field:has(.pf-unit) input { padding-right: 58px; }
.pf .anp-input select { font-size: 13px; }
.pf .anp-field-help { font-size: 11px; line-height: 1.35; padding-bottom: 6px; }
.pf .anp-field:has(.anp-help-error) input {
    border-color: var(--anp-error); box-shadow: inset 0 0 0 1px var(--anp-error);
    color: var(--anp-error); background: color-mix(in srgb, var(--anp-error) 8%, var(--anp-field));
}
.pf .anp-help-error .anp-field-help { font-weight: 600; }
.pf .anp-field-label { font-size: 13px; }
.pf .anp-field:has(.anp-check) { grid-row: span 1; }
@container (min-width: 801px) {
    .pf .anp-with-figure { grid-template-columns: minmax(0,1fr) minmax(0,2.1fr); }
    .pf .anp-with-figure > .anp-figure-widget {
        border-right: 1px solid var(--anp-line); padding-right: 12px;
    }
}
@container (min-width: 801px) and (max-width: 965px) {
    .pf .anp-with-figure .anp-cols-3 { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@container (max-width: 800px) {
    .pf .anp-with-figure { gap: 8px; }
    .pf .anp-subsections .anp-cols-3 { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@container (max-width: 465px) {
    .pf .anp-subsections .anp-cols-3 { grid-template-columns: minmax(0,1fr); }
}
@media (pointer: coarse) { .pf .pf-unit { height: 44px; } }
</style>
""".replace(".pf ", ".anp-panel:has(.pf-symbol) ")


_KORT = {
    "theta": "Lutning mot horisontalplan", "theta_min": "Minsta vinkel mellan trycksträva och dragband",
    "C_Ed": "Diagonalens tryckkraft",
    "T_SLS": "Dragkraft SLS", "n": "Stänger per lager", "lager": "Antal lager",
    "s": "Horisontellt centrumavstånd", "s_v": "Vertikalt fritt avstånd", "d": "Effektiv höjd",
}

_TIPS = {
    "nodtyp": "I hur många riktningar förankras dragband i noden?\nCCC: ingen. CCT: en. CTT: flera.",
    "u": "Om dragbandet ligger mitt i noden är u dubbla avståndet från påltopp till dragbandets centrum.",
    "theta": "Mät från horisontalplanet till strävan, inte från dragbandet. Vinkeln används för att beräkna diagonalens nodarea.",
    "theta_min": "Rekommenderat 45–70°. Ange minsta vinkeln mot dragband. Vid flera dragband behöver du även kontrollera övriga vinklar separat.",
    "t": "Hela tryckzonens höjd, inte avståndet till nodcentrum.",
    "b_x": "Mått längs den horisontella strävan. För vägg anges väggens tjocklek.",
    "b_y": "Pelarmått tvärs den horisontella strävan. Hela bredden antas verksam i noden.",
    "b_fund": "Väggen antas vila på hela fundamentbredden i y-led. Använd inte dragbandets remsbredd.",
    "T_SLS": "Ange kraften i samma dragband vid brukslast. Den används för sprickbredden.",
    "s": "Ange c/c mellan stänger i samma lager. Fritt avstånd är c/c minus stångdiametern. Minsta fria avstånd enligt EC2 8.2(2) beror på diametern och ballaststorleken under Beräkningsinställningar.",
    "s_v": "Mät lodrätt från stångens ovansida till undersidan av nästa lager, inte centrum till centrum. Samma minsta fria mått som i sidled enligt EC2 8.2(2).",
    "d": "Från fundamentets överkant till tyngdpunkten för alla lager i dragbandet.",
    "bredd": "Modellantagande: antal stänger per lager gånger c/c. Samma b används för neutralaxeln och den effektiva dragzonen.",
}

_FIGURER = {
    "Undre nod och diagonal": ("undre", ["a_0", "u", "theta", "nodtyp"]),
    "Övre nod": ("ovre", ["t", "typ", "b_x", "b_y", "b_fund"]),
    "Dragband i vald riktning": ("plan", ["n", "s", "phi", "lager", "bredd", "b_sprick"]),
    "Sprickbredd i rektangulärt böjsnitt": ("snitt", ["n", "s", "phi", "lager", "bredd", "b_sprick", "h", "c", "d"]),
}
_SAMMANFATTNING = {
    "Material": ["betong", "stal"],
    "Undre nod och diagonal": ["nodtyp", "a_0", "R_Ed"],
    "Övre nod": ["typ", "t", "C_h"],
    "Dragband i vald riktning": ["n", "phi", "T_Ed"],
    "Sprickbredd i rektangulärt böjsnitt": ["bredd", "b_sprick", "h", "w_max"],
}


def _avstand(v):
    """Preliminär kontroll i båda riktningarna, EC2 8.2(2), rekommenderade värden."""
    vertikalt = "s_v" in v
    matt = ("s_v", "fritt avstånd") if vertikalt else ("s", "c/c")
    for key, label in (("phi", "stångdiameter"), ("d_g", "största ballaststorlek"), matt):
        if not isfinite(v[key]) or v[key] <= 0:
            return False, f"Ange ett positivt värde för {label}."
    phi, dg = v["phi"], v["d_g"]
    fritt = minsta_fria(phi, dg)
    cc = fritt + phi
    ok = v[matt[0]] >= (fritt if vertikalt else cc)
    text = (f"Minst {fritt:g} mm fritt (c/c {cc:g} mm)" if vertikalt
            else f"Minst c/c {cc:g} mm ({fritt:g} mm fritt)")
    return ok, ("" if ok else "För tätt. ") + text.replace(".", ",") + "."


def _panel_falt(f):
    if f["type"] == "bool":
        return dict(f, span=3)
    symbol = f'<span class="pf-symbol">{f["symbol"]}</span>'
    if f["unit"]:
        symbol += f'<span class="pf-unit">{escape(f["unit"])}</span>'
    if f["name"] == "betong":
        symbol = _STIL + symbol
    falt = dict(f, symbol=symbol, display_label=_KORT.get(f["name"], f["label"]))
    if f["name"] in ("s", "s_v", "phi", "d_g", "h", "lager"):
        falt["continuous_update"] = True
    if f["name"] == "s_v":
        falt["visible_if"] = {"field": "lager", "not_equals": 1}
    if f["name"] in ("s", "s_v"):
        falt["help"] = "Minsta avstånd beror på stångdiameter och ballaststorlek."
        falt["help_check"] = {"validator": f"{__name__}:_avstand", "fields": [f["name"], "phi", "d_g"]}
    if f["name"] in _TIPS:
        falt["tooltip"] = _TIPS[f["name"]]
    return falt


def sektion(titel, grupp):
    spec = {"title": titel, "fields": [f["name"] for f in grupp],
            "columns": 2 if titel == "Material" else 3,
            "collapsible": True, "collapsed": False, "summary_fields": _SAMMANFATTNING[titel]}
    if titel in _FIGURER:
        namn, falt = _FIGURER[titel]
        spec["figure"] = {"renderer": f"{__package__}._skisser:{namn}", "fields": falt}
        if namn == "ovre":
            spec["figure"]["visible_if"] = {"field": "ovre", "equals": True}
    return spec
