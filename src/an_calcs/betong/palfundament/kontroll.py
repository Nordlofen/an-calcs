"""Lokala kontroller för pålplintar enligt SS-EN 1992-1-1:2005."""

import math
import warnings
from collections.abc import Mapping

from ._avstand import minsta_fria
from ._panel import _panel_falt, sektion


_BETONG = {f"C{f}/{kub}": f for f, kub in (
    (12, 15), (16, 20), (20, 25), (25, 30), (30, 37), (35, 45), (40, 50),
    (45, 55), (50, 60), (55, 67), (60, 75), (70, 85), (80, 95), (90, 105),
)}
_STAL = {"B500A": 500, "B500B": 500, "B500C": 500}
_NODER = {"CCC": 1.0, "CCT": 0.85, "CTT": 0.75}
_T_STANDARD = 150
_INGJUTNING = 100
_FRITT_STANDARD = 25
_OVRE = {"field": "ovre", "equals": True}
_MANUELL = {"field": "bredd", "equals": "manuell"}
_DRAG = {"field": "nodtyp", "in": ["CCT", "CTT"]}


def _effektiv_hojd(v):
    m = v["lager"]
    grupphojd = m * v["phi"] + ((m - 1) * v["s_v"] if m > 1 else 0)
    return v["h"] - v.get("c", _INGJUTNING) - grupphojd / 2


def _falt(namn, label, default, unit="", symbol="", typ="float", **extra):
    return {"name": namn, "type": typ, "label": label, "default": default,
            "unit": unit, "symbol": symbol, **extra}


def _val(namn, label, default, val, **extra):
    return _falt(namn, label, default, typ="choice", options=[
        {"value": k, "label": v} for k, v in val.items()
    ], **extra)


_GRUPPER = {
    "Material": [
        _val("betong", "Betongklass", "C40/50", {k: k for k in _BETONG}),
        _val("stal", "Armeringskvalitet", "B500B", {k: k for k in _STAL}),
    ],
    "Undre nod och diagonal": [
        _val("nodtyp", "Förankring i pålnoden", "", {
            "": "Välj nodtyp", "CCC": "CCC: inga dragband",
            "CCT": "CCT: en riktning", "CTT": "CTT: flera riktningar"}),
        _falt("a_0", "Sida på påle eller platta", 270, "mm", "a<sub>0</sub>"),
        _falt("u", "Undre nodens höjd", 80, "mm", "u"),
        _falt("theta", "Strävans lutning mot horisontalplanet", "", "°", "θ", "text"),
        _falt("theta_min", "Minsta vinkel mellan sträva och dragband i noden", "", "°",
              "α<sub>min</sub>", "text", visible_if=_DRAG),
        _falt("R_Ed", "Pålkraft uppåt", 1200, "kN", "R<sub>Ed</sub>"),
        _falt("C_Ed", "Diagonalens tryckkraft, belopp", 1442.22, "kN", "C<sub>Ed</sub>"),
    ],
    "Övre nod": [
        _falt("ovre", "Kontrollera övre CCC-nod", False, typ="bool"),
        _falt("t", "Övre tryckzonens höjd", _T_STANDARD, "mm", "t"),
        _val("typ", "Pelare eller vägg", "pelare", {"pelare": "Pelare", "vagg": "Vägg"}, visible_if=_OVRE),
        _falt("b_x", "Mått i x-led", 500, "mm", "b<sub>x</sub>", visible_if=_OVRE),
        _falt("b_y", "Pelarmått i y-led", 500, "mm", "b<sub>y</sub>",
              visible_if={"all": [_OVRE, {"field": "typ", "equals": "pelare"}]}),
        _falt("b_fund", "Fundamentbredd", 800, "mm", "b<sub>fund</sub>",
              visible_if={"all": [_OVRE, {"field": "typ", "equals": "vagg"}]}),
        _falt("C_h", "Horisontell tryckkraft", 800, "kN", "C<sub>h</sub>", visible_if=_OVRE),
        _falt("N_Ed", "Vertikal tryckkraft", 2400, "kN", "N<sub>Ed</sub>", visible_if=_OVRE),
    ],
    "Dragband i vald riktning": [
        _falt("T_Ed", "Dragkraft ULS", 800, "kN", "T<sub>Ed</sub>"),
        _falt("T_SLS", "Dragkraft i sprucket snitt, SLS", 560, "kN", "T<sub>SLS</sub>"),
        _falt("phi", "Stångdiameter", 20, "mm", "ϕ"),
        _falt("n", "Antal stänger per lager", 8, "st", "n", "int"),
        _falt("lager", "Antal likadana lager", 1, "st", "m", "int"),
        _falt("s", "Centrumavstånd i breddled", 100, "mm", "s"),
        _falt("s_v", "Fritt avstånd mellan lager", _FRITT_STANDARD, "mm", "s<sub>v</sub>"),
    ],
    "Sprickbredd i rektangulärt böjsnitt": [
        _falt("h", "Fundamenthöjd", 1000, "mm", "h"),
        _falt("d", "Effektiv höjd till stålets tyngdpunkt", 890, "mm", "d",
              computed={"calculator": f"{__name__}:_effektiv_hojd", "fields": ["h", "phi", "lager", "s_v"]}),
        _falt("c", "Täckskikt till yttersta dragjärn", _INGJUTNING, "mm", "c", readonly=True,
              help="Undersidan av första lagret ligger direkt på påltoppen."),
        _falt("w_max", "Tillåten sprickbredd", 0.2, "mm", "w<sub>max</sub>"),
        _val("bredd", "Böjsnittets bredd", "auto",
             {"auto": "b = n × s", "manuell": "Ange manuellt"},
             help="Samma bredd i tryck- och dragzon. Kontrollera att remsan ryms i fundamentet."),
        _falt("b_sprick", "Vald snittbredd", 800, "mm", "b", visible_if=_MANUELL),
    ],
}
_INSTALLNINGAR = [
    _falt("gamma_c", "Partialkoefficient betong", 1.5, "", "γ<sub>C</sub>"),
    _falt("gamma_s", "Partialkoefficient stål", 1.15, "", "γ<sub>S</sub>"),
    _falt("alpha_cc", "Tryckhållfasthetsfaktor", 1.0, "", "α<sub>cc</sub>"),
    _val("vidhaftning", "Vidhäftning", "god", {"god": "God", "slat": "Slät stång"}),
    _val("varaktighet", "Lastvaraktighet", "lang", {"lang": "Långtid", "kort": "Korttid"}),
    _val("sprickregel", "Sprickavstånd (7.11)", "EKS12",
         {"EKS12": "EKS 12: 7ϕ", "EC2": "EC2 rekommenderat: 3,4c"}),
    _falt("d_g", "Största ballaststorlek", 16, "mm", "d<sub>g</sub>"),
]
_FALT = [f for grupp in _GRUPPER.values() for f in grupp] + _INSTALLNINGAR
_PX_UTAN_LAGERAVSTAND = [f["name"] for f in _FALT if f["name"] != "s_v"]
_PX = [*_PX_UTAN_LAGERAVSTAND, "s_v"]
_ALDRE_AREOR = {"tvardrag": "A_str", "tvardrag_h": "A_str_h"}
_MINIMI = ["b_tot", "A_s_extra", "sigma_s_lim"]
# Tidigare angavs nodarea och strävbredd i stället för sidmått.
_PX_UTAN_BALLAST = _PX[:_PX.index("d_g")]
_PX_MED_AREA = [*_PX[:_PX.index("typ")], "b_eff", "C_h", "A_0", "N_Ed", "tvardrag_h",
                *_PX_UTAN_BALLAST[_PX.index("T_Ed"):]]
