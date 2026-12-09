"""Undre och övre gräns för stödets lastoberoende vertikalstyvhet."""

from copy import deepcopy
import math

from .baddmodul import baddmodul, _positivt_tal, _potenspost
from .sattning import _ekvation, _post


_MODELLER = {"PS": "Pelarsula", "VS": "Väggsula", "H-GR": "Gemensam hissgropsplatta"}
_PROFILER = {"homogen": "Homogent lager med valfri mäktighet", "lager": "Flera lager med fasta mäktigheter"}
_MAX_DELSKIKT = 200_000


def _intervall(namn, minimum, maximum):
    minimum = _positivt_tal(f"{namn} min", minimum)
    maximum = _positivt_tal(f"{namn} max", maximum)
    if minimum > maximum:
        raise ValueError(f"{namn} min får inte vara större än {namn} max.")
    return minimum, maximum


def _kontrollera_skikt(tjocklekar, t_skikt):
    antal = 0
    for tjocklek in tjocklekar:
        kvot = tjocklek / t_skikt
        if not math.isfinite(kvot) or kvot > _MAX_DELSKIKT:
            break
        antal += math.ceil(kvot)
        if antal > _MAX_DELSKIKT:
            break
    else:
        return
    raise ValueError("Jordprofilen får ge högst 200 000 beräkningsskikt. Öka skikttjockleken.")


def _provade_djup(modell, bx, by, h_min, h_max, t_skikt, andpunkt):
    # Mittpunktsbidraget i första PS-skiktet kan avta efter 2√(bx·by).
    # Alla senare skikt är monotona eftersom deras startdjup är minst t_skikt.
    vandpunkt = 2 * math.sqrt(bx) * math.sqrt(by)
    if modell == "VS" or h_min == h_max or vandpunkt >= t_skikt or h_min >= t_skikt:
        return (andpunkt,)
    return (h_min, h_max, *(h for h in (vandpunkt, t_skikt) if h_min < h < h_max))


