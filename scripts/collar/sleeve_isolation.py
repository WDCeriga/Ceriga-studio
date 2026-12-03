from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy import ndimage
from scipy.spatial import ConvexHull


def sleeve_silhouette(drawing: Image.Image, side: str) -> tuple[np.ndarray, np.ndarray | None]:
    """The sleeve with its hem bands, and the body it joins when a whole garment is shown."""
    ink = np.asarray(drawing.convert("L")) < 168
    # Dashed stitching is not a boundary: only closed regions separated by solid lines count.
    solid, count = ndimage.label(ndimage.binary_dilation(ink), np.ones((3, 3)))
    sizes = np.bincount(solid.ravel())
    sizes[0] = 0
    barrier = ink & (sizes >= max(80, ink.sum() * .02))[solid]
    silhouette = ndimage.binary_fill_holes(ndimage.binary_closing(barrier, iterations=2))
    parts, total = ndimage.label(silhouette)
    if not total:
        raise ValueError("No plausible sleeve found. Include a visible sleeve opening and armhole.")
    silhouette = parts == 1 + int(np.argmax(np.bincount(parts.ravel())[1:]))
    regions, total = ndimage.label(silhouette & ~barrier)
    if not total:
        raise ValueError("No plausible sleeve found. Include a visible sleeve opening and armhole.")
    areas = np.bincount(regions.ravel())
    areas[0] = 0
    columns = np.flatnonzero(silhouette.any(axis=0))
    left, width = int(columns[0]), int(np.ptp(columns))
    body = regions == int(np.argmax(areas))
    body_columns = np.flatnonzero(body.any(axis=0))
    centre = (float(body_columns.mean()) - left) / max(width, 1)
    beside = []
    for label in range(1, total + 1):
        if areas[label] < silhouette.sum() * .004:
            continue
        x = np.flatnonzero((regions == label).any(axis=0))
        if side != "right" and x[-1] < body_columns[0] + width * .06 or side == "right" and x[0] > body_columns[-1] - width * .06:
            beside.append(label)
    if .35 < centre < .65 and beside and np.ptp(body_columns) < width * .9:
        sleeve = ndimage.binary_closing(np.pad(np.isin(regions, beside), 12), iterations=8)[12:-12, 12:-12] & ~body
        parts, total = ndimage.label(sleeve)
        return ndimage.binary_fill_holes(parts == 1 + int(np.argmax(np.bincount(parts.ravel())[1:]))), body
    return silhouette, None


