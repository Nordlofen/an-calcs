"""Ritningsgeometri för fältpålar och projektering av två- och fyrpålsfundament."""

import math

from ._avstand import minsta_fria, snittbredd, uk_bararmering
from ._lastfall import lastfall, stavkrafter
from ._fyrkontroll import kontrollera, forslag, stalnivaer
from .kontroll import Palfundament_kontroll, _effektiv_hojd, _INGJUTNING, _BETONG, _STAL, _nodvinkel
from .tvapalsfundament_teoretiskt import tvapalsfundament_teoretiskt_innan_slagning


# Ruukki 3/2014, tabell 2.13. Begränsa profilvalen till intervallet i 4.2.
DIAMETRAR = {75: 76.1, 90: 88.9, 115: 114.3, 140: 139.7, 170: 168.3, 220: 219.1}
PROFILER = {f"{serie}{nr}": d for serie in ("RR", "RD")
            for nr, d in DIAMETRAR.items() if serie == "RR" or nr >= 90}

# Namn, etikett, förval, enhet eller val.
GRUPPER = {
    "Grundgeometri": [
        ("n_p", "Fundamenttyp", 2, {"1": "Fältpålefundament", "2": "Tvåpålsfundament", "4": "Fyrpålsfundament"}),
        ("cc", "c/c pålar", 1500, "mm"),
        ("alpha_target", "Målvinkel", 58, "°"),
        ("L", "Längd", None, "mm"),
        ("B", "Bredd", None, "mm"),
        ("h", "Fundamenthöjd", None, "mm"),
    ],
    "Pålar": [
        ("paltyp", "Påltyp", "betong", {"betong": "Betong", "stal": "Stål"}),
        ("a_0", "Pålsida", 300, "mm"),
        ("pallangd", "Pållängd", 20, "m"),
        ("verkningssatt", "Verkningssätt", "spets", {"spets": "Spetsburen",
            "friktion": "Friktionspåle", "kohesion": "Kohesionspåle"}),
        ("profil", "Rörprofil", "RR220", {k: k for k in PROFILER}),
        ("t_p", "Godstjocklek", 10, "mm"),
        ("a_pl", "Tryckplattans sida", 300, "mm"),
        ("t_pl", "Plåttjocklek", 30, "mm"),
        ("h_ing", "Ingjutningsdjup", _INGJUTNING, "mm"),
    ],
    "Fundament": [
        ("kant_x", "Till gavel", 250, "mm"),
        ("kant_y", "Till långsida", 250, "mm"),
        ("steg", "Avrundning uppåt", 50, "mm"),
        ("t", "Övre tryckzon", 150, "mm"),
        ("a_p", "Fritt över påltopp", 0, "mm"),
        ("y_s", "Fackverksnod från UK", None, "mm"),
        ("nodarea", "Verksam tryckarea", "auto", {"auto": "Auto", "romb": "Romb", "rektangel": "Rektangel", "sexhorning": "Sexhörning"}),
        ("u", "Undre nodhöjd", None, "mm"),
    ],
    "Pelare / vägg": [
        ("typ", "Överbyggnad", "pelare", {"pelare": "Pelare", "vagg": "Vägg"}),
        ("b_x", "Mått i x-led", 500, "mm"),
        ("b_y", "Mått i y-led", 500, "mm"),
    ],
    "Laster": [
        ("lika_laster", "Samma pålreaktioner", "ja", {"ja": "Ja", "nej": "Nej"}),
        ("R_Ed", "ULS per påle", 900, "kN"),
        ("R_SLS", "SLS per påle", 630, "kN"),
        *[(f"{key}_{i}", f"P{i} · {case}", default, "kN")
          for i in range(1, 5)
          for key, case, default in (("R_Ed", "ULS", 900), ("R_SLS", "SLS", 630))],
        ("N_Ed", "Pelare ULS", None, "kN"),
    ],
    "Felslagning": [
        ("felslagning", "Felslagning", "symmetrisk",
         {"ingen": "Ingen", "symmetrisk": "Symmetrisk", "individuell": "Individuell"}),
        ("delta", "Utåt per påle i x-led", 0, "mm"),
        *[(f"d{axis}_{i}", f"P{i} · Δ{axis}", 0, "mm")
          for i in range(1, 5) for axis in "xy"],
        ("tolerans", "Toleransradie", 0, "mm"),
    ],
    "Armering": [
        ("lika", "Samma i X och Y", "ja", {"ja": "Ja", "nej": "Nej"}),
        ("underst", "Underst", "x", {"x": "X-led", "y": "Y-led"}),
        ("phi", "Stångdiameter", 20, "mm"),
        ("n", "Stänger per lager", 8, "st"),
        ("s", "c/c stänger", 100, "mm"),
        ("lager", "Antal lager", 1, "st"),
        ("s_v", "Fritt mellan lager", 25, "mm"),
        ("c_sida", "Täckskikt sidor", 40, "mm"),
    ],
    "Armering Y": [],
    "Sprickvidd (SLS)": [
        ("w_max", "Tillåten sprickvidd", 0.2, "mm"),
        ("b_sprick_x", "Snittbredd X", None, "mm"),
        ("b_sprick_y", "Snittbredd Y", None, "mm"),
        ("varaktighet", "Lastvaraktighet", "lang", {"lang": "Långtid", "kort": "Korttid"}),
        ("vidhaftning", "Vidhäftning", "god", {"god": "God", "slat": "Slät stång"}),
        ("sprickregel", "Sprickavstånd", "EKS12", {"EKS12": "EKS 12: 7ϕ", "EC2": "EC2: 3,4c"}),
    ],
    "Korgarmering": [
        ("korg", "Stående korgbyglar", "ja", {"ja": "Ja", "nej": "Nej"}),
        ("phi_k", "Bygeldiameter", 12, "mm"),
        ("s_k", "Max c/c stående", 300, "mm"),
        ("n_k_x", "Antal byglar X", None, "st"),
        ("n_k_y", "Antal byglar Y", None, "st"),
        ("sammanhallning", "Sammanhållning", "ja", {"ja": "Ja", "nej": "Nej"}),
        ("phi_h", "Liggande diameter", 12, "mm"),
        ("n_k", "Antal nivåer", 1, "st"),
    ],
    "Bottenplatta": [
        ("t_bot", "Plattjocklek", 200, "mm"),
        ("c_ok", "Täckskikt ÖK", 40, "mm"),
        ("phi_nat", "Basnät Ø", 10, "mm"),
        ("s_nat", "Basnät c/c", 100, "mm"),
        ("extra_ok", "Förstärkning ÖK", "nej", {"nej": "Nej", "ja": "X och Y", "x": "X-led", "y": "Y-led"}),
        ("phi_extra", "Extra Ø", 10, "mm"),
        ("s_extra", "Extra c/c", 100, "mm"),
    ],
    "Material": [
        ("betong", "Betongklass", "C40/50", {k: k for k in _BETONG}),
        ("stal", "Armering", "B500B", {k: k for k in _STAL}),
        ("d_g", "Största ballast", 16, "mm"),
    ],
}
GRUPPER["Armering Y"] = [(k+"_y", label+" Y", value, unit)
                         for k, label, value, unit in GRUPPER["Armering"]
                         if k in ("phi", "n", "s", "lager", "s_v")]
