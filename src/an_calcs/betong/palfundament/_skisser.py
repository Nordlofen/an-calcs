"""Måttskisser i plan och snitt. Endast presentation, inga beräkningsresultat."""

import math


_BLA = "#185da9"
_ROD = "#b83e28"
_GRON = "#00756b"
_KANT = "#527184"
_GRA = "#edf2f5"


def _tal(v, key):
    t = float(str(v[key]).replace(",", "."))
    if not math.isfinite(t) or t <= 0:
        raise ValueError(f"Ange ett positivt mått för {key}.")
    return t


def _mm(x):
    return f"{x:g}".replace(".", ",")


class _Skiss:
    def __init__(self, hojd, titel):
        self.delar = [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 {hojd}" '
            f'role="img" aria-label="{titel}" style="font:14px sans-serif">'
            f'<title>{titel}</title><rect width="360" height="{hojd}" fill="white" rx="4"/>'
        ]

    def svg(self):
        return "".join(self.delar) + "</svg>"

    def ruta(self, x, y, w, h, fill=_GRA, kant=_KANT):
        self.delar.append(f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" '
                          f'fill="{fill}" stroke="{kant}"/>')

    def linje(self, x, y, X, Y, farg=_KANT, bredd=1, streck=False):
        dash = ' stroke-dasharray="4 3"' if streck else ''
        self.delar.append(f'<path d="M{x:g} {y:g}L{X:g} {Y:g}" fill="none" '
                          f'stroke="{farg}" stroke-width="{bredd:g}"{dash}/>')

    def punkt(self, x, y, radie=4, farg=_BLA):
        self.delar.append(f'<circle cx="{x:g}" cy="{y:g}" r="{radie:g}" fill="{farg}"/>')

    def text(self, x, y, text, farg=_GRON, storlek=14, ankare="middle"):
        self.delar.append(f'<text x="{x:g}" y="{y:g}" fill="{farg}" font-size="{storlek}" '
                          f'font-weight="600" text-anchor="{ankare}">{text}</text>')

    def pil(self, x, y, X, Y, farg=_GRON, dubbel=False):
        self.linje(x, y, X, Y, farg, 1.3)
        vinkel = math.atan2(Y - y, X - x)
        for i in range(2 if dubbel else 1):
            for a in (vinkel - 0.39, vinkel + 0.39):
                self.linje(X, Y, X - 6 * math.cos(a), Y - 6 * math.sin(a), farg, 1.6)
            x, y, X, Y = X, Y, x, y
            vinkel += math.pi


def undre(v):
    """Schematisk lokal nod med inmatad lutning, höjd och pålsida."""
    a, u = _tal(v, "a_0"), _tal(v, "u")
    tom = not str(v["theta"]).strip()
    grad = 55 if tom else _tal(v, "theta")
    if grad > 90:
        raise ValueError("Lutningen får vara högst 90°.")
    # Begränsa flacka lutningar i skissen så att måttpilarna får plats.
    t = math.radians(max(32, grad))
    bild = _Skiss(238, "Undre nod, pålreaktion och diagonal i snitt")
    w = min(142, max(66, 104 * a / 270))
    hojd = min(72, max(20, w * u / a))
    x, y = 124, 167 - hojd / 2
    bild.ruta(20, 32, 320, 148)
    bild.ruta(x-w/2, 167, w, 37, "#dce5eb")
    bild.ruta(x-w/2, 167-hojd, w, hojd, "#cde6ff", "none")
    dx, dy = math.cos(t), -math.sin(t)
    langd = min((319-x)/max(dx, 0.001), (y-34)/max(-dy, 0.001))
    X, Y = x + langd*dx, y + langd*dy
    bild.linje(x, y, X, Y, "#facbbd", 24)
    bild.linje(x, y, X, Y, _ROD, 3.2)
    bild.pil(X, Y, x + 0.66*langd*dx, y + 0.66*langd*dy, _ROD)
    bild.text(X, Y-13, 'C<tspan baseline-shift="sub" font-size="10">Ed</tspan>', _ROD)
    if v["nodtyp"] == "CCC":
        bild.linje(x, y, 323, y, _KANT, streck=True)
    else:
        bild.linje(x-38, y, 324, y, _BLA, 3)
        bild.text(281, y+20, "Dragband", _BLA, 13)
    bild.punkt(x, y)
    bild.delar.append(f'<path d="M{x+29} {y} A29 29 0 0 0 {x+29*dx} {y+29*dy}" '
                      f'stroke="{_GRON}" stroke-width="1.7" fill="none"/>')
    bild.text(x+42, y-7, "θ")
    bild.pil(x, 201, x, 165)
    bild.text(x+22, 191, 'R<tspan baseline-shift="sub" font-size="10">Ed</tspan>')
    for Y in (167-hojd, 167):
        bild.linje(31, Y, x-w/2, Y, _GRON)
    bild.pil(38, 167-hojd, 38, 167, dubbel=True)
    bild.text(26, y+4, "u")
    for X in (x-w/2, x+w/2):
        bild.linje(X, 204, X, 217)
    bild.pil(x-w/2, 214, x+w/2, 214, dubbel=True)
    bild.text(x, 232, f"a₀ = {_mm(a)} mm")
    bild.text(275, 217, "Princip, θ ej angiven" if tom else f"θ = {_mm(grad)}°", _KANT, 13)
    return bild.svg()


