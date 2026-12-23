"""Recover candidate partitions across short gaps in existing trace ink only.

Closing is a topology probe, never replacement artwork. Only already enclosed
cells may be divided; source pixels are assigned back after the probe so the
partition covers exactly the original cell. Semantic classification still must
establish that a recovered boundary is construction rather than a fold.
"""
from __future__ import annotations

import numpy as np
from scipy import ndimage


def recover_partitions(ink: np.ndarray, labels: np.ndarray, eligible: list[int]) -> tuple[np.ndarray, dict[int, dict]]:
    recovered = labels.copy()
    evidence: dict[int, dict] = {}
    # At the 1024px analysis resolution this bridges at most a six-pixel gap.
    radius_limit = max(1, min(3, round(max(ink.shape) * 3 / 1024)))
    next_label = int(labels.max()) + 1
    minimum = max(128, int(ink.size * .00025))
    objects = ndimage.find_objects(labels)
    for label in eligible:
        location = objects[label - 1]
        if location is None:
            continue
        ys, xs = location
        pad = radius_limit + 1
        crop = (slice(max(0, ys.start - pad), min(ink.shape[0], ys.stop + pad)),
                slice(max(0, xs.start - pad), min(ink.shape[1], xs.stop + pad)))
        original = labels[crop] == label
        area = int(original.sum())
        if area < minimum * 4:
            continue
        local_ink = ink[crop]
        threshold = max(minimum, int(area * .02))
        for radius in range(1, radius_limit + 1):
            y, x = np.ogrid[-radius:radius + 1, -radius:radius + 1]
            closed = ndimage.binary_closing(local_ink, structure=x * x + y * y <= radius * radius)
            bridges = closed & original
            pieces, _ = ndimage.label(original & ~bridges)
            sizes = np.bincount(pieces.ravel())
            substantial = [i for i in range(1, len(sizes)) if sizes[i] >= threshold]
            if not 2 <= len(substantial) <= 8:
                continue
            # Reject a narrow channel or a row of stitch specks as a fabric cut.
            if any(ndimage.distance_transform_edt(pieces == i).max() < max(3, radius * 2)
                   for i in substantial):
                continue
            seeds = np.where(np.isin(pieces, substantial), pieces, 0)
            _, nearest = ndimage.distance_transform_edt(seeds == 0, return_indices=True)
            assigned = seeds[tuple(nearest)]
            # Keep the old ID for the largest remainder and allocate new IDs
            # only for added candidates. No source ink/exterior is reassigned.
            substantial.sort(key=lambda i: (-sizes[i], i))
            target = recovered[crop]
            for index, piece in enumerate(substantial):
                identifier = label if index == 0 else next_label
                if index:
                    next_label += 1
                target[original & (assigned == piece)] = identifier
                evidence[identifier] = {"method": "local-short-gap-partition", "sourceLabel": label,
                                        "radiusPixels": radius, "maximumGapPixels": radius * 2,
                                        "probeBridgePixels": int(bridges.sum()),
                                        "originalCellPixelsPreserved": True}
            break
    return recovered, evidence


def rib_strokes(ink: np.ndarray) -> list[dict]:
    """Short separate marks in the ink, with their middle, direction, length and thickness."""
    labels, count = ndimage.label(ink, np.ones((3, 3)))
    longest = max(ink.shape)
    strokes = []
    for index, box in enumerate(ndimage.find_objects(labels), 1):
        height, width = box[0].stop - box[0].start, box[1].stop - box[1].start
        if max(height, width) < longest * .003 or min(height, width) > longest * .16:
            continue
        ys, xs = np.nonzero(labels[box] == index)
        if len(ys) < 3 or len(ys) > max(height, width) * longest * .006:
            continue
        points = np.column_stack((xs + box[1].start, ys + box[0].start)).astype(float)
        middle = points.mean(axis=0)
        values, vectors = np.linalg.eigh(np.cov((points - middle).T) + np.eye(2) * 1e-6)
        way = vectors[:, 1]
        along, across = (points - middle) @ way, (points - middle) @ vectors[:, 0]
        if np.ptp(across) > max(longest * .0045, np.ptp(along) * .16):
            continue
        strokes.append({"points": points.astype(int), "middle": middle, "way": way, "length": float(np.ptp(along)) + 1})
    return strokes