STANDARD = {k: default for grupp in GRUPPER.values() for k, _, default, _ in grupp}
MAX_STANGER = 100


def _palavstand(v):
    """Projekterat c/c, inte det större avståndet efter utåtriktad felslagning."""
    if v["paltyp"] == "betong":
        length = v["pallangd"]
        factor = (3 if length < 10 else 4 if length <= 25 else 5)
        if v["verkningssatt"] == "kohesion":
            factor += 1
        # Modellval för kvadratisk påle: använd sidan som referensmått.
        dimension = v["a_0"]
        limit = factor * dimension
        rule = dict(factor=factor, dimension=dimension, source="Hercules 4/2026, 3.3, tabell 3")
    else:
        profile = v["profil"]
        d = PROFILER[profile]
        start = PROFILER["RR75" if profile.startswith("RR") else "RD90"]
        limit = 300 + 500 * (d - start) / (PROFILER["RR220"] - start)
        rule = dict(start=start, dimension=d, end=PROFILER["RR220"], source="Ruukki 3/2014, 4.2")
    return dict(rule, minimum=limit, ok=v["cc"] >= limit)


def med_standard(px):
    """Komplettera indata och anpassa äldre projekt till aktuella fält."""
    v = {**STANDARD, **px}
    if v["n_p"] == 1 and v["h"] is None:
        v["h"] = 570
    v.pop("N_SLS", None)  # Tidigare redovisningsfält, aldrig dimensionerande.
    if "sammanhallning" not in px:
        v["sammanhallning"] = v["korg"]
    if "phi_h" not in px:
        v["phi_h"] = v["phi_k"] if v["korg"] == "ja" else STANDARD["phi_h"]
    return v


