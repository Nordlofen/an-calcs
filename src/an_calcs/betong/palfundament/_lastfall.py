"""Lokala dimensioneringskrafter och separat global jämförelse i kN."""

import math

from .fyrpalsfundament_teoretiskt import fyrpalsfundament_teoretiskt_innan_slagning
from .tvapalsfundament_teoretiskt import tvapalsfundament_teoretiskt_innan_slagning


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
    for case, key, total in (("uls", "R_Ed", "N_Ed"), ("sls", "R_SLS", "N_SLS")):
        piles = [v[key] if v["lika_laster"] == "ja" else v[f"{key}_{i}"] for i in range(1, n+1)]
        models[case] = [solve(dict(geometry, pile_loads=[piles[i-1] for i in ids]))
                        for ids in groups]
        systems = [model["krafter"]["global_equilibrium"] for model in models[case]]
        if any(s["rank"] != (20 if spatial else 9) for s in systems):
            raise ValueError("Fackverket saknar full rang. Kontrollera mått och vinkel.")
        norm = math.hypot(*(s["residual_norm"] for s in systems))
        applied = sum(piles) if v[total] is None else v[total]
        loads[case] = dict(piles=piles, total=applied, difference=sum(piles)-applied,
                           governing=piles.index(max(piles))+1, rank=sum(s["rank"] for s in systems),
                           residual=norm, relative=norm/math.hypot(*piles) if any(piles) else None)
    return loads, models


def stavkrafter(m, models):
    """Lokala ändkrafter. Gemensamt dragband dimensioneras för största ändbehovet."""
    v, nodes = m["values"], m["nodes"]
    n, wall = v["n_p"], m.get("wall", False)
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

        # Geometrin och kapaciteten är identiska inom varje riktning. Maxreaktionen
        # styr därför även anslutande diagonal och band. ULS och SLS kan styra olika.
        p = load["governing"]
        load["diagonal"] = p-1
        for i, j in ties:
            if n+p in (i, j):
                axis = "x" if nodes[f"N{i}"][1] == nodes[f"N{j}"][1] else "y"
                load[axis] = order.index((i, j))
                load["upper_"+axis] = order.index((i-n, j-n))