def nearest_side(cost: np.ndarray, allowed: np.ndarray, first: np.ndarray, second: np.ndarray) -> np.ndarray:
    """1 or 2 for every allowed point: the seed with the cheaper way there."""
    import heapq
    height, width = cost.shape
    # A closed border keeps every step inside the page.
    price = np.where(allowed, cost, np.inf)
    price[0], price[-1], price[:, 0], price[:, -1] = np.inf, np.inf, np.inf, np.inf
    price = price.ravel().tolist()
    best, side = [float("inf")] * (height * width), [0] * (height * width)
    queue = []
    for name, seeds in ((1, first), (2, second)):
        # Only the rim of a seed can spread.
        for at in np.flatnonzero(seeds & allowed):
            best[at], side[at] = 0.0, name
        queue += [(0.0, int(at)) for at in np.flatnonzero(seeds & allowed & ~ndimage.binary_erosion(seeds))]
    heapq.heapify(queue)
    steps = [(1, 1.0), (-1, 1.0), (width, 1.0), (-width, 1.0), (width + 1, 1.414), (width - 1, 1.414), (1 - width, 1.414), (-width - 1, 1.414)]
    while queue:
        total, at = heapq.heappop(queue)
        if total > best[at] or price[at] == float("inf"):
            continue
        for step, far in steps:
            to = at + step
            cost_to = total + price[to] * far
            if cost_to < best[to]:
                best[to], side[to] = cost_to, side[at]
                heapq.heappush(queue, (cost_to, to))
    return np.array(side).reshape(height, width)