def ovre(v):
    """Snitt längs den övre strävan och tvärsnitt genom nodens tryckzon."""
    vagg = v["typ"] == "vagg"
    t, bx = _tal(v, "t"), _tal(v, "b_x")
    b = _tal(v, "b_fund" if vagg else "b_y")
    typ = "Vägg" if vagg else "Pelare"
    bild = _Skiss(218, f"{typ}, övre CCC-nod och tryckzonens tvärsnitt")
    bredd = min(116, max(64, bx * 0.184))
    x = 75 - bredd / 2
    w = min(104, max(50, b * 0.21))
    h = min(77, max(14, w * t / b))
    y = 73 + h/2
    bild.ruta(8, 73, 179, 91)
    bild.text(75, 14, f'b<tspan baseline-shift="sub" font-size="10">x</tspan> = {_mm(bx)} mm', storlek=13)
    bild.pil(x, 23, x+bredd, 23, dubbel=True)
    bild.ruta(x, 30, bredd, 43, "#dce5eb")
    bild.ruta(x, 73, bredd, h, "#ffdfd2", "none")
    bild.linje(x, 73, x+bredd, 73, _ROD, 2)
    bild.pil(75, 34, 75, 67, _ROD)
    bild.text(83, 50, 'N<tspan baseline-shift="sub" font-size="10">Ed</tspan>', _ROD, ankare="start")
    bild.text(58, 60, "A₀", _ROD, 12)
    bild.linje(75, y, 36, 159, _ROD, 3)
    bild.pil(180, y, 75, y, _ROD)
    bild.punkt(75, y, 4, _ROD)
    bild.text(158, 60, 'C<tspan baseline-shift="sub" font-size="10">h</tspan>', _ROD)
    bild.ruta(265-w/2, 73, w, h, "#ffdfd2", _ROD)
    bild.pil(265-w/2, 66, 265+w/2, 66, dubbel=True)
    bild.text(265, 30, "Fundamentbredd" if vagg else "Pelarbredd", _KANT, 13)
    bild.text(265, 55, f'b<tspan baseline-shift="sub" font-size="10">y</tspan> = {_mm(b)} mm', storlek=13)
    bild.pil(275+w/2, 73, 275+w/2, 73+h, dubbel=True)
    bild.text(288+w/2, y+4, "t")
    bild.text(265, 73+h+19, f"t = {_mm(t)} mm", storlek=13)
    bild.text(96, 204, f"{typ}, längdsnitt", _KANT, 13)
    bild.text(266, 204, "Tvärsnitt vid nod", _KANT, 13)
    return bild.svg()


def _stanger(v):
    n, m = v["n"], v["lager"]
    if not (2 <= n <= 100 and 1 <= m <= 20):
        raise ValueError("Skissen visar 2–100 stänger per lager och 1–20 lager.")
    s, phi = _tal(v, "s"), _tal(v, "phi")
    if s <= phi:
        raise ValueError("Centrumavståndet måste överstiga diametern.")
    return n, m, s, phi