_PX_MED_DIAGONAL = _PX_MED_AREA.copy()
_PX_MED_DIAGONAL.insert(_PX_MED_AREA.index("ovre"), "tvardrag")
_PX_MED_MINIMI = _PX_MED_DIAGONAL.copy()
_PX_MED_MINIMI.insert(_PX_MED_MINIMI.index("h"), "b")
_i = _PX_MED_MINIMI.index("gamma_c")
_PX_MED_MINIMI[_i:_i] = _MINIMI
_ALDRE_PX = []
for _namn in _PX_MED_MINIMI:
    _ALDRE_PX.append(_namn)
    if _namn in _ALDRE_AREOR:
        _ALDRE_PX.append(_ALDRE_AREOR[_namn])
_STANDARD = {f["name"]: f["default"] for f in _INSTALLNINGAR}
_STANDARD.update(ovre=False, typ="pelare", bredd="auto", lager=1)


def _aldre_nod(px):
    """Bevara båda tryckytorna som en ekvivalent rektangel i äldre fall."""
    if "A_0" not in px and "b_eff" not in px:
        return px
    px = dict(px)
    area, bredd = px.pop("A_0", None), px.pop("b_eff", None)
    if "b_x" in px or "b_y" in px or "b_fund" in px or px.get("typ", "pelare") != "pelare":
        raise ValueError("Ange sidmått utan de äldre fälten A_0 och b_eff.")
    try:
        by = float(str(bredd).replace(",", "."))
        bx = float(str(area).replace(",", ".")) / by
        if not (0 < bx < math.inf and 0 < by < math.inf):
            raise ValueError
    except (ValueError, ZeroDivisionError):
        # Låt ofullständiga äldre fall öppnas för rättning i panelen.
        bx = by = 0
    return dict(px, typ="pelare", b_x=bx, b_y=by)