def _indata(px):
    if not isinstance(px, dict):
        raise ValueError("Ange endast kända fält för pålfundament.")
    v = med_standard(px)
    if v.keys() - STANDARD.keys():
        raise ValueError("Ange endast kända fält för pålfundament.")
    if type(v["n_p"]) is not int or v["n_p"] not in (1, 2, 4):
        raise ValueError("Ange 1, 2 eller 4 pålar.")
    hidden = ({"profil", "t_p", "a_pl", "t_pl"} if v["paltyp"] == "betong"
              else {"a_0", "pallangd", "verkningssatt"})
    if v["n_p"] == 1:
        for group in ("Laster", "Felslagning", "Pelare / vägg", "Armering", "Sprickvidd (SLS)"):
            hidden.update(k for k, *_ in GRUPPER[group] if k != "c_sida")
        hidden.update(("cc", "u", "t", "d_g", "verkningssatt"))
        if v["extra_ok"] == "nej":
            hidden.update(("phi_extra", "s_extra"))
    else:
        hidden.update(k for k, *_ in GRUPPER["Bottenplatta"])
    planar = v["n_p"] != 4 or v["typ"] == "vagg"
    if planar:
        hidden.update(("y_s", "nodarea", "lika", "underst", "b_sprick_y"))
    for key in ("n_k_x", "n_k_y"):
        if v["n_p"] != 1 or v["korg"] == "nej" or v[key] is None:
            hidden.add(key)
    if v["n_p"] == 1 and v["n_k_x"] is not None and v["n_k_y"] is not None:
        hidden.add("s_k")
    if planar or v["lika"] == "ja":
        hidden.update(k for k, *_ in GRUPPER["Armering Y"])
    if v["korg"] == "nej":
        hidden.update(("phi_k", "s_k"))
    if v["sammanhallning"] == "nej":
        hidden.update(("phi_h", "n_k"))
    if v["lika_laster"] == "nej":
        hidden.update(("R_Ed", "R_SLS"))
    if v["felslagning"] != "symmetrisk":
        hidden.add("delta")
    for i in range(1, 5):
        if i > v["n_p"] or v["felslagning"] != "individuell":
            hidden.update((f"dx_{i}", f"dy_{i}"))
        if i > v["n_p"] or v["lika_laster"] == "ja":
            hidden.update((f"R_Ed_{i}", f"R_SLS_{i}"))
    hidden.update(k for k in ("N_Ed", "y_s", "u", "b_sprick_x", "b_sprick_y") if v[k] is None)
    if v["lager_y"] == 1:
        hidden.add("s_v_y")
    for key, derived in (("L", ("kant_x",)), ("B", ("kant_y",)), ("h", ("alpha_target", "steg"))):
        if v[key] is None:
            hidden.add(key)
        else:
            hidden.update(derived)
    for grupp in GRUPPER.values():
        for k, label, default, unit in grupp:
            if k == "n_p":
                continue
            if k in hidden or (k == "b_y" and v["typ"] == "vagg") or (k == "s_v" and v["lager"] == 1):
                v[k] = default
                continue
            x = v[k]
            if isinstance(unit, dict):
                if not isinstance(x, str) or x not in unit:
                    raise ValueError(f"{label}: ogiltigt val.")
                continue
            if k.startswith(("dx_", "dy_")):
                if type(x) not in (int, float) or not -1e6 <= x <= 1e6:
                    raise ValueError(f"{label}: ange en förskjutning i mm.")
                continue
            if type(x) not in (int, float) or not 0 <= x <= 1e6:
                raise ValueError(f"{label}: ange ett tal mellan 0 och 1 000 000.")
            if not x and not k.startswith("R_SLS") and k not in (
                    "a_p", "steg", "delta", "tolerans", "s_v", "s_v_y", "n_k"):
                raise ValueError(f"{label} måste vara positivt.")
            if k == "n_k":
                if x != int(x) or x > 10:
                    raise ValueError("Ange 0–10 hela sammanhållningsnivåer.")
                v[k] = int(x)
            if k in ("n_k_x", "n_k_y"):
                if x != int(x) or not 2 <= x <= MAX_STANGER:
                    raise ValueError(f"{label}: ange ett heltal mellan 2 och {MAX_STANGER}.")
                v[k] = int(x)
            if k in ("lager", "n", "lager_y", "n_y"):
                limit = 10 if k.startswith("lager") else MAX_STANGER
                if x != int(x) or x > limit:
                    raise ValueError(f"{label}: ange ett heltal mellan 1 och {limit}.")
                v[k] = int(x)
    return v


