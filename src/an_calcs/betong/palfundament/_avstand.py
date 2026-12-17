"""Avstånd och nivåer för armering i pålfundament."""


def uk_bararmering(v):
    """Från fundamentets UK till första bärlagrets undersida."""
    return v["h_ing"] + v["a_p"] + (v["phi_k"] if v["korg"] == "ja" else 0)


def minsta_fria(phi, dg):
    """Fria avstånd mellan parallella stänger, EC2 8.2(2)."""
    return max(phi, dg + 5, 20)