def _indata(px):
    if isinstance(px, (list, tuple)):
        for tidigare in (_PX_MED_AREA, _PX_MED_DIAGONAL, _PX_UTAN_BALLAST, _PX_UTAN_LAGERAVSTAND,
                         _PX_MED_MINIMI, _ALDRE_PX):
            if len(px) == len(tidigare):
                # Samma längd: äldre listor har tvardrag före kryssrutan ovre.
                if tidigare is _PX_MED_DIAGONAL and isinstance(px[_PX.index("ovre")], bool):
                    continue
                px = dict(zip(tidigare, px))
                break
    if isinstance(px, Mapping):
        px = _aldre_nod(px)
        if any(k in px for k in ["b", *_MINIMI]):
            warnings.warn("Äldre b och minimifält ignoreras. Gemensam remsbredd används i böjsnittet. "
                          "Minimiarmering kontrolleras separat.",
                          UserWarning, stacklevel=3)
            px = {k: v for k, v in px.items() if k not in _MINIMI and k != "b"}
        tidigare_falt = {*_ALDRE_AREOR, *_ALDRE_AREOR.values()}
        if tidigare_falt.intersection(px):
            warnings.warn("Äldre tvardrag, tvardrag_h, A_str och A_str_h ignoreras. "
                          "Endast nodtryck kontrolleras för strävorna.",
                          UserWarning, stacklevel=3)
            px = {k: v for k, v in px.items() if k not in tidigare_falt}
        if okanda := set(px).difference(_PX):
            raise ValueError(f"Okända indata: {okanda}.")
        v = {**_STANDARD, **px}
        if not v["ovre"]:
            v.setdefault("t", _T_STANDARD)
    elif isinstance(px, (list, tuple)) and len(px) == len(_PX):
        v = dict(zip(_PX, px))
    else:
        raise ValueError("Ange en dictionary eller hela listan enligt panel_schema['px'].")

    # Äldre direkta anrop med manuella snittmått ska gå att reproducera.
    v["auto_d"] = "s_v" in v or "d" not in v
    if v["auto_d"]:
        v.setdefault("s_v", _FRITT_STANDARD)
        v.setdefault("c", _INGJUTNING)
    poster = []
    for f in _FALT:
        key, label = f["name"], f["label"]
        if key == "s_v" and (not v["auto_d"] or v["lager"] == 1):
            v.pop(key, None)
            continue
        if key == "d" and v["auto_d"]:
            continue  # c valideras efter d; beräkna först när hela gruppen är läst.
        villkor = f.get("visible_if", {})
        if villkor and not all(v.get(c["field"]) in c.get("in", [c.get("equals")])
                               for c in villkor.get("all", [villkor])):
            v.pop(key, None)
            continue
        val = v.get(key)
        if f["type"] == "choice":
            options = {o["value"]: o["label"] for o in f["options"]}
            if not isinstance(val, str) or not val or val not in options:
                raise ValueError(f"{label}: välj ett giltigt alternativ.")
            visat = options[val]
        elif f["type"] == "bool":
            if not isinstance(val, bool):
                raise ValueError(f"{label}: ange True eller False.")
            visat = "Ja" if val else "Nej"
        else:
            try:
                if isinstance(val, bool):
                    raise ValueError
                tal = float(val.replace(",", ".") if isinstance(val, str) else val)
            except (TypeError, ValueError, OverflowError) as exc:
                raise ValueError(f"{label} ({key}): ange ett tal.") from exc
            noll = key in ("T_Ed", "T_SLS", "s_v")
            if not math.isfinite(tal) or tal < 0 or (not noll and tal == 0):
                raise ValueError(f"{label} ({key}): ange ett ändligt tal {'≥' if noll else '>'} 0.")
            if f["type"] == "int" and not tal.is_integer():
                raise ValueError(f"{label}: ange ett heltal.")
            visat = v[key] = int(tal) if f["type"] == "int" else tal
        poster.append(_post(key, _SYMBOLER.get(key, label), visat, f["unit"],
                            label if key in _SYMBOLER else ""))

    if v["auto_d"]:
        v["d"] = _effektiv_hojd(v)
        if 2 * v["d"] <= v["h"] - v["c"]:
            raise ValueError("Armeringen ryms inte ovanför påltoppen. Kontrollera h, lager och fritt avstånd.")
    if not 0.8 <= v["alpha_cc"] <= 1 or min(v["gamma_s"], v["gamma_c"]) < 1:
        raise ValueError("Ange 0,8 ≤ αcc ≤ 1 och partialkoefficienter ≥ 1.")
    if v["theta"] > 90 or v.get("theta_min", 0) > 180:
        raise ValueError("Strävans lutning får vara högst 90° och vinkeln mot dragbandet högst 180°.")
    if v["t"] / 2 >= v["d"]:
        raise ValueError("Fackverkshöjden z = d − t/2 måste vara positiv.")
    if v["n"] < 2 or v["s"] <= v["phi"]:
        raise ValueError("Ange minst två stänger per lager med c/c större än stångdiametern.")
    djup = v["h"] - v["d"]
    halva_lagerhojden = v["lager"] * v["phi"] / 2
    if v["lager"] == 1 and not math.isclose(djup, v["c"] + halva_lagerhojden, abs_tol=1e-8):
        raise ValueError("För ett lager ska d = h − c − ϕ/2. Ange c till dragjärnets yta.")
    if v["d"] <= halva_lagerhojden or djup + 1e-8 < v["c"] + halva_lagerhojden:
        raise ValueError("Kontrollera h, d och c: angivna lager ryms inte kring stålets tyngdpunkt.")
    return v, poster


_SYMBOLER = {
    "a_0": "a_0", "u": "u", "theta": r"\theta", "theta_min": r"\alpha_{\min}",
    "R_Ed": "R_{Ed}", "C_Ed": "C_{Ed}", "t": "t",
    "b_x": "b_x", "b_y": "b_y", "b_fund": "b_{fund}", "C_h": "C_h", "N_Ed": "N_{Ed}",
    "T_Ed": "T_{Ed}", "T_SLS": "T_{SLS}", "phi": r"\phi",
    "n": "n", "lager": "m", "s": "s", "s_v": "s_v", "h": "h", "d": "d", "c": "c",
    "w_max": "w_{max}", "b_sprick": "b",
    "gamma_c": r"\gamma_C", "gamma_s": r"\gamma_S", "alpha_cc": r"\alpha_{cc}", "d_g": "d_g",
}


def _post(namn, latex, value, unit, etikett, decimals=None):
    if decimals is None:
        decimals = 0 if isinstance(value, (int, float)) and float(value).is_integer() else 3
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError(f"Ogiltigt numeriskt resultat för {namn}.")
    return {"namn": namn, "latex": latex, "value": value,
            "unit": unit.replace("²", "^2").replace("°", r"^\circ"),
            "etikett": etikett, "decimals": decimals}


def _ekv(latex, etikett):
    return {"latex": latex, "etikett": etikett}


