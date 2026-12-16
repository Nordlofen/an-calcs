"""Fria avstånd mellan parallella stänger, EC2 8.2(2)."""


def minsta_fria(phi, dg):
    return max(phi, dg + 5, 20)