def _korg(v, length, width, h):
    """Stående byglar tvärs understa dragbandet, liggande par på egna nivåer."""
    standing = v["korg"] == "ja"
    levels = v["n_k"] if v["sammanhallning"] == "ja" else 0
    if not standing and not levels:
        return None
    phi, horizontal = v["phi_k"], v["phi_h"]
    along_x = v["underst"] == "y"
    span, run = (width, length) if along_x else (length, width)
    edge = v["c_sida"] + horizontal/2
    if levels and (min(span, run)/2 <= edge+3*horizontal or h/(levels+1) < 2*horizontal):
        raise ValueError("Sammanhållningen ryms inte. Kontrollera mått, diameter och nivåer.")
    cage = dict(axis="x" if along_x else "y", edge=edge, offsets=[],
                levels=[h*i/(levels+1) for i in range(1, levels+1)])
    if not standing:
        return cage
    inset = v["c_sida"] + phi/2
    extent = span/2 - inset - (3 if v["n_p"] == 1 else 5)*phi
    end = run/2 - inset - (horizontal if levels else phi)
    if min(extent, end-3*phi, h-v["h_ing"]-v["a_p"]-inset-4*phi) <= 0:
        raise ValueError("Korgen ryms inte. Kontrollera mått, täckskikt och bygeldiameter.")
    count = v["n_k_"+cage["axis"]]
    if count is None and 2*extent > (MAX_STANGER-1)*v["s_k"]:
        raise ValueError(f"Öka korgens c/c. Högst {MAX_STANGER} stående byglar kan visas.")
    intervals = count-1 if count is not None else max(1, math.ceil(2*extent/v["s_k"]))
    step = 2*extent/intervals
    if step < phi:
        raise ValueError("Korgbyglar överlappar. Minska antalet eller öka c/c.")
    return dict(cage, end=end, offsets=[-extent+i*step for i in range(intervals+1)], spacing=step)


def rita_faltpale(px):
    """En centrerad påle och två korsande korgriktningar. Ingen dimensionering."""
    v = _indata({"n_p": 1, **px})
    if v["n_p"] != 1:
        raise ValueError("Fältpålefundament har en påle.")
    steel, spacing, a, length, width, _ = _plan(v)
    h, cover, slab = v["h"], v["h_ing"], v["t_bot"]
    if h <= slab + cover:
        raise ValueError("Kontrollera totalhöjd, plattjocklek och ingjutning.")
    # ÖK-nätet fortsätter ut i plattan. Extra stänger visas centrerade under nätet.
    wing = min(length, width)*.14
    top = h-v["c_ok"]
    mesh = []
    for extra, axes in ((False, "xy"), (True, {"nej": "", "ja": "xy", "x": "x", "y": "y"}[v["extra_ok"]])):
        phi = v["phi_extra" if extra else "phi_nat"]
        step = v["s_extra" if extra else "s_nat"]
        for axis in axes:
            run, span = (length, width) if axis == "x" else (width, length)
            margin = v["c_sida"] if extra else -wing
            extent = (span-phi)/2-margin
            end = run/2-margin
            if min(end, extent) <= 0 or step < phi or 2*extent >= MAX_STANGER*step:
                raise ValueError("Kontrollera mått, diameter och c/c för ÖK-armeringen.")
            n = math.floor(2*extent/step)+1
            mesh.append(dict(axis=axis, extra=extra, n=n, step=step, end=end, y=top-phi/2, phi=phi))
            top -= phi
    if top < h-slab:
        raise ValueError("ÖK-armeringen ryms inte i bottenplattan.")
    cage = _korg(v, length, width, h)
    groups = []
    if cage and cage["offsets"]:
        phi = v["phi_k"]
        if top <= cover+v["a_p"]+5*phi:
            raise ValueError("Korgen ryms inte under ÖK-armeringen.")
        for i, group in enumerate((_korg(dict(v, underst="y"), length, width, h), cage)):
            groups.append(dict(axis=group["axis"], offsets=group["offsets"], spacing=group["spacing"],
                               end=group["end"], y=cover+v["a_p"]+(i+.5)*phi, top=top))
    return {"modell": dict(field=True, length=length, width=width, h=h, cover=cover, a=a,
                           steel=steel, spacing=spacing, values=v, nominal=[[0, 0]], cage=cage,
                           cages=groups, mesh=mesh, wing=wing)}


