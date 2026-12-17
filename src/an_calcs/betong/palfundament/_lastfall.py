"""Lokala dimensioneringskrafter och separat global jämförelse i kN."""

import math

from . import fyrpalsfundament_teoretiskt as fyr
from . import tvapalsfundament_teoretiskt as tva
from .fyrpalsfundament_teoretiskt import fyrpalsfundament_teoretiskt_innan_slagning
from .tvapalsfundament_teoretiskt import tvapalsfundament_teoretiskt_innan_slagning


def _flytta(v, model, ids):
    """Flytta bara nedre noder. Väggens båda rader har egna lokala koordinater."""
    geom, forces = model["geometri"], model["krafter"]
    nodes = {key: list(p) for key, p in geom["nodes"].items()}
    n = len(ids)
    solver = fyr if n == 4 else tva
    for i, pile in enumerate(ids, 1):
        p = nodes[f"N{n+i}"]
        p[0] += v[f"dx_{pile}"]
        p[1] += v[f"dy_{pile}"]
        for axis in range(2 if n == 4 else 1):
            top = nodes[f"N{i}"][axis]
            if (p[axis]-top)*top <= 0:
                raise ValueError(f"P{pile}: pålen måste ligga utanför övre noden i {'xy'[axis]}-led.")
    angles = solver._compute_angles(nodes)
    geom.update(nodes=nodes, angles=angles,
                strut_horizontal_angles=solver._compute_strut_horizontal_angles(nodes),
                angle_deltas={k: angle-geom["original_angles"][k] for k, angle in angles.items()},
                lengths={a+b: math.dist(nodes[a], nodes[b]) for a, b in geom["members"]})
    loads = forces["pile_loads"]
    forces["global_equilibrium"] = solver._global_equilibrium(nodes, loads)
    if n == 4:
        local = solver._local_equilibrium(nodes, loads)
        for node, ends in local.items():
            if any(value < -1e-8 for key, value in ends.items() if key.startswith(node)):
                raise ValueError(f"{node}: geometrin ger tryck i ett dragband.")
        forces["member_forces"] = local
        return

    # Lås vertikal jämvikt. Projektera horisontalkraften på bandet och
    # särredovisa återstående tvärkomponent i stället för att ändra R.
    local = forces["member_forces"] = {}
    transverse = forces["transverse"] = {}
    for i, j, k in (("N1", "N3", "N4"), ("N2", "N4", "N3")):
        top, p, other = nodes[i], nodes[j], nodes[k]
        factor = loads[j]/(top[2]-p[2])
        hx, hy = (factor*(top[d]-p[d]) for d in (0, 1))
        ex, ey = ((other[d]-p[d])/math.dist(p, other) for d in (0, 1))
        tie = hx*ex + hy*ey
        if tie < 0:
            raise ValueError("Geometrin ger tryck i ett dragband.")
        local[j] = {i+"-"+j: -factor*math.dist(p, top), j+"-"+k: tie}
        transverse[j] = abs(ex*hy-ey*hx)


def lastfall(v, geometry):
    """Samma geometri i ULS/SLS, men oberoende pålreaktioner även mellan väggrader."""
    n = v["n_p"]
    wall = n == 4 and v["typ"] == "vagg"
    spatial = n == 4 and not wall
    solve = (fyrpalsfundament_teoretiskt_innan_slagning if spatial
             else tvapalsfundament_teoretiskt_innan_slagning)
    # P4 ligger till vänster i andra väggfackverket. Lokalt alltid vänster först.
    groups = [(1, 2, 3, 4)] if spatial else [(1, 2)]
    if wall:
        groups.append((4, 3))
    loads, models = {}, {}
    for case, key in (("uls", "R_Ed"), ("sls", "R_SLS")):
        piles = [v[key] if v["lika_laster"] == "ja" else v[f"{key}_{i}"] for i in range(1, n+1)]
        models[case] = [solve(dict(geometry, pile_loads=[piles[i-1] for i in ids]))
                        for ids in groups]
        transverse = [0.0]*n
        if v["felslagning"] == "individuell":
            for ids, model in zip(groups, models[case]):
                _flytta(v, model, ids)
                for i, pile in enumerate(ids, 3):
                    transverse[pile-1] = model["krafter"].get("transverse", {}).get(f"N{i}", 0)
        systems = [model["krafter"]["global_equilibrium"] for model in models[case]]
        if any(s["rank"] != (20 if spatial else 9) for s in systems):
            raise ValueError("Fackverket saknar full rang. Kontrollera mått och vinkel.")
        norm = math.hypot(*(s["residual_norm"] for s in systems))
        loads[case] = dict(piles=piles, transverse=transverse,
                           governing=piles.index(max(piles))+1, rank=sum(s["rank"] for s in systems),
                           residual=norm, relative=norm/math.hypot(*piles) if any(piles) else None)
        if case == "uls":
            reactions = sum(piles)
            applied = reactions if v["N_Ed"] is None else v["N_Ed"]
            loads[case].update(total=applied, difference=reactions-applied)
    return loads, models


