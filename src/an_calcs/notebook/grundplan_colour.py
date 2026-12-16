"""Visual grouping only; input values and engineering results are never changed."""

import copy
import json
import math
from .grundplan_lengths import intensity_data
from .grundplan_canvas import DEFAULT_BOUNDS, valid_coordinate
import re
from bisect import bisect_right
from .grundplan_loads import line_loads
from .grundplan_types import CATEGORIES as FOOTING_CATEGORIES, footing_category


# ColorBrewer Set3 (12 classes), kept at its original strength in every view.
PALETTE = ["#8dd3c7", "#ffffb3", "#bebada", "#fb8072", "#80b1d3", "#fdb462",
           "#b3de69", "#fccde5", "#d9d9d9", "#bc80bd", "#ccebc5", "#ffed6f"]
PATTERNS = ("plain", "bands", "dots", "cross", "horizontal", "vertical")
RESULT_BOUNDS = {"s": [2, 5, 10], "k": [10000, 20000, 50000],
                 "K_point": [10000, 50000, 100000], "K_line": [10000, 50000, 100000], "K_area": [10000, 20000, 50000]}
DEFAULT_SETTINGS = {"enabled": False, "category": "t", "secondary": None, "categories": None, "phase": "brott", "edit_type": "pad",
                    "show_legend": True, "include_only_h": False,
                    "bounds": {"pad": [100, 200, 400], "wall": [100, 200, 400]},
                    "result_bounds": RESULT_BOUNDS,
                    "colors": {}, "styles": {}, "legend": {"x": .65, "y": .08, "size": 300}}
CATEGORIES = {"sultyp": "Sultyp", "t": "Tjocklek t", "b": "Bredd bₓ", "l": "Längd bᵧ", "B_x": "Pelare/vägg Bₓ", "B_y": "Pelare Bᵧ", "V": "Vertikallast V", "isolering": "Isolering",
              "s": "Sättning s", "k": "Ytstyvhet k", "K": "Styvhet (vald form)"}
PHASES = {"brott": "Brott", "bruk": "Bruk", "EQU": "EQU"}
LOAD_FIELDS = {"brott": "F_vy", "bruk": "F_vy_bruk", "EQU": "V_Ed_EQU"}
INSULATION_GROUPS = [
    ("1", "Med isolering · inget bidrag"),
    ("0", "Utan isolering · inget bidrag"),
    ("x", "Utan isolering · bidrag i X_g"),
    ("y", "Utan isolering · bidrag i Y_g"),
    ("xy", "Utan isolering · bidrag i X_g och Y_g"),
]


def _finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def _result_value(tag, category):
    result = tag.get("settlement") or {}
    return result.get("display_value", result.get("K")) if category == "K" else result.get(category)


def _result_kind(tag, category):
    if category != "K": return category
    result = tag["settlement"]
    form = result.get("display_form", "linje" if result["model"] == "VS" else "punkt")
    return {"yta": "K_area", "linje": "K_line", "punkt": "K_point"}[form]