def projektera_tvapal(px, *, forhandsvisa=False):
    """Projektera ett centrerat tvåpålsfundament. Mått i mm, krafter per påle i kN.

    Pållängd i m. paltyp='stal' använder profilens ytterdiameter och a_pl
    som nodmått. Plattans lastfördelning förutsätts, inte verifierad.
    Ange valfria L, B, h i mm. None ger automatisk beräkning per mått.
    Egna planmått ersätter respektive kantmått, egen h ersätter målvinkeln.
    c/c avser projekterade centrum. delta flyttar båda pålar utåt i x-led
    efter höjdvalet, utan att flytta fundamentkant eller övre noder.
    a_p är fritt mått över påltopp/plåt. Stående korg lyfter dragbandet ytterligare phi_k.
    felslagning="individuell": dx_1, dy_1 osv i mm från teoretiska pållägen.
    lika_laster="nej": R_Ed_1, R_SLS_1 osv. N_Ed ersätter endast anliggningslasten.
    Lokal nodjämvikt styr, största ändbehov per band och lastfall.
    u=None (förval) ger en symmetrisk nodzon kring dragbandets tyngdpunkt.
    forhandsvisa=True tillåter en geometri utan lokala resultat vid fel.
    """
    v = _indata(px)
    if v["n_p"] != 2:
        raise ValueError("Använd projektera_fyrapal för fyra pålar.")
    return _tvapal(v, forhandsvisa)


def _plan(v):
    four = v["n_p"] == 4
    steel = v["paltyp"] == "stal"
    field = v["n_p"] == 1
    spacing = (dict(dimension=PROFILER[v["profil"]] if steel else v["a_0"])
               if field else _palavstand(v))
    if steel:
        if 2*v["t_p"] >= spacing["dimension"] or v["a_pl"] < spacing["dimension"]:
            raise ValueError("Kontrollera rörets godstjocklek och tryckplattans sida mot ytterdiametern.")
        if v["t_pl"] >= v["h_ing"]:
            raise ValueError("Ingjutningsdjupet måste rymma plattan och en del av röret.")
    cc, bx, a = 0 if field else v["cc"], v["b_x"], v["a_pl" if steel else "a_0"]
    transverse = cc if four else 0
    if v["L"] is not None:
        v["kant_x"] = (v["L"] - cc - a) / 2
        if v["kant_x"] <= 0:
            raise ValueError("Längden måste ge ett positivt kantavstånd till pålen eller plattan.")
    if v["B"] is not None:
        v["kant_y"] = (v["B"] - transverse - a) / 2
        if v["kant_y"] <= 0:
            raise ValueError("Bredden måste ge ett positivt kantavstånd till pålen eller plattan.")
    length = v["L"] if v["L"] is not None else cc + a + 2*v["kant_x"]
    width = v["B"] if v["B"] is not None else transverse + a + 2*v["kant_y"]
    if field:
        return steel, spacing, a, length, width, None
    by = width if v["typ"] == "vagg" else v["b_y"]
    if cc <= a or bx >= 2*cc or bx > length or by > width or (four and v["typ"] == "pelare" and by >= 2*cc):
        raise ValueError("Kontrollera pålavstånd, pålsida och anliggningsytans mått.")
    if v["delta"] >= v["kant_x"]:
        raise ValueError("Felslagningen når eller passerar fundamentets gavel.")
    if four and v["delta"] >= v["kant_y"]:
        raise ValueError("Felslagningen når eller passerar fundamentets långsida.")
    if not 0 < v["alpha_target"] < 90:
        raise ValueError("Målvinkeln måste ligga mellan 0° och 90°.")
    if v["felslagning"] == "individuell":
        positions = []
        for i, (x, y) in enumerate(_nominella(v), 1):
            x += v[f"dx_{i}"]
            y += v[f"dy_{i}"]
            if abs(x) >= (length-a)/2 or abs(y) >= (width-a)/2:
                raise ValueError(f"P{i}: påle eller platta når fundamentkanten.")
            for j, (px, py) in enumerate(positions, 1):
                if max(abs(x-px), abs(y-py)) < a:
                    raise ValueError(f"P{j} och P{i}: pålar eller plattor överlappar.")
            positions.append((x, y))
    return steel, spacing, a, length, width, by


def _nominella(v):
    half = v["cc"]/2
    if v["n_p"] == 2:
        return [[-half, 0], [half, 0]]
    return [[-half, -half], [half, -half], [half, half], [-half, half]]


def _nodhojd(v, bottom):
    """Lös Auto i modellens indatakopia. Sparade indata behåller u=None."""
    if v["u"] is not None:
        return False
    v["u"] = 2 * (bottom - v["h_ing"])
    if not 0 < v["u"] <= 1e6:
        raise ValueError("Kontrollera nodnivån. Automatisk undre nodhöjd måste vara positiv och högst 1 000 000 mm.")
    return True