def _kontroll(namn, etikett, last, grans, enhet):
    eta = _post("eta_" + namn, rf"\eta_{{{namn}}}", last / grans, "", etikett)
    eta["jamforelse"] = [last, grans, enhet]
    return [
        eta,
        _post("status_" + namn, etikett, "Uppfyller" if last <= grans else "Uppfyller inte", "", etikett),
    ]


def _nodvinkel(vinkel):
    """Rekommendation för sträva mot dragband, oberoende av EC2:s nodfaktor."""
    low, high = 45, 70
    return dict(minimum=low, maximum=high, ok=low <= vinkel <= high)


def _oversikt(slut, v):
    """En rad per kontroll. Avrunda endast visningen, aldrig kontrollvillkoret."""
    data = {post["namn"]: post["value"] for post in slut}
    rader = []
    latex_rader = []
    symboler = {"ULS": r"A_{s,ULS}", "phi": r"\phi_{\min}", "w": "w_k"}
    for post in slut:
        if "jamforelse" not in post:
            continue
        key = post["namn"].removeprefix("eta_")
        krav, grans, enhet = post["jamforelse"]
        antal = {"MPa": 2, "mm²": 1, "mm": 3}[enhet]
        procent = 100 * post["value"]
        andel = f"{procent:.1f}".replace(".", ",") + " %"
        if procent > 100 and andel == "100,0 %":
            andel = "> 100 %"
        status = data["status_" + key]

        def tal(x):
            text = f"{x:.{antal}f}".replace(".", ",")
            return text.rstrip("0").rstrip(",") if key == "phi" else text

        rader.append([post["etikett"], tal(krav), tal(grans), enhet, andel, status])
        symbol = symboler.get(key, rf"\sigma_{{Ed,{key}}}")
        unit = enhet.replace("²", "^2")
        vanster, hoger = (tal(x).replace(",", "{,}") for x in (krav, grans))
        relation = r"\leq" if krav <= grans else ">"
        if vanster == hoger and krav != grans:
            relation = r"\approx"
        utnyttjande = andel.replace(",", "{,}").replace(" %", r"\,\%")
        latex_rader.append([
            rf"\text{{{post['etikett']}}}",
            rf"{symbol} = {vanster} {relation} {hoger}\,\mathrm{{{unit}}}",
            rf"\eta {'' if utnyttjande.startswith('>') else '='} {utnyttjande}",
            rf"\text{{{status}}}" if krav <= grans else rf"\textbf{{{status}}}",
        ])
    if "status_vinkel" in data:
        angle = v["theta_min"]
        limits = _nodvinkel(angle)
        low, high = limits["minimum"], limits["maximum"]
        name = "Minsta vinkel mellan trycksträva och dragband"
        status = data["status_vinkel"]
        digits = 10 if not limits["ok"] and round(angle, 2) in (low, high) else 2
        text = f"{angle:.{digits}f}".rstrip("0").rstrip(".").replace(".", ",")
        rader.append([name, text, f"{low}–{high}", "°", "", status])
        latex_rader.append([
            r"\text{" + name + "}",
            r"\alpha_{\min} = " + text.replace(",", "{,}") + r"^\circ",
            rf"\text{{Råd: }}{low}^\circ\!-\!{high}^\circ",
            rf"\text{{{status}}}" if limits["ok"] else rf"\textbf{{{status}}}",
        ])
    noter = [
        f"Vald dragbandsarmering: {v['n'] * v['lager']} Ø{v['phi']:g}",
        f"Erforderlig dragbandsarmering (ULS): {data['n_ULS']} Ø{v['phi']:g}",
    ]
    return {"headers": ["Kontroll", "Behov", "Gräns / valt", "Enhet", "Utnyttjande", "Status"],
            "rows": rader, "latex_rows": latex_rader, "notes": noter,
            "highlight": [i for i, rad in enumerate(rader) if rad[-1] in ("Uppfyller inte", "Utanför intervallet")]}


_INDATAGRUPPER = {
    "Material": ("betong", "stal", "gamma_c", "gamma_s", "alpha_cc"),
    "Fackverksgeometri": ("h", "d", "t", "u"),
    "Undre nod": ("nodtyp", "a_0", "theta", "theta_min", "R_Ed", "C_Ed"),
    "Övre nod": ("ovre", "typ", "b_x", "b_y", "b_fund", "C_h", "N_Ed"),
    "Dragbandsarmering (ULS)": ("T_Ed", "phi", "n", "lager", "s", "s_v", "d_g"),
    "Sprickbredd (SLS)": ("T_SLS", "c", "w_max", "bredd", "b_sprick",
                         "vidhaftning", "varaktighet", "sprickregel"),
}


def _gruppera_indata(indata, ovre):
    poster = {post["namn"]: post for post in indata}
    if not ovre:
        del poster["ovre"]
    return [dict(poster[namn], grupp=grupp)
            for grupp, namnlista in _INDATAGRUPPER.items() for namn in namnlista if namn in poster]


def _grupp(rubrik, *listor):
    """Märk delresultat och ekvationer som tillkommit sedan förra gruppen."""
    for poster in listor:
        for post in reversed(poster):
            if "grupp" in post:
                break
            post["grupp"] = rubrik