def plan(v):
    n, m, s, phi = _stanger(v)
    auto = v["bredd"] == "auto"
    bredd = n*s if auto else _tal(v, "b_sprick")
    bild = _Skiss(161, "Dragband mellan två pålar, ett lager i plan")
    skala = 87 / max(bredd, (n-1)*s+phi, 600)
    halv = skala * bredd / 2
    bild.ruta(13, 26, 305, 102)
    bild.ruta(57, 77-halv, 217, 2*halv, "#c8eee4", "none")
    for x in (57, 274):
        bild.ruta(x-25, 52, 50, 50, "#dce5eb")
    for i in range(n):
        y = 77 + (i-(n-1)/2) * s * skala
        bild.linje(27, y, 305, y, _BLA, max(0.55, phi * skala))
    for y in (77-halv, 77+halv):
        bild.linje(274, y, 343, y, _GRON, streck=True)
    bild.pil(336, 77-halv, 336, 77+halv, dubbel=True)
    bild.text(166, 17, ("n × s" if auto else "Vald bredd") + f" = {_mm(bredd)} mm")
    bild.text(166, 150, f"Plan  /  {m} × {n} Ø{_mm(phi)}   c/c {_mm(s)}", _BLA)
    return bild.svg()


def snitt(v):
    n, m, s, phi = _stanger(v)
    b = n*s if v["bredd"] == "auto" else _tal(v, "b_sprick")
    h, c, d = (_tal(v, k) for k in ("h", "c", "d"))
    if d >= h or c+phi >= h or (n-1)*s+phi > b:
        raise ValueError("Kontrollera b, h, c, d och stånggruppens bredd.")
    # Principsektion: separata skalor i sid- och höjdled för läsbara mått.
    w, hojd = min(224, max(165, 255*b/h)), 142
    skala = w/b
    x, y = 176 - w/2, 102 - hojd/2
    botten, hoger = y+hojd, x+w
    radie = min(max(2.6, phi*skala/2), s*skala*0.4, 4, 40/m)
    tack = max(15, min(32, hojd*c/h))
    ytterst = botten - tack - radie
    # Lagren illustreras kring tyngdpunkten. Exakta lageravstånd är inte indata.
    steg = min(72 / max(1, m-1), max(10, 2*hojd*(h-c-phi/2-d)/h / max(1, m-1)))
    tyngdpunkt = ytterst - (m-1)*steg/2
    bild = _Skiss(210, "Rektangulärt böjsnitt med armering, täckskikt och effektiv höjd")
    bild.ruta(x, y, w, hojd)
    bild.ruta(x+0.5, y+0.5, max(0,w-1), hojd*0.16, "#ffdfd2", "none")
    if w >= 81 and hojd >= 105:
        bild.text(176, y+hojd*0.08+4, "Tryckzon", _ROD, 12)
    bild.linje(x-5, y+hojd*0.16, hoger+5, y+hojd*0.16, _KANT, streck=True)
    for j in range(m):
        for i in range(n):
            bild.punkt(176+(i-(n-1)/2)*s*skala, ytterst-j*steg, radie)
    bild.pil(x, y-7, hoger, y-7, dubbel=True)
    bild.text(176, y-15, f"b = {_mm(b)} mm", storlek=13)
    for Y in (y, botten):
        bild.linje(x-19, Y, x, Y)
    bild.pil(x-15, y, x-15, botten, dubbel=True)
    bild.text(x-27, 105, "h")
    for Y in (y, tyngdpunkt):
        bild.linje(hoger, Y, hoger+21, Y)
    bild.pil(hoger+16, y, hoger+16, tyngdpunkt, dubbel=True)
    bild.text(hoger+28, (y+tyngdpunkt)/2+4, "d")
    for Y in (botten-tack, botten):
        bild.linje(hoger, Y, hoger+52, Y)
    bild.pil(hoger+46, botten-tack-15, hoger+46, botten-tack)
    bild.pil(hoger+46, botten+15, hoger+46, botten)
    bild.text(hoger+57, botten-tack/2+4, "c")
    fel = m == 1 and not math.isclose(h-c-phi/2, d, abs_tol=1e-8)
    bild.text(176, 202, "Kontrollera d = h − c − ϕ/2" if fel else "Principsektion, ej skalenlig",
              _ROD if fel else _KANT, 12)
    return bild.svg()
