"""Lokala kontroller för symmetriska fyrpålsfundament. Mått i mm, krafter i kN."""

import math

from ._avstand import minsta_fria, snittbredd, uk_bararmering
from .kontroll import _NODER, _armering, _material, _sprickbredd


def stalnivaer(v):
    """Hela undre stånggruppen ligger under den korsande gruppen."""
    bands = {}
    c = uk_bararmering(v)
    axes = "xy" if v["underst"] == "x" else "yx"
    for axis in ("x" if v["typ"] == "vagg" else axes):
        suffix = "_y" if axis == "y" and v["lika"] == "nej" else ""
        band = {key: v[key + suffix] for key in ("phi", "lager", "s", "s_v", "n")}
        height = band["lager"]*band["phi"] + (band["lager"]-1)*band["s_v"]
        band.update(c=c, center=c+height/2, height=height, free=minsta_fria(band["phi"], v["d_g"]))
        bands[axis] = band
        c += height
    return bands


def _band(m, axis, band, n):
    v = m["values"]
    trans = m["width" if axis == "x" else "length"]
    # Armeringsremsorna ligger kvar över de teoretiska pålraderna.
    cc = v["cc"]
    span = (n-1)*band["s"] + band["phi"]
    width = snittbredd(v, axis, trans, n, band["s"])
    side = (trans-cc-span)/2
    data = dict(band, n=n, d=m["h"]-band["center"], side_cover=side, strip=width,
                gap=cc-span, span=span)
    uls = m["members"][m["loads"]["uls"][axis]]
    sls = m["members"][m["loads"]["sls"][axis]]
    params = dict(data, h=m["h"], w_max=v["w_max"], T_Ed=uls["uls"], T_SLS=sls["sls"],
                  d_g=v["d_g"], bredd="manuell", b_sprick=width, varaktighet=v["varaktighet"],
                  vidhaftning=v["vidhaftning"], sprickregel=v["sprickregel"])
    if band["lager"] == 1:
        del params["s_v"]
    q = m["numbers"]
    steps, results, formulas = [], [], []
    area = _armering(params, q["f_yd"], steps, results, formulas)
    try:
        if n < 2 or band["s"] <= band["phi"]:
            raise ValueError("Ange minst två stänger per lager med c/c större än stångdiametern.")
        if data["c"]+data["height"] >= m["h"]-v["t"]:
            raise ValueError("Stånggruppen ryms inte under övre tryckzonen.")
        _sprickbredd(params, area, q["f_ctm"], q["E_cm"], steps, results, formulas)
    except ValueError as exc:
        data["error"] = f"Dragband {axis.upper()}: {exc}"
    data.update({p["namn"]: p["value"] for p in steps+results if isinstance(p["value"], (int, float))})
    data["fits"] = (side >= v["c_sida"] and min(data["a_h"], data["gap"]) >= data["free"]
                    and (band["lager"] == 1 or band["s_v"] >= data["free"]))
    return data