def _nodtryck(v, fcd, nu, mellan, slut, ekv):
    ac, at = v["t"] / 2, v["u"] / 2
    if v["auto_d"]:
        mellan.append(_post("d", "d", v["d"], "mm", "Effektiv höjd till stålets tyngdpunkt"))
        formel = r"d=h-c-\phi/2" if v["lager"] == 1 else r"d=h-c-\frac{m\cdot\phi+(m-1)\cdot s_v}{2}"
        ekv.append(_ekv(formel, "Dragbandets tyngdpunkt"))
    mellan.extend([
        _post("a_c", "a_c", ac, "mm", "Från överkant fundament till övre nodcentrum"),
        _post("a_t", "a_t", at, "mm", "Från påltopp till undre nodcentrum"),
        _post("z", "z", v["d"] - ac, "mm", "Fackverkshöjd"),
    ])
    ekv.append(_ekv(r"a_c=t/2,\quad a_t=u/2,\quad z=d-a_c", "Symmetriska nodzoner"))
    _grupp("Fackverksgeometri", mellan, ekv)
    ki = _NODER[v["nodtyp"]]
    k0 = 1.10 if v.get("theta_min", 0) >= 55 else 1.0
    rd = k0 * ki * nu * fcd
    lutning = math.radians(v["theta"])
    a2 = v["a_0"] * math.sin(lutning) + v["u"] * math.cos(lutning)
    area_diag = a2 * v["a_0"]
    mellan.extend([
        _post("k_i", "k_i", ki, "", "Nodfaktor, undre nod"),
        _post("k_0", "k_0", k0, "", "Vinkelfaktor, undre nod"),
        _post("a_2", "a_2", a2, "mm", "Nodmått vinkelrätt mot diagonalen"),
        _post("A_2", "A_2", area_diag, "mm²", "Diagonalens nodarea"),
        _post("sigma_Rd", r"\sigma_{Rd,nod}", rd, "MPa", "Gräns vid undre nod"),
    ])
    ekv.extend([
        _ekv(r"a_2=a_0\sin\theta+u\cos\theta,\quad A_2=a_0a_2", "Lokal projektion utifrån fig. 6.27"),
        _ekv(r"\sigma_{Rd,nod}=k_0 k_i \nu' f_{cd}", "Undre nod, 6.5.4(4)–(5)"),
        _ekv(r"\sigma_{Ed,1}=1000R_{Ed}/a_0^2,\quad \sigma_{Ed,2}=1000C_{Ed}/A_2", "Påltopp och diagonal"),
        _ekv(r"\eta_i=\sigma_{Ed,i}/\sigma_{Rd,i}\le 1", "Kontroll per tryckyta"),
    ])

    def tryck(key, label, kraft, area, gräns, nodtyp):
        sigma = 1000 * kraft / area
        mellan.append(_post("sigma_" + key, rf"\sigma_{{Ed,{key}}}", sigma, "MPa", label))
        slut.extend(_kontroll(key, f"{label} ({nodtyp})", sigma, gräns, "MPa"))

    tryck("1", "Påltopp", v["R_Ed"], v["a_0"]**2, rd, v["nodtyp"])
    tryck("2", "Diagonal vid pålnod", v["C_Ed"], area_diag, rd, v["nodtyp"])
    _grupp("Undre nod", mellan, ekv)
    if v["ovre"]:
        vagg = v["typ"] == "vagg"
        by = v["b_fund"] if vagg else v["b_y"]
        if vagg:
            mellan.append(_post("b_y", "b_y", by, "mm", "Väggens längd över fundamentet"))
            ekv.append(_ekv(r"b_y=b_{fund}", "Vägg över hela fundamentbredden"))
        area = v["b_x"] * by
        area_hor = by * v["t"]
        mellan.extend([
            _post("A_0", "A_0", area, "mm²", "Anliggningsarea mot fundamentet"),
            _post("b_eff", "b_{eff}", by, "mm", "Bredd tvärs den horisontella strävan"),
            _post("A_h", "A_h", area_hor, "mm²", "Nodyta mot horisontell sträva"),
            _post("sigma_Rd_CCC", r"\sigma_{Rd,CCC}", nu * fcd, "MPa", "Övre nod"),
        ])
        ekv.extend([
            _ekv(r"A_0=b_x b_y,\quad b_{eff}=b_y,\quad A_h=b_{eff}t", "Övre nodens tryckytor"),
            _ekv(r"\sigma_{Rd,CCC}=\nu' f_{cd}", "Övre nod (6.60)"),
            _ekv(r"\sigma_{Ed,h}=1000 C_h/A_h,\quad \sigma_{Ed,0}=1000 N_{Ed}/A_0",
                 "Horisontellt och vertikalt tryck"),
        ])
        tryck("h", "Horisontellt tryck i övre nod", v["C_h"], area_hor, nu * fcd, "CCC")
        tryck("0", "Tryck under vägg" if vagg else "Tryck under pelare", v["N_Ed"], area, nu * fcd, "CCC")
        _grupp("Övre nod", mellan, ekv)


def _stangavstand(v, mellan, ekv):
    minimum = minsta_fria(v["phi"], v["d_g"])
    mellan.append(_post("a_min", r"a_{\min}", minimum, "mm", "Minsta fria avstånd, EC2 8.2(2)"))
    ekv.append(_ekv(r"a_{\min}=\max(\phi,d_g+5\,\mathrm{mm},20\,\mathrm{mm})", "EC2 8.2(2)"))
    riktningar = [("h", "Horisontellt", v["s"] - v["phi"], r"s-\phi")]
    if "s_v" in v:
        riktningar.append(("v", "Vertikalt", v["s_v"], "s_v"))
    elif v["lager"] > 1:
        mellan.append(_post("status_av", "Vertikalt", "Ej kontrollerat", "", "Lageravstånd saknas"))
    for led, namn, fritt, uttryck in riktningar:
        status = "Uppfyller" if fritt >= minimum else "Uppfyller inte"
        mellan.append(_post("a_" + led, "a_" + led, fritt, "mm", namn + " fritt avstånd"))
        mellan.append(dict(_post("status_a" + led, namn, status, "", ""), show_equals=False))
        ekv.append(_ekv(rf"a_{led}={uttryck}\ge a_{{\min}}", namn + " fritt avstånd"))