def validate_settings(settings, *, coordinate_bounds=DEFAULT_BOUNDS):
    if not isinstance(settings, dict) or set(settings) - set(DEFAULT_SETTINGS):
        raise ValueError("Ogiltiga inställningar för färggruppering.")
    result = {**copy.deepcopy(DEFAULT_SETTINGS), **copy.deepcopy(settings)}
    for name in ("enabled", "show_legend", "include_only_h"):
        if type(result[name]) is not bool:
            raise ValueError(f"{name} måste vara True eller False.")
    for name, choices in (("category", CATEGORIES), ("phase", PHASES), ("edit_type", ("pad", "wall"))):
        if not isinstance(result[name], str) or result[name] not in choices:
            raise ValueError("Okänt val för färggruppering: " + name + ".")
    secondary = result["secondary"]
    if secondary is not None and (not isinstance(secondary, str) or secondary not in CATEGORIES
                                  or secondary == result["category"]):
        raise ValueError("Välj olika giltiga kategorier för färggruppering.")
    categories = result["categories"]
    if categories is not None:
        if (not isinstance(categories, list) or not 1 <= len(categories) <= len(CATEGORIES)
                or any(not isinstance(name, str) or name not in CATEGORIES for name in categories)
                or len(set(categories)) != len(categories)):
            raise ValueError("Välj minst en av de tillgängliga kategorierna utan upprepningar.")
        result["categories"] = selected_categories(result)
        result["category"] = result["categories"][0]
        result["secondary"] = result["categories"][1] if len(categories) > 1 else None
    bounds = result["bounds"]
    if not isinstance(bounds, dict) or set(bounds) != {"pad", "wall"}:
        raise ValueError("Ange separata intervallgränser för punktlaster och linjelaster.")
    for values in bounds.values():
        if (not isinstance(values, list) or not 1 <= len(values) <= 20
                or not all(_finite(value) for value in values)
                or any(a >= b for a, b in zip(values, values[1:]))):
            raise ValueError("Ange 1–20 ändliga intervallgränser i stigande ordning.")
    result_bounds = result["result_bounds"]
    if not isinstance(result_bounds, dict) or set(result_bounds) - set(RESULT_BOUNDS):
        raise ValueError("Okända intervall för sättning/styvhet.")
    result["result_bounds"] = {**copy.deepcopy(RESULT_BOUNDS), **result_bounds}
    for values in result["result_bounds"].values():
        if (not isinstance(values, list) or not 1 <= len(values) <= 20
                or not all(_finite(value) and value > 0 for value in values)
                or any(a >= b for a, b in zip(values, values[1:]))):
            raise ValueError("Ange 1–20 positiva intervallgränser i stigande ordning för sättning/styvhet.")
    colors = result["colors"]
    if (not isinstance(colors, dict) or len(colors) > 5000
            or any(not isinstance(key, str) or not 1 <= len(key) <= 1000
                   or not isinstance(value, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value)
                   for key, value in colors.items())):
        raise ValueError("Välj giltiga färger i formatet #RRGGBB.")
    result["colors"] = {key: value.lower() for key, value in colors.items()}
    styles = result["styles"]
    if (not isinstance(styles, dict) or len(styles) > 100
            or any(not isinstance(scope, str) or not 1 <= len(scope) <= 80
                   or not isinstance(mapping, dict) for scope, mapping in styles.items())):
        raise ValueError("Ogiltiga sparade gruppmarkeringar.")
    if (any(len(mapping) > 5000 for mapping in styles.values())
            or any(not isinstance(key, str) or not 1 <= len(key) <= 1000
                   or type(index) is not int or not 0 <= index < 5000
                   for mapping in styles.values() for key, index in mapping.items())
            or any(len(set(mapping.values())) != len(mapping) for mapping in styles.values())):
        raise ValueError("Ogiltiga sparade gruppmarkeringar.")
    legend = result["legend"]
    if (not isinstance(legend, dict) or set(legend) != {"x", "y", "size"}
            or any(not valid_coordinate(legend[axis], axis, coordinate_bounds) for axis in ("x", "y"))
            or not _finite(legend["size"]) or not 150 <= legend["size"] <= 900):
        raise ValueError("Legendens placering ska vara inom ritningen och storleken 150–900.")
    return result


def number_key(value):
    # Same stable key in Python and JavaScript, independent of decimal separator.
    mantissa, exponent = format(float(value) if value else 0., ".12e").split("e")
    return mantissa + "e" + str(int(exponent))


def palette_color(index):
    return PALETTE[index % len(PALETTE)]


def selected_categories(settings):
    """Canonical order preserves colours regardless of selection order, including old projects."""
    selected = settings.get("categories") or [settings["category"], settings.get("secondary")]
    return [name for name in CATEGORIES if name in selected]


def style_scope(settings):
    categories = selected_categories(settings)
    return "+".join(categories) + (":" + settings["phase"] if "V" in categories else "")


def _alternate_styles(automatic, custom_slots):
    """Keep automatic styles unless their base colour is reserved by a custom choice."""
    size = len(PALETTE)
    reserved = {slot % size for slot in custom_slots.values()}
    if not reserved:
        return {}
    available = set(range(size)) - reserved
    alternatives, conflicts = {}, []
    occupied = set(custom_slots.values())
    for key, slot in automatic.items():
        if slot % size in reserved:
            conflicts.append((slot, key))
        else:
            occupied.add(slot)
    # When all colours are reserved, reuse the palette with distinct patterns.
    next_slot = 0 if available else size
    allowed = available or reserved
    for slot, key in sorted(conflicts):
        next_slot = max(next_slot, slot - slot % size)
        while next_slot in occupied or next_slot % size not in allowed:
            next_slot += 1
        alternatives[key] = next_slot
        next_slot += 1
    return alternatives


