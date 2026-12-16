"""Panelpresentation för pålfundament. Ändrar inte beräkningens fältordning."""

from html import escape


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
    "theta": "Lutning mot horisontalplan", "theta_min": "Minsta vinkel mot dragband",
    "C_Ed": "Diagonalens tryckkraft", "tvardrag": "Spänningstillstånd",
    "A_str": "Styrande area i strävan", "A_str_h": "Styrande area i strävan",
    "T_SLS": "Dragkraft SLS", "n": "Stänger per lager", "lager": "Antal lager",
    "s": "Centrumavstånd", "d": "Effektiv höjd", "bredd": "Verksam bredd",
    "b_tot": "Total snittbredd", "sigma_s_lim": "Stålspänning vid uppsprickning",
}

_FIGURER = {
    "Undre nod och diagonal": ("undre", ["a_0", "u", "theta", "nodtyp"]),
    "Övre nod och horisontell sträva": ("ovre", ["t", "b_eff"]),
    "Dragband i vald riktning": ("plan", ["n", "s", "phi", "lager", "bredd", "b_sprick"]),
    "Sprickbredd i rektangulärt böjsnitt": ("snitt", ["n", "s", "phi", "lager", "b", "h", "c", "d"]),
}
_SAMMANFATTNING = {
    "Material": ["betong", "stal"],
    "Undre nod och diagonal": ["nodtyp", "a_0", "R_Ed"],
    "Övre nod och horisontell sträva": ["t", "b_eff", "C_h"],
    "Dragband i vald riktning": ["n", "phi", "T_Ed"],
    "Sprickbredd i rektangulärt böjsnitt": ["b", "h", "w_max"],
    "Minimiarmering i hela snittet": ["b_tot", "sigma_s_lim"],
}


def _panel_falt(f):
    if f["type"] == "bool":
        return dict(f, span=3)
    symbol = f'<span class="pf-symbol">{f["symbol"]}</span>'
    if f["unit"]:
        symbol += f'<span class="pf-unit">{escape(f["unit"])}</span>'
    if f["name"] == "betong":
        symbol = _STIL + symbol
    falt = dict(f, symbol=symbol, display_label=_KORT.get(f["name"], f["label"]))
    if f["name"] in ("tvardrag", "tvardrag_h"):
        falt["options"] = [dict(o, label="Med tvärdrag (6.56)") if o["value"] == "med" else o
                           for o in f["options"]]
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