def _armering(v, fyd, mellan, slut, ekv):
    area = math.pi * v["phi"]**2 / 4
    As = v["n"] * v["lager"] * area
    krav = 1000 * v["T_Ed"] / fyd
    mellan.append(_post("A_phi", r"A_{\phi}", area, "mm²", "En stång"))
    slut.extend([
        _post("A_s_req", "A_{s,ULS}", krav, "mm²", "Erforderlig armeringsarea i dragbandet (ULS)"),
        _post("n_ULS", "n_{ULS}", math.ceil(krav / area), "st", "Erforderligt antal stänger i dragbandet (ULS)", 0),
        _post("A_s", "A_s", As, "mm²", "Vald armeringsarea i dragbandet"),
        *_kontroll("ULS", "Dragband ULS", krav, As, "mm²"),
        *_kontroll("phi", "Stångdiameter", 8, v["phi"], "mm"),
    ])
    ekv.extend([
        _ekv(r"A_\phi=\pi\phi^2/4,\quad A_s=n\cdot m\cdot A_\phi,\quad A_{s,ULS}=1000T_{Ed}/f_{yd}", "Dragband, 6.5.3"),
        _ekv(r"n_{ULS}=\lceil A_{s,ULS}/A_\phi\rceil,\quad \phi\ge 8\,\mathrm{mm}", "Antal och diameter, 9.8.1(3)"),
    ])
    _stangavstand(v, mellan, ekv)
    return As


def _sprickbredd(v, As, fctm, Ecm, mellan, slut, ekv):
    d, h = v["d"], v["h"]
    phi, s, c = v["phi"], v["s"], v["c"]
    b = v["n"] * s if v["bredd"] == "auto" else v["b_sprick"]
    if b < (v["n"] - 1) * s + phi:
        raise ValueError("Snittbredden måste rymma stånggruppen.")
    Es = 200000
    alpha = Es / Ecm
    # Positiv rot till bx²/2 = alpha As (d-x), utan subtraktion av närliggande tal.
    x = 2 * d / (1 + math.sqrt(1 + 2 * b * d / (alpha * As)))
    hc = min(2.5 * (h - d), (h - x) / 3, h / 2)
    if h - d > hc:
        # Visa fler decimaler om avrundningen annars döljer skillnaden.
        digits = 1
        while digits < 16 and round(h - d, digits) == round(hc, digits):
            digits += 1
        centrum, zon = (str(round(matt, digits)).removesuffix(".0").replace(".", ",")
                        for matt in (h - d, hc))
        raise ValueError(
            f"Armeringens centrum ligger {centrum} mm från underkant. "
            f"Den effektiva dragzonen når {zon} mm från underkant. "
            "Öka fundamenthöjden eller se över armeringsplaceringen."
        )
    Ac = b * hc
    rho = As / Ac
    if not 0 < rho < 1:
        raise ValueError("Kontrollera armeringens area och effektiv betongarea.")
    sigma = 1000 * v["T_SLS"] / As
    kt = 0.4 if v["varaktighet"] == "lang" else 0.6
    eps = (sigma - kt * fctm / rho * (1 + alpha * rho)) / Es
    delta = max(eps, 0.6 * sigma / Es)
    grans = 5 * (c + phi / 2)
    mellan.extend([
        _post("E_s", "E_s", Es, "MPa", "Stålets elasticitetsmodul"),
        _post("alpha_e", r"\alpha_e", alpha, "", "Modulkvot utan krypning"),
        _post("x", "x", x, "mm", "Neutralaxel från tryckkant"),
        _post("b_verksam", "b", b, "mm", "Gemensam bredd i böjsnittet"),
        _post("h_c_eff", "h_{c,eff}", hc, "mm", "Effektiv dragzonshöjd"),
        _post("A_c_eff", "A_{c,eff}", Ac, "mm²", "Effektiv betongarea"),
        _post("rho_eff", r"\rho_{p,eff}", rho, "", "Effektivt armeringsinnehåll", 6),
        _post("sigma_s", r"\sigma_s", sigma, "MPa", "Stålspänning i sprucket snitt"),
        _post("k_t", "k_t", kt, "", "Lastvaraktighet"),
        _post("delta_eps", r"\Delta\varepsilon", delta, "", "Töjningsskillnad", 8),
        _post("s_grans", "s_{lim}", grans, "mm", "Gräns för (7.11)"),
    ])
    if v["bredd"] == "auto":
        ekv.append(_ekv(r"b=ns", "Antagen remsbredd för hela böjsnittet"))
    ekv.extend([
        _ekv(r"\alpha_e=E_s/E_{cm},\quad bx^2/2=\alpha_e A_s(d-x)", "Sprucket böjsnitt"),
        _ekv(r"h_{c,eff}=\min(2.5(h-d),(h-x)/3,h/2)", "Effektiv höjd, 7.3.2(3)"),
        _ekv(r"A_{c,eff}=b h_{c,eff},\quad \rho_{p,eff}=A_s/A_{c,eff}", "Slakarmering (7.10)"),
        _ekv(r"\sigma_s=1000T_{SLS}/A_s", "Dragbandets stålspänning"),
        _ekv(r"\Delta\varepsilon=\frac{\max(\sigma_s-k_t f_{ctm}(1/\rho_{p,eff}+\alpha_e),0.6\sigma_s)}{E_s}", "Töjningsskillnad (7.9)"),
        _ekv(r"s_{lim}=5(c+\phi/2)", "Stångavstånd, 7.3.4(3)"),
    ])
    if s <= grans:
        k1 = 0.8 if v["vidhaftning"] == "god" else 1.6
        eks = v["sprickregel"] == "EKS12"
        k3 = 7 * phi / c if eks else 3.4
        sr = k3 * c + k1 * 0.5 * 0.425 * phi / rho
        mellan.extend([
            _post("k_1", "k_1", k1, "", "Vidhäftning"),
            _post("k_2", "k_2", 0.5, "", "Böjning"),
            _post("k_3", "k_3", k3, "", "Sprickavstånd"),
            _post("k_4", "k_4", 0.425, "", "Sprickavstånd"),
        ])
        ekv.extend([
            _ekv(r"k_3=7\phi/c" if eks else "k_3=3.4", "EKS 12 avd. D, 22 §" if eks else "EC2 rekommenderat"),
            _ekv(r"s_{r,max}=k_3 c+k_1 k_2 k_4\phi/\rho_{p,eff}", "Sprickavstånd (7.11)"),
        ])
    else:
        sr = 1.3 * (h - x)
        ekv.append(_ekv(r"s_{r,max}=1.3(h-x)", "Övre gräns vid stora stångavstånd (7.14)"))
    wk = sr * delta
    mellan.append(_post("s_r_max", "s_{r,max}", sr, "mm", "Sprickavstånd (7.11)" if s <= grans else "Sprickavstånd (7.14)"))
    slut.extend([
        _post("w_k", "w_k", wk, "mm", "Beräknad sprickbredd" if s <= grans else "Övre gräns för sprickbredd", 4),
        *_kontroll("w", "Sprickbredd SLS" if s <= grans else "Sprickbredd SLS, övre gräns", wk, v["w_max"], "mm"),
    ])
    ekv.append(_ekv(r"w_k=s_{r,max}\Delta\varepsilon\le w_{max}", "Sprickbredd (7.8)"))