def _tvapal(v, forhandsvisa):
    steel, spacing, a, length, width, by = _plan(v)
    cc, bx, cover = v["cc"], v["b_x"], v["h_ing"]

    # Resultanterna av två lika halvor av kontaktytan vid jämnt tryck.
    top = {"N1": [-bx/4, 0, 0], "N2": [bx/4, 0, 0]}
    c = uk_bararmering(v)
    bottom = -_effektiv_hojd(dict(v, h=0, c=c))
    auto_u = _nodhojd(v, bottom)
    h, h0 = v["h"], None
    if h is None:
        ideal = tvapalsfundament_teoretiskt_innan_slagning(
            dict(top, d=cc, alpha_target=v["alpha_target"]))
        z0 = -ideal["geometri"]["nodes"]["N3"][2]
        h0 = z0 + bottom + v["t"]/2
        step = v["steg"]
        if step and not math.isfinite(h0/step):
            raise ValueError("Ange ett större avrundningssteg.")
        h = math.ceil(h0/step)*step if step else h0
    z = h - bottom - v["t"]/2
    if not h <= 1e6 or v["t"] + max(v["u"]+cover, 2*bottom-c) >= h:
        raise ValueError("Kontrollera höjden. Nodzoner och armering måste rymmas i fundamentet.")
    actual_cc = cc + 2*v["delta"]
    angle = math.degrees(math.atan2(z, actual_cc/2 - bx/4))
    if v["h"] is None and not v["steg"] and not v["delta"]:
        angle = v["alpha_target"]
    # Undvik flyttalsbrus när höjden ger exakt gränsvinkel.
    if abs(angle-round(angle)) < 1e-12 and 0 < round(angle) < 90:
        angle = float(round(angle))
    loads, models = lastfall(v, dict(top, d=actual_cc, alpha_target=angle))
    geometry = models["uls"][0]["geometri"]
    nodes = geometry["nodes"]
    # Samma vinkel i det symmetriska tvåpålsfallet. Behåll exakta gränsvärden
    # när vektorberäkningen bara skiljer sig från atan2 genom flyttalsbrus.
    def degrees(value):
        return angle if abs(value-angle) < 1e-10 else value

    angles = [
        dict(strut=ij, joint=ijk,
             theta=degrees(geometry["strut_horizontal_angles"]["alpha"+ij]),
             alpha=degrees(geometry["angles"]["a"+ijk[1:]]))
        for ij, ijk in (("13", "134"), ("24", "243"))
    ]
    alpha_min = min(pair["alpha"] for pair in angles)
    geometry = dict(
        length=length, width=width, h=h, h0=h0, z=z, d=h-bottom, bottom=bottom,
        cover=cover, auto_u=auto_u, by=by, angle=angle, actual_cc=actual_cc, nodes=nodes,
        nominal=_nominella(v), spacing=spacing, angles=angles, angle_check=_nodvinkel(alpha_min),
        a=a, steel=steel, loads=loads, values=v, cage=_korg(v, length, width, h),
    )
    if v["n_p"] == 4:
        return _vaggrader(geometry, models)
    if bottom > cover + v["u"]:
        geometry["node_warning"] = "Dragbandets tyngdpunkt ligger ovanför nodzonen. Kontrollera fritt avstånd och nodhöjd."
    geometry.update(angle=alpha_min, angle_max=max(p["alpha"] for p in angles))
    geometry["angle_check"]["ok"] = all(_nodvinkel(p["alpha"])["ok"] for p in angles)
    stavkrafter(geometry, models)
    uls = loads["uls"]
    diagonal = geometry["members"][uls["diagonal"]]
    tie = geometry["members"][uls["x"]]

    side_cover = (width - (v["n"]-1)*v["s"] - v["phi"]) / 2
    strip = snittbredd(v, "x", width, v["n"], v["s"])
    check = {k: v[k] for k in ("a_0", "t", "u", "b_x", "typ", "phi", "n",
                                "lager", "s", "s_v", "betong", "stal", "d_g", "w_max",
                                "varaktighet", "vidhaftning", "sprickregel")}
    check.update(h=h, c=c, a_0=a, b_y=by, b_fund=width, ovre=True, nodtyp="CCT", theta=diagonal["angle"],
                 theta_min=alpha_min, R_Ed=max(uls["piles"]), N_Ed=uls["total"],
                 C_Ed=-diagonal["uls"], C_h=tie["uls"], T_Ed=tie["uls"], T_SLS=tie["sls"])
    if v["b_sprick_x"] is not None or strip < v["n"]*v["s"]:
        check.update(bredd="manuell", b_sprick=strip)
    geometry.update(side_cover=side_cover, strip=strip, check=check, free=minsta_fria(v["phi"], v["d_g"]))
    try:
        details = Palfundament_kontroll(check)
    except ValueError as exc:
        if not forhandsvisa:
            raise
        return {"modell": dict(geometry, warning=str(exc))}
    details["modell"] = geometry
    return details


