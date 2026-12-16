"""Valfria Jupyter-vyer. Beräkningsmodulerna importerar aldrig detta paket."""

__all__ = ["Grundplan", "Palfundament"]


def __getattr__(name):
    if name == "Grundplan":
        from .grundplan import Grundplan

        return Grundplan
    if name == "Palfundament":
        from .palfundament import Palfundament

        return Palfundament
    raise AttributeError(name)
