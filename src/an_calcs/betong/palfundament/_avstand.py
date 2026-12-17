"""Avstånd och nivåer för armering i pålfundament."""


def uk_bararmering(v):
    """Från fundamentets UK till första bärlagrets undersida."""
    return v["h_ing"] + v["a_p"] + (v["phi_k"] if v["korg"] == "ja" else 0)


def minsta_fria(phi, dg):
    """Fria avstånd mellan parallella stänger, EC2 8.2(2)."""
    return max(phi, dg + 5, 20)


def snittbredd(v, axis, transverse, n, spacing):
    """Centrera på den teoretiska pålraden utan utstick eller dubbelräkning."""
    limit = min(transverse-v["cc"], v["cc"]) if v["n_p"] == 4 else transverse
    chosen = v["b_sprick_"+axis]
    if chosen is None:
        return min(n*spacing, limit)
    if chosen > limit:
        raise ValueError(f"Snittbredd {axis.upper()} får vara högst {limit:g} mm för att rymmas "
                         "inom fundamentet utan överlapp.")
    return chosen