def styvhetsgranser(px):
    """Beräkna stödets styvhetsgränser med den lastfria motorn i baddmodul().

    px = [namn, typ, bx_min, bx_max, kvadratisk, by_min, by_max, L_stod,
          jordprofil, h_min, h_max, Ek, gamma_m, dz_lista, Ek_lista,
          gamma_m_lista, t_skikt]

    PS ger punktstyvhet, VS ger linjestyvhet och H-GR ger både plattans
    punktstyvhet och linjestyvheten per meter sammanlagd stödlinjelängd.
    VS använder en 1 m-remsa. För PS och H-GR sätter kvadratisk b_y = b_x.
    Jordprofilen är "homogen" med H-intervall och gemensamma jordparametrar
    eller "lager" med fasta jordlagertjocklekar och moduler uppifrån och ned.
    Mått anges i m och E-moduler i MPa. Lika ändpunkter anger ett fast mått.

    Returnerar CalcBlock-details med K_min och K_max i slutresultatet. För
    H-GR tillkommer K_linje_min och K_linje_max. Värden behåller full precision.
    """
    if not isinstance(px, (list, tuple)) or len(px) != 17:
        raise ValueError("px för styvhetsgranser måste innehålla 17 värden.")
    (namn, typ, bx_min, bx_max, kvadratisk, by_min, by_max, L_stod,
     jordprofil, h_min, h_max, Ek, gamma_m, dz_lista, Ek_lista, gamma_m_lista, t_skikt) = px
    if not isinstance(typ, str) or typ.upper() not in _MODELLER:
        raise ValueError("Välj stödtyp PS, VS eller H-GR.")
    typ = typ.upper()
    modell, form = ("VS", "linje") if typ == "VS" else ("PS", "punkt")
    bx_min, bx_max = _intervall("Grundbredd", bx_min, bx_max)
    if typ == "VS":
        by_min = by_max = 1.0
    else:
        if not isinstance(kvadratisk, bool):
            raise ValueError("Kvadratisk grundyta måste anges som True eller False.")
        by_min, by_max = (bx_min, bx_max) if kvadratisk else _intervall("Grundlängd", by_min, by_max)
    if typ == "H-GR":
        L_stod = _positivt_tal("Stödlinjernas sammanlagda längd", L_stod)
    t_skikt = _positivt_tal("Beräkningsskiktets tjocklek", t_skikt)

    if jordprofil == "homogen":
        h_min, h_max = _intervall("Jordmäktighet", h_min, h_max)
        Ek_lista, gamma_m_lista = [Ek], [gamma_m]
        _kontrollera_skikt([h_max], t_skikt)
        djup_undre = _provade_djup(modell, bx_min, by_min, h_min, h_max, t_skikt, h_max)
        djup_ovre = _provade_djup(modell, bx_max, by_max, h_min, h_max, t_skikt, h_min)
    elif jordprofil == "lager":
        if not isinstance(dz_lista, (list, tuple)) or not dz_lista:
            raise ValueError("Ange minst ett jordlager i jordprofilen.")
        dz_lista = [_positivt_tal("Jordlagertjocklek", dz) for dz in dz_lista]
        _kontrollera_skikt(dz_lista, t_skikt)
        h_min = h_max = _positivt_tal("Sammanlagd jordmäktighet", sum(dz_lista))
        djup_undre = djup_ovre = (h_max,)
    else:
        raise ValueError("Välj jordprofil 'homogen' eller 'lager'.")

    def berakna(bx, by, djup):
        dz = [djup] if jordprofil == "homogen" else dz_lista
        details = baddmodul([namn, modell, form, bx, by, dz, Ek_lista, gamma_m_lista, t_skikt])
        styvhet = details["slutresultat"]["items"][0]
        C = next(post for post in details["delresultat"]["items"] if post["namn"] == "C")
        return styvhet["value"], djup, C

    K_min, h_undre, C_undre = min((berakna(bx_min, by_min, h) for h in djup_undre), key=lambda fall: fall[0])
    K_max, h_ovre, C_ovre = max((berakna(bx_max, by_max, h) for h in djup_ovre), key=lambda fall: fall[0])
    enhet = "kN/m/m" if typ == "VS" else "kN/m"
    styvhetsform = "linjestyvhet" if typ == "VS" else "punktstyvhet"
    slutresultat = [
        _styvhetspost("K_min", r"K_{\min}", K_min, enhet, f"Undre gräns för {styvhetsform}"),
        _styvhetspost("K_max", r"K_{\max}", K_max, enhet, f"Övre gräns för {styvhetsform}"),
    ]
    indata = [
        _post("namn", r"\mathrm{namn}", namn, etikett="beräkningsfall"),
        _post("typ", r"\mathrm{typ}", _MODELLER[typ], etikett="stödtyp"),
        _post("bx_min", r"b_{x,\min}", bx_min, "m", "minsta grundbredd"),
        _post("bx_max", r"b_{x,\max}", bx_max, "m", "största grundbredd"),
        _post("by_min", r"b_{y,\min}", by_min, "m", "minsta grundlängd"),
        _post("by_max", r"b_{y,\max}", by_max, "m", "största grundlängd"),
        _post("jordprofil", r"\mathrm{jordprofil}", _PROFILER[jordprofil]),
        _post("h_min", r"H_{\min}", h_min, "m", "minsta sammanlagda jordmäktighet"),
        _post("h_max", r"H_{\max}", h_max, "m", "största sammanlagda jordmäktighet"),
        _post("Ek_lista", r"E_k", list(Ek_lista), "MPa", "karakteristiska E-moduler"),
        _post("gamma_m_lista", r"\gamma_m", list(gamma_m_lista), etikett="materialfaktorer"),
        _post("t_skikt", r"t_{\mathrm{skikt}}", t_skikt, "m", "beräkningsskiktets tjocklek"),
    ]
    if jordprofil == "lager":
        indata.append(_post("dz_lista", r"\Delta z_{\mathrm{lager}}", dz_lista, "m", "jordlagertjocklekar uppifrån"))

    spridning = r"(b_x+z_i)" if typ == "VS" else r"(b_x+z_i)(b_y+z_i)"
    ekvationer = [
        _ekvation(r"E_{d,i}=1000 E_{k,i}/\gamma_{m,i}", "dimensionerande E-modul i kN/m²"),
        _ekvation(rf"C_i=\frac{{\Delta z_i}}{{E_{{d,i}}\,{spridning}}}", "delskiktets eftergivlighet"),
        _ekvation(r"C=\sum_i C_i,\qquad K=1/C", "stödets eftergivlighet och styvhet"),
    ]
    metod = [
        {"rubrik": "Lastoberoende 2:1-metod", "text":
         "Bäddmodulens beräkningsmotor summerar eftergivligheten i delskiktens mittpunkter med konstant E-modul per jordlager."},
        {"rubrik": "Styrande fall", "text":
         "Undre gränsen beräknas vid minsta grundmått och övre gränsen vid största grundmått. "
         "För ett homogent lager styr normalt största jordmäktighet för undre gränsen och minsta jordmäktighet för övre gränsen. "
         "Vid grov skiktindelning för PS och H-GR prövas även möjliga extremvärden inom djupintervallet."},
    ]
    if typ == "H-GR":
        indata.append(_post("L_stod", r"L_{\mathrm{stöd}}", L_stod, "m", "stödlinjernas sammanlagda längd"))
        for suffix, K, etikett in [("min", K_min, "Undre"), ("max", K_max, "Övre")]:
            linjestyvhet = _positivt_tal("Plattans omräknade linjestyvhet", K / L_stod)
            slutresultat.append(_styvhetspost(f"K_linje_{suffix}", rf"K_{{\mathrm{{linje}},\{suffix}}}",
                                             linjestyvhet, "kN/m/m", f"{etikett} gräns per meter stödlinje"))
        ekvationer.append(_ekvation(r"K_{\mathrm{linje}}=K/L_{\mathrm{stöd}}", "omräkning till linjestyvhet"))
        metod.append({"rubrik": "Gemensam platta", "text":
                      "Ange måtten för hela plattans kontaktyta. Omräkningen till linjestyvhet avser gemensam vertikal translation."})

    return {
        "metodbeskrivning": {"title": "Metodbeskrivning", "items": metod},
        "indata": {"title": "Indata", "items": indata},
        "delresultat": {"title": "Styrande fall", "items": [
            _post("h_vid_K_min", r"H_{K_{\min}}", h_undre, "m", "jordmäktighet vid undre styvhetsgräns"),
            _post("h_vid_K_max", r"H_{K_{\max}}", h_ovre, "m", "jordmäktighet vid övre styvhetsgräns"),
            _potenspost("C_vid_K_min", r"C_{K_{\min}}", C_undre["value"], C_undre["unit"], "eftergivlighet vid undre styvhetsgräns"),
            _potenspost("C_vid_K_max", r"C_{K_{\max}}", C_ovre["value"], C_ovre["unit"], "eftergivlighet vid övre styvhetsgräns"),
        ]},
        "slutresultat": {"title": "Styvhetsgränser", "items": slutresultat},
        "ekvationer": {"title": "Ekvationer", "items": ekvationer},
    }