def _decorate(groups, settings):
    # Only occupied groups in the current view consume styles. Keep their plain
    # colours where possible, then fill all 12 plain slots before using patterns.
    saved = settings.get("styles", {}).get(style_scope(settings), {})
    custom_colours = settings["colors"]
    active = [group for group in groups if group["count"] and group["kind"] not in {"special", "omitted"}]
    mapping = {}
    start = 0
    while active:
        end = start + len(PALETTE)
        retained = {group["key"]: saved[group["key"]] for group in active
                    if group["key"] in saved and start <= saved[group["key"]] < end}
        used = set(retained.values())
        pending = [group for group in active if group["key"] not in retained]
        next_index = start
        for group in pending[:min(len(active), len(PALETTE)) - len(retained)]:
            while next_index in used:
                next_index += 1
            retained[group["key"]] = next_index
            used.add(next_index)
        mapping.update(retained)
        active = [group for group in pending if group["key"] not in mapping]
        start = end
    palette_positions = {colour: position for position, colour in enumerate(PALETTE)}
    custom_slots = {}
    for group in groups:
        key = group["key"]
        position = palette_positions.get(custom_colours.get(key, "").lower())
        if group["count"] and group["kind"] != "omitted" and position is not None:
            base_batch = mapping.get(key, 0) // len(PALETTE)
            custom_slots[key] = base_batch * len(PALETTE) + position
    alternatives = _alternate_styles({key: slot for key, slot in mapping.items() if key not in custom_colours},
                                     custom_slots)
    for group in groups:
        key = group["key"]
        index = mapping.get(key)
        display_index = alternatives.get(key, index)
        if group["kind"] == "omitted":
            color = "#ffffff"
        elif group["kind"] == "special":
            color = custom_colours.get(key, "#d5dde1")
        else:
            color = custom_colours.get(key) or (palette_color(display_index) if display_index is not None else "#d5dde1")
        # Persist the original style so the group can reclaim it if the colour is freed.
        batch = (display_index or 0) // len(PALETTE)
        group.update(color=color, background=color, style_index=index,
                     pattern=PATTERNS[1 + (batch - 1) % (len(PATTERNS) - 1)] if batch else "plain",
                     pattern_variant=(batch - 1) // (len(PATTERNS) - 1) if batch else 0)


def remember_styles(tags, settings):
    """Persist styles for occupied groups in the current grouping."""
    result = copy.deepcopy(settings)
    scope = style_scope(settings)
    result["styles"][scope] = {group["key"]: group["style_index"] for group in group_data(tags, settings)["groups"]
                               if group["count"] and group["style_index"] is not None}
    return result


def _colour_scope(key):
    """Find the grouping and load phase encoded in a saved colour key."""
    try:
        parts = json.loads(key[6:]) if key.startswith("combo:") else [key]
    except ValueError:
        return None
    if not isinstance(parts, list) or not all(isinstance(part, str) for part in parts):
        return None
    categories, phase = [], None
    for part in parts:
        category, _, suffix = part.partition(":")
        if category == "missing":
            continue
        if category == "V":
            phase = suffix.split(":")[0]
            if phase not in PHASES:
                return None
        categories.append("K" if category.startswith("K_") else category)
    if not categories or any(category not in CATEGORIES for category in categories):
        return None
    return tuple(categories), phase


def _memberships(data):
    groups = {}
    for ident, group in data["assignments"].items():
        if group["kind"] != "omitted":
            groups.setdefault(group["key"], set()).add(ident)
    return groups


def _geometry_parts(group):
    return tuple(part["key"] for part in group.get("parts", [group])
                 if part["key"].partition(":")[0] in {"t", "b", "l", "B_x", "B_y"})


def update_group_colours(tags, settings, *, previous=None):
    """Retire empty colours and carry the style of a whole group to an empty target."""
    result = copy.deepcopy(settings)
    selected = tuple(selected_categories(settings))
    current_scope = (selected, settings["phase"] if "V" in selected else None)
    scopes = {current_scope}
    scopes.update(scope for key in result["colors"] if (scope := _colour_scope(key)) is not None)
    # Saved automatic styles can belong to a grouping other than the one displayed.
    for scope in result["styles"]:
        categories, _, phase = scope.partition(":")
        names = tuple(categories.split("+"))
        if all(name in CATEGORIES for name in names) and ("V" not in names or phase in PHASES):
            scopes.add((names, phase or None))
    occupied_keys = set()
    for categories, phase in sorted(scopes, key=lambda scope: (scope[0], scope[1] or "")):
        # A temporarily hidden H-only group is still eligible in its own grouping.
        scoped = {**settings, "categories": categories, "phase": phase or settings["phase"],
                  "include_only_h": True}
        after_data = group_data(tags, scoped)
        after = _memberships(after_data)
        occupied_keys.update(after)
        scope = style_scope(scoped)
        styles = {key: slot for key, slot in result["styles"].get(scope, {}).items() if key in after}
        if scope in result["styles"]:
            result["styles"][scope] = styles
        if previous is None:
            continue
        old_data = group_data(previous, scoped)
        before = _memberships(old_data)
        emptied = {frozenset(ids): key for key, ids in before.items() if key not in after}
        if not emptied:
            continue
        old_groups = {group["key"]: group for group in old_data["groups"]}
        new_groups = {group["key"]: group for group in after_data["groups"]}
        for key, members in after.items():
            if key in before or (old_key := emptied.get(frozenset(members))) is None:
                continue
            if _geometry_parts(old_groups[old_key]) == _geometry_parts(new_groups[key]):
                continue
            # A saved override for a vacant target belongs to its former members.
            if old_key in settings["colors"]:
                result["colors"][key] = settings["colors"][old_key]
            else:
                result["colors"].pop(key, None)
            slot = old_groups[old_key]["style_index"]
            if slot is not None and not any(index == slot and other != key for other, index in styles.items()):
                styles[key] = slot
                result["styles"][scope] = styles
    result["colors"] = {key: colour for key, colour in result["colors"].items() if key in occupied_keys}
    return result


def _geometry_value(tag, category):
    values = tag["values"]
    value = values.get(category)
    if category in {"B_x", "B_y"} and (not _finite(value) or value <= 0):
        return None
    return value


def group_data(tags, settings):
    """Return groups with counts and tag assignments, including every interval."""
    categories = selected_categories(settings)
    include_h = (settings.get("include_only_h", False) and not set(categories) & {"t", "b", "l"}
                 and ("V" not in categories or settings["phase"] == "EQU"))
    # Filter before combining categories, so excluded footings create no group
    # or palette slot and every remaining footing has an assignment in each part.
    tags = [tag for tag in tags if not tag["values"].get("inaktiv")
            and (include_h or not tag["values"].get("endast_h_stabilitet"))
            and all(_finite(_result_value(tag, name)) for name in categories if name in {"s", "k", "K"})]
    if len(categories) > 1:
        parts = [group_data(tags, {**settings, "categories": [name]}) for name in categories]
        order = [{group["key"]: i for i, group in enumerate(part["groups"])} for part in parts]
        pairs = {}
        for tag in tags:
            pair = tuple(part["assignments"][tag["id"]]["key"] for part in parts)
            pairs.setdefault(pair, []).append(tag["id"])
        groups, assignments = [], {}
        for pair in sorted(pairs, key=lambda pair: tuple(order[i][key] for i, key in enumerate(pair))):
            key = "combo:" + json.dumps(pair, separators=(",", ":"))
            group = {"key": key, "count": len(pairs[pair]), "kind": "combination", "unit": "", "categories": categories,
                     "parts": [parts[i]["assignments"][pairs[pair][0]] for i in range(len(categories))]}
            groups.append(group)
            for ident in pairs[pair]:
                assignments[ident] = group
        _decorate(groups, settings)
        return {"groups": groups, "assignments": assignments}
    category, phase = categories[0], settings["phase"]
    groups, assignments = [], {}
    def make(key, **data):
        group = {"key": key, "count": 0, **data}
        groups.append(group)
        return group
    by_key = {}
    if category == "sultyp":
        for kind, label in FOOTING_CATEGORIES.items():
            by_key[kind] = make("sultyp:" + kind, label=label, kind="footing_type", unit="", category=kind)
    elif category == "isolering":
        for suffix, label in INSULATION_GROUPS:
            # Keep the original 1/0 keys for saved insulated/no-contribution colours.
            by_key[suffix] = make("isolering:" + suffix, label=label, kind="insulation", unit="")
    elif category in {"s", "k", "K"}:
        for kind in (("K_point", "K_line", "K_area") if category == "K" else (category,)):
            if category == "K" and not any(_result_kind(tag, category) == kind for tag in tags):
                continue
            bounds = settings.get("result_bounds", {}).get(kind, RESULT_BOUNDS[kind])
            for index in range(len(bounds) + 1):
                low, high = bounds[index - 1] if index else None, bounds[index] if index < len(bounds) else None
                key = f"{kind}:{number_key(low) if low is not None else '*'}:{number_key(high) if high is not None else '*'}"
                by_key[kind, index] = make(key, kind="result", result_kind=kind, low=low, high=high,
                    symbol={"s": "s", "k": "k", "K_line": "K_linje", "K_point": "K_punkt", "K_area": "k"}[kind],
                    unit={"s": "mm", "k": "kN/m²/m", "K_line": "kN/m/m", "K_point": "kN/m", "K_area": "kN/m²/m"}[kind])
    elif category == "V":
        for kind in ("pad", "wall"):
            if not any(line_loads(tag["values"]) == (kind == "wall") for tag in tags):
                continue
            bounds = settings["bounds"][kind]
            for index in range(len(bounds) + 1):
                low = bounds[index - 1] if index else None
                high = bounds[index] if index < len(bounds) else None
                key = f"V:{phase}:{kind}:{number_key(low) if low is not None else '*'}:{number_key(high) if high is not None else '*'}"
                by_key[kind, index] = make(key, kind=kind, low=low, high=high, unit="kN/m" if kind == "wall" else "kN")
    else:
        if category in {"l", "B_y"} and any(footing_category(tag) == "wall" for tag in tags):
            by_key["omitted"] = make(category + ":wall", label="", kind="omitted", unit="")
        unique = sorted({_geometry_value(tag, category) for tag in tags
                         if (category in {"B_x", "B_y"} or not tag["values"].get("endast_h_stabilitet"))
                         and _finite(_geometry_value(tag, category))
                         and (category not in {"l", "B_y"} or footing_category(tag) != "wall")})
        for value in unique:
            key = category + ":" + number_key(value)
            if key not in by_key:
                by_key[key] = make(key, value=value, unit="mm" if category in {"B_x", "B_y"} else "m", kind="geometry")
    special = {}
    for tag in tags:
        values = tag["values"]
        if category in {"s", "k", "K"}:
            kind, value = _result_kind(tag, category), _result_value(tag, category)
            group = by_key[kind, bisect_right(settings.get("result_bounds", {}).get(kind, RESULT_BOUNDS[kind]), value)]
            group["count"] += 1
            assignments[tag["id"]] = group
            continue
        if category == "sultyp":
            group = by_key[footing_category(tag)]
            group["count"] += 1
            assignments[tag["id"]] = group
            continue
        if category == "isolering":
            insulated = not values.get("endast_h_stabilitet") and values.get("isolering") is True
            direction = ("x" if values.get("glid_x") else "") + ("y" if values.get("glid_y") else "")
            group = by_key["1" if insulated else direction or "0"]
            group["count"] += 1
            assignments[tag["id"]] = group
            continue
        if category in {"l", "B_y"} and footing_category(tag) == "wall":
            group = by_key["omitted"]
            group["count"] += 1
            assignments[tag["id"]] = group
            continue
        value = _geometry_value(tag, category)
        if category == "V":
            name = LOAD_FIELDS[phase]
            value = (intensity_data(values) or {}).get("current", {}).get(name, values.get(name))
        if not _finite(value):
            key = "missing"
            if key not in special:
                group = make(key, label="Ej angivet" if category in {"B_x", "B_y"} else "Saknar värde", kind="special", unit="")
                special[key] = group
            group = special[key]
        elif category == "V":
            kind = "wall" if line_loads(values) else "pad"
            group = by_key[kind, bisect_right(settings["bounds"][kind], value)]
        else:
            group = by_key[category + ":" + number_key(value)]
        group["count"] += 1
        assignments[tag["id"]] = group
    _decorate(groups, settings)
    return {"groups": groups, "assignments": assignments}
