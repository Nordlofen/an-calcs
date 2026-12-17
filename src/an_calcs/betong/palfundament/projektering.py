"""Symmetrisk tvåpålsplint med centrerad, jämnt belastad anliggningsyta."""

import math

from ._avstand import minsta_fria
from .kontroll import Palfundament_kontroll, _effektiv_hojd, _INGJUTNING, _BETONG, _STAL, _nodvinkel
from .tvapalsfundament_teoretiskt import tvapalsfundament_teoretiskt_innan_slagning


# Ruukki 3/2014, tabell 2.13. Begränsa profilvalen till intervallet i 4.2.
DIAMETRAR = {75: 76.1, 90: 88.9, 115: 114.3, 140: 139.7, 170: 168.3, 220: 219.1}
PROFILER = {f"{serie}{nr}": d for serie in ("RR", "RD")
            for nr, d in DIAMETRAR.items() if serie == "RR" or nr >= 90}

# Namn, etikett, förval, enhet eller val.
GRUPPER = {
    "Grundgeometri": [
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
        ("u", "Undre nodhöjd", 80, "mm"),
    ],
    "Pelare / vägg": [
        ("typ", "Överbyggnad", "pelare", {"pelare": "Pelare", "vagg": "Vägg"}),
        ("b_x", "Mått i x-led", 500, "mm"),
        ("b_y", "Mått i y-led", 500, "mm"),
    ],
    "Pålreaktioner": [
        ("R_Ed", "ULS per påle", 900, "kN"),
        ("R_SLS", "SLS per påle", 630, "kN"),
    ],
    "Felslagning": [
        ("delta", "Utåt per påle i x-led", 0, "mm"),
    ],
    "Armering": [
        ("phi", "Stångdiameter", 20, "mm"),
        ("n", "Stänger per lager", 8, "st"),
        ("s", "c/c stänger", 100, "mm"),
        ("lager", "Antal lager", 1, "st"),
        ("s_v", "Fritt mellan lager", 25, "mm"),
        ("c_sida", "Täckskikt sidor", 40, "mm"),
    ],
    "Material": [
        ("betong", "Betongklass", "C40/50", {k: k for k in _BETONG}),
        ("stal", "Armering", "B500B", {k: k for k in _STAL}),
        ("d_g", "Största ballast", 16, "mm"),
        ("w_max", "Tillåten sprickbredd", 0.2, "mm"),
    ],
}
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


def _indata(px):
    if not isinstance(px, dict) or set(px) - STANDARD.keys():
        raise ValueError("Ange endast kända fält för tvåpålsfundament.")
    v = {**STANDARD, **px}
    hidden = ({"profil", "t_p", "a_pl", "t_pl"} if v["paltyp"] == "betong"
              else {"a_0", "pallangd", "verkningssatt"})
    for key, derived in (("L", ("kant_x",)), ("B", ("kant_y",)), ("h", ("alpha_target", "steg"))):
        if v[key] is None:
            hidden.add(key)
        else:
            hidden.update(derived)
    for grupp in GRUPPER.values():
        for k, label, default, unit in grupp:
            if k in hidden or (k == "b_y" and v["typ"] == "vagg") or (k == "s_v" and v["lager"] == 1):
                v[k] = default
                continue
            x = v[k]
            if isinstance(unit, dict):
                if not isinstance(x, str) or x not in unit:
                    raise ValueError(f"{label}: ogiltigt val.")
                continue
            if type(x) not in (int, float) or not 0 <= x <= 1e6:
                raise ValueError(f"{label}: ange ett tal mellan 0 och 1 000 000.")
            if not x and k not in ("steg", "delta", "R_SLS", "s_v"):
                raise ValueError(f"{label} måste vara positivt.")
            if k in ("lager", "n"):
                limit = 10 if k == "lager" else MAX_STANGER
                if x != int(x) or x > limit:
                    raise ValueError(f"{label}: ange ett heltal mellan 1 och {limit}.")
                v[k] = int(x)
    return v


