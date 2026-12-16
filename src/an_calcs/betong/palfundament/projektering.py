"""Symmetrisk tvåpålsplint med centrerad, jämnt belastad anliggningsyta."""

import math

from .kontroll import Palfundament_kontroll, _effektiv_hojd, _INGJUTNING, _BETONG, _STAL
from .tvapalsfundament_teoretiskt import tvapalsfundament_teoretiskt_innan_slagning


# Namn, etikett, förval, enhet eller val.
GRUPPER = {
    "Grundgeometri": [
        ("cc", "c/c pålar", 1500, "mm"),
        ("alpha_target", "Målvinkel", 58, "°"),
    ],
    "Fundament": [
        ("a_0", "Pålsida", 300, "mm"),
        ("kant_x", "Från pålkant till gavel", 250, "mm"),
        ("kant_y", "Från pålkant till långsida", 250, "mm"),
        ("steg", "Avrundning uppåt", 50, "mm"),
        ("t", "Övre tryckzon t", 150, "mm"),
        ("u", "Undre nodhöjd u", 80, "mm"),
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
    ],
    "Material": [
        ("betong", "Betongklass", "C40/50", {k: k for k in _BETONG}),
        ("stal", "Armering", "B500B", {k: k for k in _STAL}),
        ("d_g", "Största ballast", 16, "mm"),
        ("w_max", "Tillåten sprickbredd", 0.2, "mm"),
    ],
}
STANDARD = {k: default for grupp in GRUPPER.values() for k, _, default, _ in grupp}


def _indata(px):
    if not isinstance(px, dict) or set(px) - STANDARD.keys():
        raise ValueError("Ange endast kända fält för tvåpålsfundament.")
    v = {**STANDARD, **px}
    for grupp in GRUPPER.values():
        for k, label, default, unit in grupp:
            if (k == "b_y" and v["typ"] == "vagg") or (k == "s_v" and v["lager"] == 1):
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
                limit = 10 if k == "lager" else 100
                if x != int(x) or x > limit:
                    raise ValueError(f"{label}: ange ett heltal mellan 1 och {limit}.")
                v[k] = int(x)
    return v


def projektera_tvapal(px):
    """Projektera ett centrerat tvåpålsfundament. Mått i mm, krafter per påle i kN.

    c/c avser projekterade centrum. delta flyttar båda pålar utåt i x-led
    efter höjdvalet, utan att flytta fundamentkant eller övre noder.
    Kontrollens u är ett separat antaget nodmått, inte stånggruppens höjd.
    """
    v = _indata(px)
    cc, bx, a = v["cc"], v["b_x"], v["a_0"]
    length, width = cc + a + 2*v["kant_x"], a + 2*v["kant_y"]
    by = width if v["typ"] == "vagg" else v["b_y"]
    if cc <= a or bx >= 2*cc or bx > length or by > width:
        raise ValueError("Kontrollera pålavstånd, pålsida och anliggningsytans mått.")
    if v["delta"] >= v["kant_x"]:
        raise ValueError("Felslagningen når eller passerar fundamentets gavel.")
    if v["n"]*v["s"] > width:
        raise ValueError("Dragbandets remsbredd n × s är större än fundamentbredden.")
    if not 0 < v["alpha_target"] < 90:
        raise ValueError("Målvinkeln måste ligga mellan 0° och 90°.")

    # Resultanterna av två lika halvor av kontaktytan vid jämnt tryck.
    top = {"N1": [-bx/4, 0, 0], "N2": [bx/4, 0, 0]}
    ideal = tvapalsfundament_teoretiskt_innan_slagning(
        dict(top, d=cc, alpha_target=v["alpha_target"]))
    z0 = -ideal["geometri"]["nodes"]["N3"][2]
    bottom = -_effektiv_hojd(dict(v, h=0))
    h0 = z0 + bottom + v["t"]/2
    step = v["steg"]
    if step and not math.isfinite(h0/step):
        raise ValueError("Ange ett större avrundningssteg.")
    h = math.ceil(h0/step)*step if step else h0
    z = h - bottom - v["t"]/2
    if not h <= 1e6 or v["t"] + max(v["u"]+_INGJUTNING, 2*bottom-_INGJUTNING) >= h:
        raise ValueError("Kontrollera höjden. Nodzoner och armering måste rymmas i fundamentet.")
    actual_cc = cc + 2*v["delta"]
    angle = math.degrees(math.atan2(z, actual_cc/2 - bx/4))
    if not step and not v["delta"]:
        angle = v["alpha_target"]
    model = tvapalsfundament_teoretiskt_innan_slagning(
        dict(top, d=actual_cc, alpha_target=angle, Rz=v["R_Ed"]))
    eq = model["krafter"]["global_equilibrium"]
    if eq["rank"] != 9 or not eq["residual_norm"] <= 1e-8*v["R_Ed"]:
        raise ValueError("Fackverket är inte i jämvikt. Kontrollera mått och vinkel.")
    forces = eq["member_forces"]
    tie = forces["N34"]
    # Den horisontella strävan sluter kraftparet i de övre noderna.
    ratio = v["R_SLS"]/v["R_Ed"]
    nodes = model["geometri"]["nodes"]
    rows = []
    for i, j, force in [(1, 3, forces["N13"]), (2, 4, forces["N24"]),
                         (1, 2, -tie), (3, 4, tie)]:
        start, end = f"N{i}", f"N{j}"
        rows.append(dict(start=start, end=end, length=math.dist(nodes[start], nodes[end]),
                         uls=force, sls=force*ratio, angle=angle if j-i == 2 else 0))
    check = {k: v[k] for k in ("a_0", "t", "u", "b_x", "typ", "R_Ed", "phi", "n",
                                "lager", "s", "s_v", "betong", "stal", "d_g", "w_max")}
    check.update(h=h, b_y=by, b_fund=width, ovre=True, nodtyp="CCT", theta=angle,
                 theta_min=angle, N_Ed=2*v["R_Ed"], C_Ed=-forces["N13"], C_h=tie,
                 T_Ed=tie, T_SLS=tie*ratio)
    details = Palfundament_kontroll(check)
    dr = {p["namn"]: p["value"] for p in details["delresultat"]["items"]}
    details["modell"] = dict(
        length=length, width=width, h=h, h0=h0, z=z, d=dr["d"], bottom=bottom,
        cover=_INGJUTNING, by=by, angle=angle, actual_cc=actual_cc, nodes=nodes,
        members=rows, check=check, free=dr["a_min"], values=v,
    )
    return details