def stavkrafter(m, models):
    """Lokala ändkrafter. Gemensamt dragband dimensioneras för största ändbehovet."""
    v, nodes = m["values"], m["nodes"]
    n, wall = v["n_p"], m.get("wall", False)
    m["individual"] = v["felslagning"] == "individuell"
    m["offsets"] = []
    for i, (x, y) in enumerate(m["nominal"], 1):
        px, py, _ = nodes[f"N{n+i}"]
        dr = math.hypot(px-x, py-y)
        m["offsets"].append(dict(dx=px-x, dy=py-y, dr=dr,
                                 outside=bool(v["tolerans"] and dr > v["tolerans"]+1e-9)))
    if any(max(load["transverse"]) > 1e-8 for load in m["loads"].values()):
        m["transverse"] = ("Tvärkraft utanför dragbandets plan. Endast jämförelse, "
                           "tvärgående lastväg är inte verifierad.")
    ties = [(3, 4)] if n == 2 else [(5, 6), (7, 8)] if wall else [(5, 6), (6, 7), (7, 8), (8, 5)]
    diagonals = [(i, n+i) for i in range(1, n+1)]
    upper = [(i-n, j-n) for i, j in ties]
    order = diagonals + (upper+ties if n == 2 else ties+upper)
    slopes = {p["strut"]: p["theta"] for p in m["angles"]}
    members = m["members"] = []
    for i, j in order:
        start, end = f"N{i}", f"N{j}"
        members.append(dict(start=start, end=end, length=math.dist(nodes[start], nodes[end]),
                            angle=slopes.get(f"{i}{j}", 0)))
    for case, load in m["loads"].items():
        local, comparison = {}, {}
        for row, model in enumerate(models[case]):
            forces = model["krafter"]
            ids = ((1, 2, 5, 6), (4, 3, 8, 7))[row] if wall else range(1, 2*n+1)
            mapping = {f"N{i}": j for i, j in enumerate(ids, 1)}
            for node, ends in forces["member_forces"].items():
                for bar, value in ends.items():
                    a, b = (mapping[k] for k in bar.split("-"))
                    local.setdefault(tuple(sorted((a, b))), {})[mapping[node]] = value
            for key, value in forces["global_equilibrium"]["member_forces"].items():
                a, b = (mapping["N"+i] for i in key[1:])
                comparison[tuple(sorted((a, b)))] = value
        for member, (i, j) in zip(members, order):
            # Övre tryckband är en modellansats, inte okända i LS-systemet.
            top = j <= n
            key = tuple(sorted((i+n, j+n) if top else (i, j)))
            ends = local[key]
            governing = max(ends, key=ends.get)
            member[case] = -ends[governing] if top else ends[governing]
            member[case+"_node"] = f"N{governing}"
            member[case+"_global"] = None if top else comparison[key]
            if i > n:
                member[case+"_ends"] = {f"N{k}": value for k, value in ends.items()}

        # Samma kapacitet inom varje bandriktning, men olika vinklar och ändbehov.
        def stress(i):
            theta = math.radians(members[i]["angle"])
            return -members[i][case]/(m["a"]*math.sin(theta)+v["u"]*math.cos(theta))

        load["diagonal"] = max(range(n), key=stress)
        axes = "x" if n == 2 or wall else "xy"
        for axis in axes:
            candidates = ties if len(axes) == 1 else ties[axes.index(axis)::2]
            i, j = max(candidates, key=lambda pair: members[order.index(pair)][case])
            load[axis] = order.index((i, j))
            load["upper_"+axis] = order.index((i-n, j-n))