def kontrollera(m, bands):
    v = m["values"]
    fck, fyk, fctm, Ecm, fcd, fyd, nu = _material(dict(v, gamma_c=1.5, gamma_s=1.15, alpha_cc=1))
    wall = m.get("wall", False)
    node = "CCT" if wall else "CTT"
    ki = _NODER[node]
    k0 = 1.10 if m["angle"] >= 55 else 1.0
    limit = k0*ki*nu*fcd
    a, u = m["a"], v["u"]
    uls = m["loads"]["uls"]
    candidates = []
    for i, member in enumerate(m["members"][:4]):
        x, y, _ = m["nodes"][member["start"]]
        px, py, _ = m["nodes"][member["end"]]
        beta = math.atan2(abs(py-y), abs(px-x))
        theta = math.radians(member["angle"])
        base = a*a*math.sin(theta)
        extra = a*u*math.cos(theta)
        areas = {"rektangel": base+extra}
        if not wall:
            areas.update(romb=base+extra/math.sqrt(2) if abs(beta-math.pi/4) < 1e-10 else None,
                         sexhorning=base+extra*(math.cos(beta)+math.sin(beta)))
        results = {}
        for key, area in areas.items():
            stress = -1000*member["uls"]/area if area else None
            results[key] = dict(area=area, stress=stress, eta=stress/limit if area else None)
        candidates.append(dict(beta=math.degrees(beta), areas=results))
    m["projections"] = candidates
    symmetric = not wall and all(c["areas"]["romb"]["area"] for c in candidates)
    model = "rektangel" if wall else v["nodarea"]
    if model == "auto":
        model = "romb" if symmetric else "rektangel"
    m["area_model"] = model
    index = max(range(4), key=lambda i: candidates[i]["areas"][model]["eta"] or math.inf)
    uls["diagonal"] = index
    force = -m["members"][index]["uls"]
    m["areas"] = candidates[index]["areas"]
    chosen = m["areas"][model]
    m["check"] = dict(C_Ed=force, nodtyp=node, R_Ed=max(uls["piles"]), N_Ed=uls["total"])
    if wall:
        m["check"]["N_rad"] = uls["total"]/2
    q = m["numbers"] = dict(f_ck=fck, f_yk=fyk, f_ctm=fctm, E_cm=Ecm, f_cd=fcd, f_yd=fyd,
                            gamma_c=1.5, gamma_s=1.15, alpha_cc=1, nu_prim=nu, k_i=ki, k_0=k0,
                            sigma_Rd=limit, theta_min=m["angle"], beta=candidates[index]["beta"],
                            A_2=chosen["area"], sigma_2=chosen["stress"], sigma_Rd_CCC=nu*fcd,
                            sigma_1=1000*m["check"]["R_Ed"]/a**2)
    if wall:
        # Centrerade tryckremsor utan överlapp eller utstick vid långsidorna.
        q["b_eff"] = min(m["actual_cc"], m["width"]-m["actual_cc"])
        q["A_0"] = v["b_x"]*q["b_eff"]/2
    else:
        q["A_0"] = v["b_x"]*m["by"]/4
    q["sigma_0"] = 1000*uls["total"]/(4*q["A_0"])
    axes = "x" if wall else "xy"
    for axis in axes:
        breadth = q["b_eff"] if wall else v["b_y" if axis == "x" else "b_x"]/2
        area = breadth*v["t"]
        q["A_h"+axis] = area
        q["sigma_h"+axis] = -1000*m["members"][uls["upper_"+axis]]["uls"]/area
    m["bands"] = {axis: _band(m, axis, bands[axis], bands[axis]["n"]) for axis in axes}
    warnings = []
    if not chosen["area"]:
        warnings.append("Romb kräver 45° i plan. Välj rektangel eller jämför sexhörningen.")
    if not v["h_ing"] < m["bottom"] <= v["h_ing"]+u or v["h_ing"]+u >= m["h"]-v["t"]:
        warnings.append("Kontrollera nodnivå och nodhöjd. Noden ska ligga i zonen och zonerna ska vara åtskilda.")
    if any(b["center"] > v["h_ing"]+u for b in bands.values()):
        warnings.append("En stångtyngdpunkt ligger ovanför nodzonen.")
    m["node_warning"] = " ".join(warnings)
    m["checks"] = {}
    for key in ("1", "2", "0", *("h"+axis for axis in axes)):
        stress = q["sigma_"+key]
        rd = limit if key in ("1", "2") else q["sigma_Rd_CCC"]
        comparison = m.get("transverse") or (key == "2" and (model == "sexhorning" or warnings))
        m["checks"][key] = dict(eta=stress/rd if stress is not None else None,
                                ok=None if comparison else stress <= rd)


def forslag(m, maximum):
    """Pröva aktiva riktningar vid fast nodnivå; antalet påverkar inte stålnivåerna."""
    result = {}
    for axis, band in m["bands"].items():
        if band["phi"] < 8 or band["a_h"] < band["free"] or (
                band["lager"] > 1 and band["s_v"] < band["free"]):
            raise ValueError(f"{axis.upper()}: kontrollera diameter och fria avstånd.")
    for n in range(2, maximum+1):
        for axis, band in m["bands"].items():
            if axis in result:
                continue
            trial = _band(m, axis, band, n)
            if not trial["fits"]:
                raise ValueError(f"{axis.upper()}: inget förslag ryms som klarar ULS och SLS. "
                                 "Prova annat c/c, fler lager eller större diameter.")
            if not trial.get("error") and trial["eta_ULS"] <= 1 and trial["eta_w"] <= 1:
                result[axis] = dict(n=n, total=n*trial["lager"], area=trial["A_s"], wk=trial["w_k"],
                                    side_cover=trial["side_cover"], eta=trial["eta_ULS"])
        if len(result) == len(m["bands"]):
            return dict(bands=result)
        if m["values"]["lika"] == "ja":
            result.clear()
    raise ValueError("Inget armeringsförslag inom tillåtet antal stänger.")