def rib_partitions(ink: np.ndarray, labels: np.ndarray, eligible: list[int]) -> tuple[np.ndarray, dict[int, dict]]:
    """Split a cell where knit ribs meet plain cloth along a drawn join that has gaps in it.

    The join must already be there in the ink: ribs that simply stop in open cloth split nothing.
    No source ink is changed; the new edge follows the join and crosses only its gaps.
    """
    longest = max(ink.shape)
    pitch = longest * .03
    strokes = rib_strokes(ink)
    if len(strokes) < 5:
        return labels, {}
    middles, ways = np.array([s["middle"] for s in strokes]), np.array([s["way"] for s in strokes])
    lengths = np.array([s["length"] for s in strokes])
    solid = ink.copy()
    for stroke in strokes:
        solid[stroke["points"][:, 1], stroke["points"][:, 0]] = False
    ribs, gaps = [], []
    for index in range(len(strokes)):
        step = middles - middles[index]
        along = np.abs(step @ ways[index])
        across = np.abs(step[:, 0] * ways[index][1] - step[:, 1] * ways[index][0])
        beside = (np.abs(ways @ ways[index]) > .98) & (across > longest * .003) & (across < pitch) & (along < (lengths + lengths[index]) / 2)
        seen = []
        for other in np.flatnonzero(beside):
            # Topstitching beyond a join is not a neighbour: nothing may be drawn between two ribs.
            a = strokes[index]["points"][len(strokes[index]["points"]) // 2]
            points = strokes[other]["points"]
            b = points[np.argmin(((points - a) ** 2).sum(axis=1))]
            line = np.linspace(a, b, max(2, int(np.linalg.norm(b - a)) + 1)).round().astype(int)
            if not solid[line[:, 1], line[:, 0]].any():
                seen.append(float(across[other]))
        # Ribs come in number; the rows of topstitching along a join come in twos and threes.
        if len({round(value / (longest * .005)) for value in seen}) >= 2:
            ribs.append(index)
            gaps.append(min(seen))
    if len(ribs) < 5:
        return labels, {}
    spacing = float(np.median(gaps))
    marks = np.zeros_like(ink)
    unbroken = np.zeros_like(ink)
    for index in ribs:
        points = strokes[index]["points"]
        if lengths[index] > longest * .03:
            unbroken[points[:, 1], points[:, 0]] = True
        marks[points[:, 1], points[:, 0]] = True
    walls = ink & ~marks
    recovered, evidence = labels.copy(), {}
    next_label = int(labels.max()) + 1
    objects = ndimage.find_objects(labels)
    for label in eligible:
        box = objects[label - 1]
        if box is None:
            continue
        pad = int(pitch)
        crop = tuple(slice(max(0, side.start - pad), min(size, side.stop + pad)) for side, size in zip(box, ink.shape))
        cell = labels[crop] == label
        # Marks inside the cell belong to it; so do the holes they leave.
        whole = cell | (marks[crop] & ndimage.binary_dilation(cell, np.ones((3, 3)), iterations=2))
        area = int(whole.sum())
        if area < ink.size * .004:
            continue
        own = marks[crop] & whole
        # Where the ribs are drawn as unbroken lines, dashes beside a join are its topstitching.
        if ndimage.label(unbroken[crop] & whole, np.ones((3, 3)))[1] >= 5:
            own = unbroken[crop] & whole
        # The ribbed field: cloth closer to a rib than ribs are to each other, reached without crossing a join.
        near = own.copy()
        spread = max(2, int(spacing * 1.2))
        for _ in range(spread):
            near = ndimage.binary_dilation(near) & whole
        share = float(near.sum()) / area
        if not .12 < share < .88:
            continue
        # Plain cloth: a good clear stretch with no rib beside it, not a gap between two broken ribs.
        clear, _ = ndimage.label(whole & ~walls[crop] & (ndimage.distance_transform_edt(~own) > spacing * 2))
        sizes = np.bincount(clear.ravel())
        plain = np.isin(clear, [k for k in range(1, len(sizes)) if sizes[k] > area * .03])
        if not plain.any():
            continue
        # Each point goes to whichever side reaches it more easily; squeezing through a gap in the join is slow.
        distance = ndimage.distance_transform_edt(~walls[crop])
        flooded = nearest_side(1 + 40 * np.exp(-distance / (longest * .004)), whole & ~walls[crop], own, plain)
        ribbed, smooth = flooded == 1, flooded == 2
        # A plain piece is a few ribs wide throughout. A strip between broken ribs, or beside the last one, is still ribbed.
        pieces, count = ndimage.label(smooth)
        for piece in range(1, count + 1):
            shape = pieces == piece
            if shape.sum() < area * .06 or ndimage.distance_transform_edt(np.pad(shape, 1)).max() < spacing * 1.8:
                ribbed |= shape
                smooth &= ~shape
        if not smooth.any():
            continue
        # Where the two touch in open cloth the join is missing. It may have gaps, not be mostly gap.
        touching = ribbed & ndimage.binary_dilation(smooth, np.ones((3, 3)))
        facing = ribbed & ndimage.binary_dilation(smooth, np.ones((3, 3)), iterations=max(3, int(longest * .012)))
        rim = ribbed & ndimage.binary_dilation(~ribbed, np.ones((3, 3)))
        join = max(1, int((rim & facing).sum()))
        open_part = int((touching & (distance > longest * .008)).sum()) / join
        if open_part > .45 or min(ribbed.sum(), smooth.sum()) < area * .08:
            continue
        target = recovered[crop]
        target[cell & ribbed] = next_label
        details = {"method": "rib-to-plain-join", "sourceLabel": label, "openShare": round(open_part, 3),
                   "originalCellPixelsPreserved": True}
        evidence[next_label], evidence[label] = {**details, "finish": "ribbed"}, {**details, "finish": "plain"}
        next_label += 1
    return recovered, evidence