def _vaggrader(m, models):
    """Placera ett likadant plant tvåpålsfackverk vid varje pålrad."""
    v = m["values"]
    nodes, angles = {}, []
    # Lokal ordning: övre vänster/höger, undre vänster/höger.
    for row, ids in enumerate(((1, 2, 5, 6), (4, 3, 8, 7))):
        geom = models["uls"][row]["geometri"]
        for i, j in enumerate(ids, 1):
            x, y, z = geom["nodes"][f"N{i}"]
            nodes[f"N{j}"] = [x, y + (row-0.5)*m["actual_cc"], z]
    for i, j, source in ((1, 5, 0), (2, 6, 1), (3, 7, 1), (4, 8, 0)):
        k = j+1 if j % 2 else j-1
        geom = models["uls"][int(i > 2)]["geometri"]
        pair = dict(theta=geom["strut_horizontal_angles"][("alpha13", "alpha24")[source]],
                    alpha=geom["angles"][("a34", "a43")[source]])
        angles.append(dict(pair, strut=f"{i}{j}", joint=f"{i}{j}{k}", axis="x",
                           ok=_nodvinkel(pair["alpha"])["ok"]))
    m.update(four=True, wall=True, nodes=dict(sorted(nodes.items())),
             angles=angles, angle_max=max(p["alpha"] for p in angles))
    m["angle"] = min(p["alpha"] for p in angles)
    m["angle_check"] = _nodvinkel(m["angle"])
    m["angle_check"]["ok"] = all(p["ok"] for p in angles)
    stavkrafter(m, models)
    kontrollera(m, stalnivaer(v))
    return {"modell": m, "per_fackverk": models["uls"][0], "fackverk": models}


def projektera_fyrapal(px):
    """Kvadratiskt pålmönster, centrerad pelare eller vägg och lokala dimensioneringskrafter.

    lika_laster="nej": R_Ed_1, R_SLS_1 osv. N_Ed ersätter endast anliggningslasten.

    typ="vagg": vägg längs Y över hela B, två plana fackverk i X med
    halva anliggningslasten vardera. Lastöverföring i Y kontrolleras inte.
    a_p mäts från påltopp/plåt till UK stående korg eller första bärlager.
    Liggande par vid i·h/(n_k+1).
    u=None (förval) ger en symmetrisk undre nodzon kring fackverksnoden.
    För pelare gäller följande:

    Målvinkeln avser den minsta vinkeln mot ett av de två dragbanden.
    y_s är en gemensam nodnivå från underkant (förval: medel av stålnivåerna).
    Separata lokala kontroller per dragband. Nodarean är ett modellval;
    sexhörningen är enbart en geometrisk jämförelse.
    """
    v = _indata({"n_p": 4, **px})
    if v["n_p"] != 4:
        raise ValueError("Använd projektera_tvapal för två pålar.")
    if v["typ"] == "vagg":
        return _tvapal(v, False)
    steel, spacing, a, length, width, by = _plan(v)
    cc, bx, bottom = v["cc"], v["b_x"], v["y_s"]
    bands = stalnivaer(v)
    if bottom is None:
        bottom = (bands["x"]["center"]+bands["y"]["center"])/2
    if bottom <= v["h_ing"]:
        raise ValueError("Dragbandets centrum måste ligga ovanför påltoppen.")
    auto_u = _nodhojd(v, bottom)
    top = {f"N{i}": [sx*bx/4, sy*by/4, 0]
           for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1)), 1)}
    h, h0 = v["h"], None
    if h is None:
        # cos(alpha_min) = max(rx, ry) / diagonalens längd.
        rx, ry = cc/2-bx/4, cc/2-by/4
        run = max(rx, ry) * math.tan(math.radians(v["alpha_target"]))
        if run <= min(rx, ry) + 1e-10:
            raise ValueError("Målvinkeln ger ingen positiv fackverkshöjd. Öka vinkeln eller ange egen höjd.")
        h0 = math.sqrt(run**2-min(rx, ry)**2) + bottom + v["t"]/2
        step = v["steg"]
        if step and not math.isfinite(h0/step):
            raise ValueError("Ange ett större avrundningssteg.")
        h = math.ceil(h0/step)*step if step else h0
    z = h-bottom-v["t"]/2
    if h > 1e6 or h <= bottom+v["t"]:
        raise ValueError("Kontrollera höjden. Dragbanden ska ligga under den övre tryckzonen.")
    actual = cc+2*v["delta"]
    loads, models = lastfall(v, dict(top, d=actual, cx=0, cy=0, theta=0, h=z))
    details = models["uls"][0]
    geom = details["geometri"]
    nodes = geom["nodes"]
    angles = []
    for i, j in enumerate((5, 6, 7, 8), 1):
        ij = f"{i}{j}"
        theta = geom["strut_horizontal_angles"]["alpha"+ij]
        for k in (5+(i % 4), 5+(i-2) % 4):
            alpha = geom["angles"][f"a{j}{k}"]
            if abs(alpha-round(alpha)) < 1e-12:
                alpha = float(round(alpha))
            angles.append(dict(strut=ij, joint=ij+str(k), theta=theta, alpha=alpha,
                               axis="x" if {j,k} in ({5,6}, {7,8}) else "y", ok=_nodvinkel(alpha)["ok"]))
    low, high = min(p["alpha"] for p in angles), max(p["alpha"] for p in angles)
    limits = _nodvinkel(low)
    limits["ok"] = all(p["ok"] for p in angles)
    details["modell"] = dict(
        four=True, length=length, width=width, h=h, h0=h0, z=z, d=h-bottom, bottom=bottom,
        cover=v["h_ing"], auto_u=auto_u, by=by, angle=low, angle_max=high, actual_cc=actual, nodes=nodes,
        nominal=_nominella(v), spacing=spacing, angles=angles, angle_check=limits, a=a, steel=steel, loads=loads,
        values=v, cage=_korg(v, length, width, h),
    )
    stavkrafter(details["modell"], models)
    kontrollera(details["modell"], bands)
    return details