def propose_sleeve(drawing: Image.Image, side: str) -> dict:
    import cv2

    sleeve, body = sleeve_silhouette(drawing, side)
    if sleeve.sum() < sleeve.size * .003:
        raise ValueError("No plausible sleeve found. Include a visible sleeve opening and armhole.")
    contour = max(cv2.findContours(sleeve.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
    length = cv2.arcLength(contour, True)
    for step in range(8, 60):
        corners = cv2.approxPolyDP(contour, length * step / 1000, True)[:, 0, :].astype(float)
        if len(corners) <= 4:
            break
    if len(corners) < 3:
        raise ValueError("The sleeve armhole and opening could not be told apart; adjust the marked edges")
    edges = [(corners[i], corners[(i+1) % len(corners)]) for i in range(len(corners))]
    middle = lambda edge: (edge[0] + edge[1]) / 2
    if body is not None:
        rows, columns = np.nonzero(body)
        target = np.array([columns.mean(), rows.mean()])
        near = lambda edge: float(np.linalg.norm(middle(edge) - target))
    else:
        inward = np.array([1.0, -.35]) if side != "right" else np.array([-1.0, -.35])
        near = lambda edge: -float(middle(edge) @ inward)
    armhole = min(edges, key=near)
    free = [edge for edge in edges if not any(np.array_equal(p, q) for p in edge for q in armhole)] or [edge for edge in edges if edge is not armhole]
    # Hem stitching or a cuff seam runs along the opening, so it is the strongest evidence of which edge that is.
    ink = np.asarray(drawing.convert("L")) < 168
    inside = ink & ndimage.binary_erosion(sleeve, iterations=5)
    def hem(edge):
        band = np.zeros(sleeve.shape, np.uint8)
        cv2.line(band, tuple(np.round(edge[0]).astype(int).tolist()), tuple(np.round(edge[1]).astype(int).tolist()), 1, max(9, round(length * .045)))
        return float((inside & (band > 0)).sum() / max(np.linalg.norm(edge[1] - edge[0]), 1))
    others = [edge for edge in edges if edge is not armhole]
    marked = max(others, key=hem)
    far = max(free, key=lambda edge: float(np.linalg.norm(middle(edge) - middle(armhole))))
    cuff = marked if hem(marked) > 1.2 and hem(marked) > hem(far) * 2 else far
    shared = [p for p in cuff if any(np.array_equal(p, q) for q in armhole)]
    if shared:
        # A short sleeve whose underarm seam is nearly nothing: keep a short underarm edge.
        pull = lambda p, edge: p + (edge[0] if np.array_equal(p, edge[1]) else edge[1]) * .06 - p * .06
        armhole = tuple(pull(p, armhole) if any(np.array_equal(p, q) for q in shared) else p for p in armhole)
    order = lambda edge: np.array(sorted(edge, key=lambda p: p[1]))
    outline = cv2.approxPolyDP(contour, length * .002, True)[:, 0, :].astype(float)
    if len(outline) > 60:
        outline = outline[np.linspace(0, len(outline) - 1, 60).astype(int)]
    size = np.array(drawing.size)
    return {"outline": (outline / size).tolist(), "armhole": (order(armhole) / size).tolist(),
            "cuff": (order(cuff) / size).tolist(), "confidence": "low", "side": side}


def geometry_points(value: object, minimum: int = 2) -> list[list[float]]:
    if not isinstance(value, (list, tuple)) or not minimum <= len(value) <= 64:
        raise ValueError("Sleeve isolation needs a visible perimeter, armhole and opening")
    if any(not isinstance(point, (list, tuple)) or len(point) != 2 or any(
        isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number) or not 0 <= number <= 1
        for number in point
    ) for point in value):
        raise ValueError("Invalid sleeve isolation coordinates")
    return [list(point) for point in value]


def isolate_sleeve(drawing: Image.Image, guidance: dict) -> tuple[Image.Image, Image.Image, dict]:
    outline = np.array(geometry_points(guidance.get("outline"), 3)) * drawing.size
    armhole = np.array(geometry_points(guidance.get("armhole"))) * drawing.size
    cuff = np.array(geometry_points(guidance.get("cuff"))) * drawing.size
    ink = np.asarray(drawing.convert("L")) < 168
    if ink.sum() < 20 or np.linalg.norm(armhole[-1] - armhole[0]) < 8:
        raise ValueError("No plausible sleeve with a visible attachment was identified")
    radius = max(3, round(max(drawing.size) * .012))
    distance, nearest = ndimage.distance_transform_edt(~ink, return_indices=True)

    def snap(points: np.ndarray) -> np.ndarray:
        snapped = []
        for horizontal, vertical in points:
            column = int(np.clip(round(horizontal), 0, drawing.width - 1))
            row = int(np.clip(round(vertical), 0, drawing.height - 1))
            snapped.append([nearest[1, row, column], nearest[0, row, column]] if distance[row, column] <= radius else [column, row])
        return np.array(snapped)

    outline, armhole, cuff = snap(outline), snap(armhole), snap(cuff)
    region_image = Image.new("L", drawing.size)
    ImageDraw.Draw(region_image).polygon([tuple(point) for point in outline], fill=255)
    proposed = np.asarray(region_image) > 0
    seam = Image.new("L", drawing.size)
    ImageDraw.Draw(seam).line([tuple(point) for point in armhole], fill=255, width=3)
    barrier = ndimage.binary_closing(ink, iterations=2) | (np.asarray(seam) > 0)
    labels, count = ndimage.label(~barrier)
    sizes = np.bincount(labels.ravel())
    overlap = np.bincount(labels[proposed].ravel(), minlength=len(sizes))
    border_labels = np.unique(np.concatenate((labels[0], labels[-1], labels[:, 0], labels[:, -1])))
    selected = (overlap / np.maximum(sizes, 1) >= .55) & (overlap > 4)
    selected[border_labels] = False
    selected[0] = False
    interior = selected[labels]
    envelope = ndimage.binary_dilation(proposed, iterations=radius)
    whole = ndimage.binary_fill_holes(ndimage.binary_dilation(interior, iterations=3))
    fabric = whole & envelope
    recovered = False
    if float((fabric & proposed).sum() / max(1, proposed.sum())) < .85 or (whole & ~envelope).sum() > whole.sum() * .1:
        # The rough guess sits beside the sleeve rather than on it. The closed area it covers most is still the
        # sleeve (as long as it is not far bigger than the guess, like the body or background), and the drawn lines
        # bound it, so it is kept whole rather than cut back to the guess.
        candidates = np.flatnonzero((overlap > proposed.sum() * .3) & (sizes <= proposed.sum() * 2.5))
        selected[candidates] = True
        selected[border_labels] = False
        selected[0] = False
        interior = selected[labels]
        fabric = ndimage.binary_fill_holes(ndimage.binary_dilation(interior, iterations=3))
        recovered = bool(interior.any())
        if recovered:
            # Slivers left between a guessed armhole and the drawn one belong to the sleeve.
            touching = np.unique(labels[ndimage.binary_dilation(fabric, iterations=3) & ~fabric])
            small = [label for label in touching if label and label not in border_labels and not selected[label] and sizes[label] < fabric.sum() * .05]
            if small:
                fabric = ndimage.binary_fill_holes(ndimage.binary_dilation(fabric | np.isin(labels, small), iterations=1)) & ~(np.isin(labels, [label for label in range(1, len(sizes)) if not selected[label] and label not in small]))
    covered = float((fabric & proposed).sum() / max(1, proposed.sum()))
    # A sleeve drawn alone needs no cutting out: its own outline is the sleeve.
    parts, total = ndimage.label(ndimage.binary_fill_holes(ndimage.binary_closing(np.pad(ink, 6), iterations=2))[6:-6, 6:-6])
    if total:
        alone = parts == 1 + int(np.argmax(np.bincount(parts.ravel())[1:]))
        if (alone & proposed).sum() >= alone.sum() * .9 and (alone & proposed).sum() >= proposed.sum() * .9 and (ink & ~ndimage.binary_dilation(proposed, iterations=radius * 2)).sum() <= ink.sum() * .03:
            fabric, covered = alone, 1.0
    if recovered:
        covered = max(covered, float((fabric & proposed).sum() / max(1, min(proposed.sum(), fabric.sum()))))
    needs_confirmation = guidance.get("confidence") != "high" or covered < .85
    if covered < .65:
        fabric = proposed.copy()
    elif recovered:
        # The armhole and opening sit on the found sleeve's edge, not where the rough guess put them.
        edge = fabric & ~ndimage.binary_erosion(fabric)
        gap, to_edge = ndimage.distance_transform_edt(~edge, return_indices=True)
        # Only points clearly off the sleeve move; ones already on its lines stay exactly where they are.
        def on_edge(points):
            moved = []
            for x, y in points:
                column, row = int(np.clip(round(x), 0, drawing.width - 1)), int(np.clip(round(y), 0, drawing.height - 1))
                moved.append([to_edge[1, row, column], to_edge[0, row, column]] if gap[row, column] > radius * 2 else [x, y])
            return np.array(moved, dtype=float)
        armhole, cuff = on_edge(armhole), on_edge(cuff)
    if fabric.sum() < 100:
        raise ValueError("No plausible sleeve area was identified")
    retained = ink & fabric
    retained |= fabric & ~ndimage.binary_erosion(fabric, iterations=2)
    isolated = Image.fromarray(np.where(retained, 0, 255).astype(np.uint8)).convert("RGB")
    raw_bounds = ImageOps.invert(isolated.convert("L")).getbbox()
    raw_isolation = ImageOps.expand(isolated.crop(raw_bounds), border=24, fill="white")
    raw_origin = np.array(raw_bounds[:2]) - 24
    overlay = np.array(drawing.convert("RGB"), dtype=float)
    overlay[fabric] = overlay[fabric] * .65 + np.array([30, 190, 130]) * .35
    overlay_image = Image.fromarray(overlay.astype(np.uint8))
    segments = np.linalg.norm(np.diff(armhole, axis=0), axis=1)
    parameters = np.concatenate(([0], np.cumsum(segments)))
    samples = np.column_stack([np.interp(np.linspace(0, parameters[-1], 64), parameters, armhole[:, dimension]) for dimension in (0, 1)])
    best = np.ones(len(samples), dtype=bool)
    support = 0
    for first in range(len(armhole) - 1):
        for last in range(first + 1, len(armhole)):
            direction = armhole[last] - armhole[first]
            length = np.linalg.norm(direction)
            if length < 8:
                continue
            normal = np.array([-direction[1], direction[0]]) / length
            inliers = np.abs((samples - armhole[first]) @ normal) <= max(2, max(drawing.size) * .005)
            if inliers.sum() > support:
                support, best = int(inliers.sum()), inliers
    centered = samples[best] - samples[best].mean(axis=0)
    tangent = np.linalg.svd(centered, full_matrices=False)[2][0]
    if tangent @ (armhole[-1] - armhole[0]) < 0:
        tangent = -tangent
    angle = math.degrees(math.atan2(tangent[1], tangent[0])) - 90
    isolated = isolated.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white")
    radians = math.radians(angle)
    cuff_offset = cuff.mean(axis=0) - armhole.mean(axis=0)
    if math.cos(radians) * cuff_offset[0] + math.sin(radians) * cuff_offset[1] > 0:
        isolated = ImageOps.mirror(isolated)
    bounds = ImageOps.invert(isolated.convert("L")).getbbox()
    isolated = ImageOps.expand(isolated.crop(bounds), border=24, fill="white")
    rows, columns = np.where(fabric)
    metadata = {
        "status": "confirm" if needs_confirmation else "isolated",
        "guidance": {**guidance, "outline": (outline / drawing.size).tolist(), "armhole": (armhole / drawing.size).tolist(), "cuff": (cuff / drawing.size).tolist()},
        "processingCrop": [float(columns.min() / drawing.width), float(rows.min() / drawing.height), float((columns.max() + 1) / drawing.width), float((rows.max() + 1) / drawing.height)],
        "diagnostics": {"interiorRegions": count, "selectedRegions": int(selected.sum()), "coverage": covered,
                        "retainedInk": int((ink & fabric).sum()), "removedInk": int((ink & ~fabric).sum())},
    }
    isolated.info["normalizationSource"] = {
        "image": raw_isolation,
        "armhole": (armhole - raw_origin).tolist(),
        "cuff": (cuff - raw_origin).tolist(),
        "side": guidance.get("side", "left"),
    }
    return isolated, overlay_image, metadata