def _material(v):
    fck, fyk = _BETONG[v["betong"]], _STAL[v["stal"]]
    fctm = 0.3 * fck**(2/3) if fck <= 50 else 2.12 * math.log(1 + (fck + 8) / 10)
    Ecm = 22000 * ((fck + 8) / 10)**0.3
    fcd = v["alpha_cc"] * fck / v["gamma_c"]
    fyd = fyk / v["gamma_s"]
    nu = 1 - fck / 250
    return fck, fyk, fctm, Ecm, fcd, fyd, nu


def Palfundament_kontroll(px):
    """Kontrollera ett dragband, en pålnod och valfritt en övre CCC-nod.

    Ange en dict eller hela panelens lista i ordning enligt panel_schema["px"].
    Längder i mm, areor i mm², spänningar i MPa, krafter som positiva belopp
    i kN och vinklar i grader. ULS-krafterna ska tillhöra samma jämviktsfall.

    betong (t.ex. C40/50), stal (B500A/B/C), nodtyp (CCC, CCT eller CTT),
    a_0, u, theta (lutning) och theta_min (minsta lokala sträva–dragbandsvinkel
    utom för CCC). R_Ed är pålkraften och C_Ed är diagonalens tryckkraft.
    Symmetriska nodzoner: a_c=t/2, a_t=u/2 och z=d-a_c. Ange övre tryckzonens
    höjd t (förval 150 mm om övre kontroll är avstängd). Ingen fältkontroll.
    ovre=True kräver t, C_h, N_Ed och b_x i strävans riktning. Ange b_y tvärs
    strävan för typ='pelare', eller fundamentbredd b_fund för typ='vagg'.
    T_Ed och T_SLS är separata dragkrafter i samma band. Ange phi, n
    per lager, lager (1), s, h och w_max. Fritt avstånd s_v mellan lika lager
    är förvalt till 25 mm. c är ingjutningsdjupet (förval 100 mm) vid automatiskt d.
    Äldre anrop med d och c utan s_v använder angivna mått. bredd='auto' antar
    b=n*s för hela böjsnittet, 'manuell' kräver b_sprick. Samma b
    används för neutralaxeln och effektiv dragzon. Kontrollera att remsan ryms.
    Slutresultatet visar nodtyp per tryckkontroll i LaTeX och HTML. Minimiarmering
    i hela snittet ingår inte. Minsta stångdiameter kontrolleras separat.
    d_g (16 mm) är största ballaststorlek för panelens preliminära kontroll
    av c/c i samma lager och fritt avstånd mellan lager.
    Inställningar: gamma_c=1.5, gamma_s=1.15, alpha_cc=1, vidhaftning='god'
    eller 'slat', varaktighet='lang' eller 'kort', sprickregel='EKS12'
    eller 'EC2' (avser endast k3 i 7.3.4).

    Returnerar CalcBlock-underlag med enskilda kontroller, inte en verifiering
    av fackverkets jämvikt, hela fundamentet eller förankringslängder.
    """
    v, indata = _indata(px)
    fck, fyk, fctm, Ecm, fcd, fyd, nu = _material(v)
    mellan = [
        _post("f_ck", "f_{ck}", fck, "MPa", "Cylinderhållfasthet"),
        _post("f_ctm", "f_{ctm}", fctm, "MPa", "Medeldraghållfasthet"),
        _post("E_cm", "E_{cm}", Ecm, "MPa", "Betongens elasticitetsmodul"),
        _post("f_yk", "f_{yk}", fyk, "MPa", "Karakteristisk sträckgräns"),
        _post("f_cd", "f_{cd}", fcd, "MPa", "Dimensionerande tryckhållfasthet"),
        _post("f_yd", "f_{yd}", fyd, "MPa", "Dimensionerande sträckgräns"),
        _post("nu_prim", r"\nu'", nu, "", "Reduktion (6.57N)"),
    ]
    ekv = [
        _ekv(r"f_{ctm}=0.3 f_{ck}^{2/3}" if fck <= 50 else
             r"f_{ctm}=2.12\ln(1+(f_{ck}+8)/10)", "Tabell 3.1"),
        _ekv(r"E_{cm}=22000((f_{ck}+8)/10)^{0.3}", "Tabell 3.1, MPa"),
        _ekv(r"f_{cd}=\alpha_{cc}f_{ck}/\gamma_C,\quad f_{yd}=f_{yk}/\gamma_S,\quad \nu'=1-f_{ck}/250",
             "Material, 3.1.6, 3.2.7 och (6.57N)"),
    ]
    slut = []
    _grupp("Material", mellan, ekv)
    _nodtryck(v, fcd, nu, mellan, slut, ekv)
    As = _armering(v, fyd, mellan, slut, ekv)
    _grupp("Dragbandsarmering (ULS)", mellan, ekv)
    _sprickbredd(v, As, fctm, Ecm, mellan, slut, ekv)
    _grupp("Sprickbredd (SLS)", mellan, ekv)
    if "theta_min" in v:
        ok = _nodvinkel(v["theta_min"])["ok"]
        slut.append(_post("status_vinkel", r"\alpha_{\min}", "Inom intervallet" if ok else
                          "Utanför intervallet", "", "Minsta vinkel mellan sträva och dragband"))
    metod = [
        {"rubrik": "Modell", "text": (
            "SS-EN 1992-1-1:2005, ett dragband i en riktning och en vertikal påle. "
            "Krafter och vinklar anges från en separat jämviktsmodell. Verifiera även att "
            "SLS-modellen är representativ enligt 5.6.4(2). Positiva kraftbelopp i kN."
        )},
        {"rubrik": "Noder och strävor", "text": (
            "Kvadratisk påltopp och lokal projektion enligt principen i figur 6.27, utan breddökning. "
            "Motivera nodtyp och effektiv area i 3D. Nodfaktor enligt (6.60)–(6.62). "
            "Endast undre nod med dragband får 10 % höjning om alla lokala vinklar är minst 55°. "
            "Intervallet 45–70° är en rekommendation. Här jämförs endast den minsta vinkeln mot dragband. "
            "Nodhöjden u anges separat. Fackverkshöjden mäts till dragbandets tyngdpunkt. "
            "Strävorna kontrolleras inte i fält. "
            + ("Övre nod: jämnt tryck mot båda ytorna. Hela bredden i y-led antas verksam."
               if v["ovre"] else "Övre nod har inte kontrollerats.")
        )},
        {"rubrik": "Dragband", "text": (
            "Minimiarmering i hela snittet kontrolleras inte. "
            "C-byglar med tillräckliga skänklar förutsätts. Förankring enligt 8.4 och 9.8.1, "
            "spjälkning, armeringens placering och övrig detaljutformning verifieras separat."
        )},
        {"rubrik": "Sprickbredd endast för dragband", "text": (
            "Lastorsakad sprickbildning, sprucket enkelarmerat böjsnitt utan normalkraft. "
            "Ingen krypreduktion. Lika lager samlas i tyngdpunkten och antas verka inom effektiv dragzon. "
            "Samma remsbredd används för tryck- och dragzon. Kontrollera utbredningen i plan. "
            "Förslaget n gånger c/c är ett modellantagande. "
            "EC2:s rekommenderade koefficienter används om inte annat anges. Valet EKS 12 avser endast "
            "sprickavstånd. Kontrollera tillämplig nationell bilaga. Resultaten avser enskilda kontroller."
        )},
    ]
    return {
        "metodbeskrivning": {"title": "Metodbeskrivning", "items": metod},
        "indata": {"title": "Indata", "items": _gruppera_indata(indata, v["ovre"])},
        "delresultat": {"title": "Delresultat", "items": mellan},
        "slutresultat": {"title": "Slutresultat", "items": slut, "table": _oversikt(slut, v)},
        "ekvationer": {"title": "Ekvationer", "items": ekv},
    }


Palfundament_kontroll.panel_migrate_values = _aldre_nod
Palfundament_kontroll.panel_schema = {
    "title": "Pålfundament: nodtryck och dragbandsarmering",
    "px": _PX,
    "preserve_state_fields": [*_ALDRE_AREOR, *_ALDRE_AREOR.values(), "b", *_MINIMI],
    "blocks": {"ID": {"visa": False, "rader": 40}, "DR": {"visa": False, "rader": 60},
               "EKV": {"visa": False, "rader": 35}, "SR": {"visa": True, "rader": 30}},
    "fields": [_panel_falt(f) for f in _FALT],
    "sections": [
        {"title": "Indata", "collapsible": True, "collapsed": False, "columns": 1,
         "sections": [sektion(titel, grupp) for titel, grupp in _GRUPPER.items()]},
        {"title": "Beräkningsinställningar", "collapsible": True, "collapsed": True,
         "fields": [f["name"] for f in _INSTALLNINGAR], "columns": 3},
    ],
}