def projektera_tvapal(px, *, forhandsvisa=False):
    """Projektera ett centrerat tvåpålsfundament. Mått i mm, krafter per påle i kN.

    Pållängd i m. paltyp='stal' använder profilens ytterdiameter och a_pl
    som nodmått. Plattans lastfördelning förutsätts, inte verifierad.
    Ange valfria L, B, h i mm. None ger automatisk beräkning per mått.
    Egna planmått ersätter respektive kantmått, egen h ersätter målvinkeln.
    c/c avser projekterade centrum. delta flyttar båda pålar utåt i x-led
    efter höjdvalet, utan att flytta fundamentkant eller övre noder.
    Kontrollens u är ett separat antaget nodmått, inte stånggruppens höjd.
    forhandsvisa=True tillåter en geometri utan lokala resultat vid fel.
    """
    v = _indata(px)
    steel = v["paltyp"] == "stal"
    spacing = _palavstand(v)
    if steel:
        if 2*v["t_p"] >= spacing["dimension"] or v["a_pl"] < spacing["dimension"]:
            raise ValueError("Kontrollera rörets godstjocklek och tryckplattans sida mot ytterdiametern.")
        if v["t_pl"] >= v["h_ing"]:
            raise ValueError("Ingjutningsdjupet måste rymma plattan och en del av röret.")
    cc, bx, a = v["cc"], v["b_x"], v["a_pl" if steel else "a_0"]
    cover = v["h_ing"]
    if v["L"] is not None:
        v["kant_x"] = (v["L"] - cc - a) / 2
        if v["kant_x"] <= 0:
            raise ValueError("Längden måste vara större än c/c plus pålens eller plattans sida.")
    if v["B"] is not None:
        v["kant_y"] = (v["B"] - a) / 2
        if v["kant_y"] <= 0:
            raise ValueError("Bredden måste vara större än pålens eller plattans sida.")
    length = v["L"] if v["L"] is not None else cc + a + 2*v["kant_x"]
    width = v["B"] if v["B"] is not None else a + 2*v["kant_y"]
    by = width if v["typ"] == "vagg" else v["b_y"]
    if cc <= a or bx >= 2*cc or bx > length or by > width:
        raise ValueError("Kontrollera pålavstånd, pålsida och anliggningsytans mått.")
    if v["delta"] >= v["kant_x"]:
        raise ValueError("Felslagningen når eller passerar fundamentets gavel.")
    side_cover = (width - (v["n"]-1)*v["s"] - v["phi"]) / 2
    strip = min(width, v["n"]*v["s"])
    if not 0 < v["alpha_target"] < 90:
        raise ValueError("Målvinkeln måste ligga mellan 0° och 90°.")

    # Resultanterna av två lika halvor av kontaktytan vid jämnt tryck.
    top = {"N1": [-bx/4, 0, 0], "N2": [bx/4, 0, 0]}
    bottom = -_effektiv_hojd(dict(v, h=0, c=cover))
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
    if not h <= 1e6 or v["t"] + max(v["u"]+cover, 2*bottom-cover) >= h:
        raise ValueError("Kontrollera höjden. Nodzoner och armering måste rymmas i fundamentet.")
    actual_cc = cc + 2*v["delta"]
    angle = math.degrees(math.atan2(z, actual_cc/2 - bx/4))
    if v["h"] is None and not v["steg"] and not v["delta"]:
        angle = v["alpha_target"]
    # Undvik flyttalsbrus när höjden ger exakt gränsvinkel.
    if abs(angle-round(angle)) < 1e-12 and 0 < round(angle) < 90:
        angle = float(round(angle))
    model = tvapalsfundament_teoretiskt_innan_slagning(
        dict(top, d=actual_cc, alpha_target=angle, Rz=v["R_Ed"]))
    eq = model["krafter"]["global_equilibrium"]
    if eq["rank"] != 9 or not eq["residual_norm"] <= 1e-8*v["R_Ed"]:
        raise ValueError("Fackverket är inte i jämvikt. Kontrollera mått och vinkel.")
    forces = eq["member_forces"]
    tie = forces["N34"]
    # Den horisontella strävan sluter kraftparet i de övre noderna.
    ratio = v["R_SLS"]/v["R_Ed"]
    geometry = model["geometri"]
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
    rows = []
    for i, j, force in [(1, 3, forces["N13"]), (2, 4, forces["N24"]),
                         (1, 2, -tie), (3, 4, tie)]:
        start, end = f"N{i}", f"N{j}"
        rows.append(dict(start=start, end=end, length=math.dist(nodes[start], nodes[end]),
                         uls=force, sls=force*ratio, angle=angles[i-1]["theta"] if j-i == 2 else 0))
    check = {k: v[k] for k in ("a_0", "t", "u", "b_x", "typ", "R_Ed", "phi", "n",
                                "lager", "s", "s_v", "betong", "stal", "d_g", "w_max")}
    check.update(h=h, c=cover, a_0=a, b_y=by, b_fund=width, ovre=True, nodtyp="CCT", theta=angles[0]["theta"],
                 theta_min=alpha_min, N_Ed=2*v["R_Ed"], C_Ed=-forces["N13"], C_h=tie,
                 T_Ed=tie, T_SLS=tie*ratio)
    if strip < v["n"]*v["s"]:
        check.update(bredd="manuell", b_sprick=strip)
    geometry = dict(
        length=length, width=width, h=h, h0=h0, z=z, d=h-bottom, bottom=bottom,
        cover=cover, by=by, angle=angle, actual_cc=actual_cc, nodes=nodes,
        spacing=spacing, angles=angles, angle_check=_nodvinkel(alpha_min),
        side_cover=side_cover, strip=strip, a=a, steel=steel,
        members=rows, check=check, free=minsta_fria(v["phi"], v["d_g"]), values=v,
    )
    try:
        details = Palfundament_kontroll(check)
    except ValueError as exc:
        if not forhandsvisa:
            raise
        return {"modell": dict(geometry, warning=str(exc))}
    details["modell"] = geometry
    return details


def foresla_antal(px):
    """Minsta antal per lager för dragbandet vid given diameter, delning och lagerantal.

    Kontrollerar inte nodkapacitet, minimiarmering eller förankring. Ändrar inte px.
    """
    initial = projektera_tvapal(px, forhandsvisa=True)["modell"]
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