def foresla_antal(px):
    """Minsta antal per lager för dragbandet vid given diameter, delning och lagerantal.

    Kontrollerar inte nodkapacitet, minimiarmering eller förankring. Ändrar inte px.
    """
    if isinstance(px, dict) and px.get("n_p") == 1:
        raise ValueError("Fältpålefundament har ingen dimensionering.")
    if isinstance(px, dict) and px.get("n_p") == 4:
        model = projektera_fyrapal(px)["modell"]
        if model.get("transverse"):
            raise ValueError(model["transverse"])
        return forslag(model, MAX_STANGER)
    initial = projektera_tvapal(px, forhandsvisa=True)["modell"]
    if initial.get("transverse"):
        raise ValueError(initial["transverse"])
    v, minimum = initial["values"], initial["free"]
    if v["s"] - v["phi"] < minimum:
        raise ValueError(f"Öka c/c till minst {v['phi'] + minimum:g} mm för fritt avstånd i sidled.")
    if v["lager"] > 1 and v["s_v"] < minimum:
        raise ValueError(f"Öka fritt avstånd mellan lagren till minst {minimum:g} mm.")

    # Pröva i stigande ordning. Även böjsnittets bredd och därmed w_k kan ändras.
    last_error = None
    valid = 0
    meets_uls = False
    for n in range(2, MAX_STANGER + 1):
        trial = projektera_tvapal(dict(v, n=n), forhandsvisa=True)
        geometry = trial["modell"]
        if geometry["side_cover"] < v["c_sida"]:
            break
        if "warning" in geometry:
            last_error = geometry["warning"]
            continue
        result = {p["namn"]: p["value"] for p in trial["slutresultat"]["items"]}
        if result["eta_phi"] > 1:
            raise ValueError("Stångdiametern är mindre än tillåtet för dragbandet.")
        valid = n
        if result["A_s_req"] > result["A_s"]:
            continue
        meets_uls = True
        if result["w_k"] <= v["w_max"]:
            return dict(n=n, total=n*v["lager"], area=result["A_s"], wk=result["w_k"],
                        side_cover=geometry["side_cover"], eta=result["eta_ULS"])
    if not valid:
        raise ValueError(last_error or "Två stänger ryms inte med valt c/c och nominellt sidotäckskikt.")
    reason = "sprickbredden (SLS)" if meets_uls else "dragkraften (ULS)"
    raise ValueError(f"Inget förslag klarar {reason}. Prövat upp till {valid} st per lager. "
                     "Prova mindre c/c, större diameter eller fler lager.")