def _styvhetspost(namn, latex, value, unit, etikett):
    if value < 1:
        return _potenspost(namn, latex, value, unit, etikett)
    return _post(namn, latex, value, unit, etikett, decimals=0)


def _talfalt(namn, etikett, symbol, enhet, default, **metadata):
    return {"name": namn, "type": "float", "label": etikett, "symbol": symbol,
            "unit": enhet, "default": default, **metadata}


_PLANSTOD = {"field": "typ", "in": ["PS", "H-GR"]}
_REKTANGULAR = {"all": [_PLANSTOD, {"field": "kvadratisk", "equals": False}]}
_HOMOGEN = {"field": "jordprofil", "equals": "homogen"}
_JORDLAGER = deepcopy(next(field for field in baddmodul.panel_schema["fields"] if field["name"] == "jordlager"))
_JORDLAGER.update(visible_if={"field": "jordprofil", "equals": "lager"}, default_rows=[
    {"dz": 0.8, "Ek": 45.0, "gamma_m": 1.3},
    {"dz": 0.4, "Ek": 45.0, "gamma_m": 1.3},
])

styvhetsgranser.panel_schema = {
    "title": "Styvhetsgränser",
    "px": ["namn", "typ", "bx_min", "bx_max", "kvadratisk", "by_min", "by_max", "L_stod",
           "jordprofil", "h_min", "h_max", "Ek", "gamma_m", "dz_lista", "Ek_lista", "gamma_m_lista", "t_skikt"],
    "blocks": {"ID": {"visa": False}, "DR": {"visa": False}},
    "sections": [
        {"title": "Indata", "collapsible": True, "collapsed": False, "columns": 1, "sections": [
            {"fields": ["namn", "typ"], "columns": 2},
            {"title": "Grundmått", "fields": ["bx_min", "bx_max", "kvadratisk", "by_min", "by_max", "L_stod"], "columns": 2},
            {"fields": ["jordprofil", "h_min", "h_max", "Ek", "gamma_m"], "columns": 2},
            {"fields": ["jordlager"]},
        ]},
        {"title": "Beräkningsinställningar", "fields": ["t_skikt"], "collapsible": True, "collapsed": True},
    ],
    "fields": [
        {"name": "namn", "type": "text", "label": "Beräkningsfall", "symbol": "", "default": "Hus34"},
        {"name": "typ", "type": "choice", "label": "Stödtyp", "symbol": "", "default": "PS", "options": [
            {"label": f"{v} – {label}", "value": v} for v, label in _MODELLER.items()
        ]},
        _talfalt("bx_min", "Minsta grundbredd", "b<sub>x,min</sub>", "m", 0.8),
        _talfalt("bx_max", "Största grundbredd", "b<sub>x,max</sub>", "m", 3.0),
        {"name": "kvadratisk", "type": "bool", "label": "Kvadratisk grundyta (bᵧ = bₓ)", "default": True,
         "span": 2, "visible_if": _PLANSTOD},
        _talfalt("by_min", "Minsta grundlängd", "b<sub>y,min</sub>", "m", 0.8, visible_if=_REKTANGULAR),
        _talfalt("by_max", "Största grundlängd", "b<sub>y,max</sub>", "m", 3.0, visible_if=_REKTANGULAR),
        _talfalt("L_stod", "Stödlinjernas sammanlagda längd", "L<sub>stöd</sub>", "m", 0.0,
                 span=2, visible_if={"field": "typ", "equals": "H-GR"},
                 help="Ange hela plattans kontaktyta ovan och stödlinjernas sammanlagda längd här."),
        {"name": "jordprofil", "type": "choice", "label": "Jordprofil", "symbol": "", "default": "homogen", "span": 2, "options": [
            {"label": label, "value": v} for v, label in _PROFILER.items()
        ]},
        _talfalt("h_min", "Minsta jordmäktighet", "H<sub>min</sub>", "m", 1.2, visible_if=_HOMOGEN),
        _talfalt("h_max", "Största jordmäktighet", "H<sub>max</sub>", "m", 1.2, visible_if=_HOMOGEN),
        _talfalt("Ek", "E-modul", "E<sub>k</sub>", "MPa", 45.0, visible_if=_HOMOGEN),
        _talfalt("gamma_m", "Materialfaktor", "γ<sub>m</sub>", "", 1.3, visible_if=_HOMOGEN),
        _JORDLAGER,
        _talfalt("t_skikt", "Beräkningsskiktets tjocklek", "t<sub>skikt</sub>", "m", 0.1),
    ],
}
