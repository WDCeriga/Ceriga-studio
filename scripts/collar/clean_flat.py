"""Turn an AI technical drawing into a clean flat before anything is traced.

An image model draws with a wobbling, uneven line. Tracing that ink makes the wobble
permanent, so the drawing is first rebuilt from its centre lines: straight runs become
straight, curves become smooth, open joins are closed, specks go, and every line takes
one of the Builder's three weights. The rest of the pipeline then traces this instead.
"""
from __future__ import annotations

import io
import math

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

from clean_vector import CONSTRUCTION, OUTLINE, STITCH, corners, curves, join_chains, pixel_chains, resample, smooth_run, stitch_rows, unit

SIZE = 2048


def ink_mask(drawing: Image.Image) -> np.ndarray:
    grey = np.asarray(drawing.convert("L")).astype(np.float32)
    ink = grey < 150
    # Filled eyelets, buttons or shadows would thin into scribbles: keep their edge only.
    solid = ndimage.binary_opening(ink, iterations=max(4, round(max(ink.shape) * .0055)))
    if solid.any():
        blob = ndimage.binary_dilation(solid, iterations=max(4, round(max(ink.shape) * .0055))) & ink
        ink &= ~ndimage.binary_erosion(blob, iterations=3)
    labels, count = ndimage.label(ink, np.ones((3, 3)))
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    return ink & (sizes >= max(6, round(max(ink.shape) * .006)))[labels]


def silhouette(ink: np.ndarray) -> np.ndarray:
    """Everything the garment encloses, even through a gap of a few pixels in its outline."""
    # Close only as far as the outline actually needs: more would web together legs or underarms.
    filled = None
    for reach in (0, 1, 2, 4, max(6, round(max(ink.shape) * .006))):
        pad = reach*3 + 3
        closed = np.pad(ink, pad)
        if reach:
            closed = ndimage.binary_closing(closed, np.ones((3, 3)), iterations=reach)
        attempt = ndimage.binary_fill_holes(closed)[pad:-pad, pad:-pad]
        if filled is None or attempt.sum() > filled.sum() * 1.06:
            filled = attempt
    labels, count = ndimage.label(filled)
    if not count:
        raise ValueError("The drawing has no closed garment outline")
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    return (sizes >= sizes.max() * .02)[labels]


def straight(points: np.ndarray, tolerance: float) -> bool:
    a, b = points[0], points[-1]
    chord = b - a
    length = float(np.linalg.norm(chord))
    if length < 12:
        return False
    normal = np.array([-chord[1], chord[0]]) / length
    return float(np.abs((points - a) @ normal).max()) <= max(tolerance, length * .008)


def lined(points: np.ndarray, closed: bool, scale: float, offset: np.ndarray) -> str:
    """Real corners stay sharp; between them an edge is either straight or one smooth curve."""
    p = resample(np.vstack((points, points[:1])) if closed else points)
    if closed:
        p = p[:-1]
        breaks = corners(p, True, window=10, degrees=32)
        if not breaks:
            q = ndimage.gaussian_filter1d(p, 5, axis=0, mode="wrap") * scale + offset
            tangent = unit(q[5] - q[-5])
            half = len(q) // 2
            middle = unit(q[half+5] - q[half-5])
            return (f"M{q[0,0]:.3f},{q[0,1]:.3f}" + curves(q[:half+1], 1.2*scale, 0, tangent, -middle)
                    + curves(np.vstack((q[half:], q[:1])), 1.2*scale, 0, middle, -tangent) + "Z")
        p = np.roll(p, -breaks[0], axis=0)
        ends = [k - breaks[0] for k in breaks] + [len(p)]
        p = np.vstack((p, p[:1]))
    else:
        ends = [0, *corners(p, False, window=10, degrees=32), len(p)-1]
    start = p[0] * scale + offset
    d = f"M{start[0]:.3f},{start[1]:.3f}"
    for i, j in zip(ends, ends[1:]):
        run = p[i:j+1]
        if len(run) < 2:
            continue
        end = run[-1] * scale + offset
        if straight(run, 1.6):
            d += f"L{end[0]:.3f},{end[1]:.3f}"
        else:
            d += curves(smooth_run(run, min(6.0, max(2.0, len(run) / 14))) * scale + offset, 1.2 * scale)
    return d + ("Z" if closed else "")


def close_gaps(chains: list[list[tuple[int, int]]], reach: int) -> list[np.ndarray]:
    """Carry a line that stops just short of another line on to it, so panels are really closed."""
    lines = [np.asarray(c, dtype=float) for c in chains]
    owner, coordinates = [], []
    for index, line in enumerate(lines):
        owner.extend([index] * len(line))
        coordinates.append(line)
    if not coordinates:
        return lines
    cloud, owner = np.vstack(coordinates), np.asarray(owner)
    tree = cKDTree(cloud)
    for index, line in enumerate(lines):
        if len(line) < reach * 1.5:
            continue
        for head in (True, False):
            run = lines[index] if not head else lines[index][::-1]
            # Thinning can leave a small hook where a line meets another: follow the line before it.
            trimmed = run
            if len(run) > 60:
                steady = unit(run[-16] - run[-40])
                for cut in range(0, 15, 2):
                    end = run[:len(run)-cut]
                    if float(unit(end[-1] - end[-6]) @ steady) > .82:
                        trimmed = end
                        break
                else:
                    trimmed = run[:-15]
            tip = trimmed[-1]
            # Only what lies within reach can be joined to.
            local = np.sort(np.asarray(tree.query_ball_point(tip, max(reach, 2) + .01), dtype=int))
            nearby = cloud[local]
            near = np.linalg.norm(nearby - tip, axis=1)
            own = owner[local] == index
            if (near[~own] < 1.6).any():
                continue
            way = unit(tip - trimmed[max(0, len(trimmed)-12)])
            step = nearby - tip
            ahead = step @ way
            aside = np.abs(step @ np.array([-way[1], way[0]]))
            choice = np.flatnonzero(~own & (near <= reach) & (ahead > -2) & ((aside <= reach * .6) | (near <= reach * .6)))
            if choice.size:
                # Straight on where possible, otherwise the closest point of the line it stopped beside.
                score = near[choice] + aside[choice] * .8
                run = np.vstack((trimmed, nearby[choice[score.argmin()]]))
                lines[index] = run if not head else run[::-1]
    return lines


def open_panels(source_ink: np.ndarray, result_ink: np.ndarray) -> np.ndarray:
    """Where pieces that the drawing keeps apart have run into each other (or into the page)."""
    cells, count = ndimage.label(~source_ink)
    border = set(np.unique(np.concatenate((cells[0], cells[-1], cells[:, 0], cells[:, -1]))).tolist())
    sizes = np.bincount(cells.ravel())
    result, _ = ndimage.label(~result_ink)
    page = set(np.unique(np.concatenate((result[0], result[-1], result[:, 0], result[:, -1]))).tolist())
    core = ndimage.distance_transform_cdt(~source_ink, metric="chessboard")
    owners: dict[int, list[int]] = {}
    boxes = ndimage.find_objects(cells)
    for label in range(1, count+1):
        if label in border or sizes[label] < source_ink.size * .0006:
            continue
        window = boxes[label-1]
        inside = (cells[window] == label)
        depth = np.where(inside, core[window], 0)
        found = result[window][depth >= max(2, depth.max() * .6)]
        found = found[found > 0]
        if found.size:
            owners.setdefault(int(np.bincount(found).argmax()), []).append(label)
    leaked = np.zeros_like(source_ink)
    for label, members in owners.items():
        if len(members) > 1 or label in page:
            leaked |= np.isin(cells, members)
    return leaked


def repair(source_ink: np.ndarray, result_ink: np.ndarray) -> np.ndarray:
    """Close a leak with the drawing's own line at that spot, at the Builder's construction weight."""
    from clean_vector import thin
    # Seams are long connected lines; stitch dashes are not, and must keep their spacing.
    labels, _ = ndimage.label(source_ink, np.ones((3, 3)))
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    seams = (sizes >= max(600, source_ink.sum() * .004))[labels]
    for clearance in (5, 2, 1):
        leaked = open_panels(source_ink, result_ink)
        if not leaked.any():
            break
        near = ndimage.binary_dilation(leaked, iterations=10)
        missing = seams & near & ~ndimage.binary_dilation(result_ink, iterations=clearance)
        if not missing.any():
            continue
        # Include a little of the line either side, so the patch really joins.
        patch = ndimage.binary_dilation(missing, iterations=clearance + 8) & seams
        rows, columns = np.nonzero(patch)
        window = (slice(rows.min(), rows.max()+1), slice(columns.min(), columns.max()+1))
        line = np.zeros_like(patch)
        line[window] = thin(patch[window])
        result_ink = result_ink | ndimage.binary_dilation(line, np.ones((3, 3)))
    return result_ink


def rib_families(rows: list[np.ndarray], longest: float) -> set[int]:
    """Which dashed rows are knit ribs: five or more side by side, evenly close. Topstitching runs in ones and twos."""
    if len(rows) < 5:
        return set()
    # Each row as evenly spaced points that remember their direction.
    points, ways, owner = [], [], []
    for index, row in enumerate(rows):
        steps = np.linalg.norm(np.diff(row, axis=0), axis=1)
        along = np.concatenate(([0], np.cumsum(steps)))
        if along[-1] < longest * .02:
            continue
        at = np.linspace(0, along[-1], max(3, int(along[-1] / (longest * .008))))
        line = np.column_stack([np.interp(at, along, row[:, k]) for k in (0, 1)])
        way = np.gradient(line, axis=0)
        points.append(line)
        ways.append(way / np.maximum(np.linalg.norm(way, axis=1), 1e-9)[:, None])
        owner.append(np.full(len(line), index))
    if not points:
        return set()
    points, ways, owner = np.vstack(points), np.vstack(ways), np.concatenate(owner)
    beside: dict[tuple[int, int], int] = {}
    for a, b in cKDTree(points).query_pairs(longest * .036):
        if owner[a] == owner[b] or abs(float(ways[a] @ ways[b])) < .955:
            continue
        step = points[b] - points[a]
        away = float(np.linalg.norm(step))
        # Side by side, not one continuing the other.
        if away > 2 and abs(float(step @ ways[a])) < away * .5:
            key = (int(min(owner[a], owner[b])), int(max(owner[a], owner[b])))
            beside[key] = beside.get(key, 0) + 1
    parent = list(range(len(rows)))
    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for (a, b), count in beside.items():
        if count >= 3:
            parent[root(a)] = root(b)
    sizes = np.bincount([root(i) for i in range(len(rows))], minlength=len(rows))
    return {i for i in range(len(rows)) if sizes[root(i)] >= 5}


def rib_lines(row: np.ndarray, distance: np.ndarray, clear: float) -> list[np.ndarray]:
    """One dashed rib as unbroken line. It stops just short of every seam, so its panel stays one piece."""
    row = row.copy()
    for head in (True, False):
        run = row[::-1] if head else row
        if len(run) < 6:
            continue
        way = run[-1] - run[-min(24, len(run))]
        way = way / max(1e-9, float(np.linalg.norm(way)))
        extra = [run[-1] + way * k for k in range(1, int(clear * 1.6))]
        run = np.vstack((run, extra)) if extra else run
        row = run[::-1] if head else run
    steps = np.linalg.norm(np.diff(row, axis=0), axis=1)
    along = np.concatenate(([0], np.cumsum(steps)))
    at = np.arange(0, along[-1], 1.0)
    line = np.column_stack([np.interp(at, along, row[:, k]) for k in (0, 1)])
    height, width = distance.shape
    free = distance[np.clip(line[:, 1].astype(int), 0, height-1), np.clip(line[:, 0].astype(int), 0, width-1)] >= clear
    pieces, start = [], None
    for index, ok in enumerate([*free, False]):
        if ok and start is None:
            start = index
        elif not ok and start is not None:
            if index - start > clear * 1.2:
                pieces.append(line[start:index])
            start = None
    return pieces


def clean_flat(drawing: Image.Image, reach_scale: float = 1.0) -> tuple[Image.Image, dict]:
    import resvg_py

    # Work at twice the drawing's size: closely spaced stitch rows otherwise merge.
    if max(drawing.size) < 1600:
        drawing = drawing.resize((drawing.width*2, drawing.height*2), Image.Resampling.LANCZOS)
    ink = ink_mask(drawing)
    if ink.sum() < 200:
        raise ValueError("The technical drawing is empty")
    body = silhouette(ink)
    ink &= ndimage.binary_dilation(body, iterations=4)
    height, width = ink.shape
    longest = max(height, width)
    scale = SIZE / longest
    offset = np.array([(SIZE - width*scale) / 2, (SIZE - height*scale) / 2])

    # The outline's real thickness, read along its centre (the median ink pixel sits nearer an edge).
    depth = ndimage.distance_transform_edt(ink)
    near_edge = body & ~ndimage.binary_erosion(body, iterations=max(6, round(longest * .008)))
    ridge = near_edge & ink & (depth >= ndimage.maximum_filter(depth, 5)) & (depth > 1)
    stroke = float(np.percentile(depth[ridge], 70)) * 2 if ridge.any() else 6.0
    stroke = min(stroke, longest * .012)
    # The garment's outer edge is one closed line per piece.
    outer = []
    labels, count = ndimage.label(body)
    rim = np.zeros_like(ink)
    import cv2
    for index in range(1, count+1):
        piece = labels == index
        # Follow the middle of the drawn outline, so spacing to the stitching beside it is kept.
        middle = ndimage.binary_erosion(piece, iterations=max(1, round(stroke / 2)))
        contour = max(cv2.findContours(middle.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)[:, 0, :].astype(float) + .5
        outer.append(lined(contour, True, scale, offset))
        rim |= piece & ~ndimage.binary_erosion(piece, iterations=max(3, math.ceil(stroke * 1.25) + 1))
    # The outline's own ink is replaced by that line; what is left is construction.
    inside = ink & ~rim
    chains = join_chains(pixel_chains(inside))
    limit = max(9, round(longest * .022))
    rows, members = stitch_rows(chains, limit)
    centre = lambda c: np.asarray(c, dtype=float)[:, ::-1] + .5
    stitches, tracks = [], []
    for row in rows:
        ordered = []
        for k, item in enumerate(row):
            c = centre(chains[item])
            toward = centre(chains[row[k+1]]).mean(axis=0) if k+1 < len(row) else c.mean(axis=0)*2 - centre(chains[row[k-1]]).mean(axis=0)
            ordered.append(c if np.linalg.norm(c[-1]-toward) <= np.linalg.norm(c[0]-toward) else c[::-1])
        on = float(np.median([np.linalg.norm(c[-1]-c[0]) + 1 for c in ordered])) * scale
        off = float(np.median([np.linalg.norm(b[0]-a[-1]) - 1 for a, b in zip(ordered, ordered[1:])])) * scale
        stitches.append((lined(np.vstack(ordered), False, scale, offset), max(7.0, on), max(5.0, off)))
        tracks.append(np.vstack(ordered))
    solid = [c for k, c in enumerate(chains) if k not in members]
    inner = ndimage.binary_erosion(body, iterations=max(1, round(stroke / 2)))
    edge = [tuple(p) for p in np.argwhere(inner & ~ndimage.binary_erosion(inner))]
    reach = max(6, round(longest * .012 * reach_scale))
    joined = close_gaps(solid + [edge], reach + math.ceil(stroke * 1.25) + 2)[:len(solid)]
    minimum = max(10, longest * .014)
    paths, dropped = [], 0
    occupied = ndimage.distance_transform_edt(~rim)
    pixels = cKDTree(np.vstack([np.asarray(c, dtype=float) for c in solid])) if solid else None
    pixel_owner = np.repeat(np.arange(len(solid)), [len(c) for c in solid])
    for number, (chain, line) in enumerate(zip(solid, joined)):
        points = line[:, ::-1] + .5
        length = float(np.linalg.norm(np.diff(points, axis=0), axis=1).sum())
        loop = len(chain) > 16 and chain[0] == chain[-1]
        if not loop and length < minimum:
            row, column = np.asarray(chain).mean(axis=0).astype(int)
            others = (pixel_owner[pixels.query_ball_point(chain[0], 2.5, p=np.inf)] != number).any()
            if not others and occupied[row, column] > 6:
                dropped += 1
                continue
        paths.append(lined(points[:-1] if loop else points, loop, scale, offset))
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}"><rect width="{SIZE}" height="{SIZE}" fill="white"/>',
           '<g fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round">']
    svg += [f'<path d="{d}" stroke-width="{STITCH+.4}" stroke-dasharray="9 9"/>' for d, on, off in stitches]
    svg += [f'<path d="{d}" stroke-width="{CONSTRUCTION}"/>' for d in paths]
    svg += [f'<path d="{d}" stroke-width="{OUTLINE}"/>' for d in outer]
    svg.append("</g></svg>")
    draw = lambda parts: Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string="".join(parts), width=SIZE, height=SIZE))).convert("RGB")
    image = draw(svg)
    ribs = rib_families(tracks, longest)
    ribbed = None
    if ribs:
        seams = rim.copy()
        for chain in solid:
            at = np.asarray(chain, dtype=int)
            seams[at[:, 0], at[:, 1]] = True
        distance = ndimage.distance_transform_edt(~seams)
        # A row running right beside a seam is its topstitching, even where it lies parallel to the ribs.
        beside = lambda row: float(np.median(distance[np.clip(row[:, 1].astype(int), 0, height-1), np.clip(row[:, 0].astype(int), 0, width-1)]))
        ribs = {index for index in ribs if beside(tracks[index]) > longest * .013}
        # Wider than the gaps part finding closes (6 px of 1024), so a rib is never taken for a seam.
        lines = [lined(piece, False, scale, offset) for index in sorted(ribs) for piece in rib_lines(tracks[index], distance, 19 / scale)]
        kept = [part for part in svg if 'stroke-dasharray' not in part]
        kept[2:2] = [f'<path d="{d}" stroke-width="{STITCH+.4}" stroke-dasharray="9 9"/>' for index, (d, on, off) in enumerate(stitches) if index not in ribs]
        kept[2:2] = [f'<path d="{d}" stroke-width="{STITCH}"/>' for d in lines]
        ribbed = draw(kept)
    return image, {"outlines": len(outer), "lines": len(paths), "stitchRows": len(stitches), "removedMarks": dropped,
                   "ribRows": len(ribs), "ribbed": ribbed, "svg": "".join(svg)}


def softened(drawing: Image.Image) -> Image.Image:
    """Fallback for drawings too detailed to rebuild: larger and smoother, every line kept."""
    longest = max(drawing.size)
    page = Image.new("L", (longest, longest), 255)
    page.paste(drawing.convert("L"), ((longest-drawing.width)//2, (longest-drawing.height)//2))
    grey = np.asarray(page.resize((SIZE, SIZE), Image.Resampling.LANCZOS)).astype(np.float32)
    grey = ndimage.gaussian_filter(grey, 1.6)
    return Image.fromarray(np.clip((grey-115)*255/90, 0, 255).astype(np.uint8)).convert("RGB")


def square_ink(drawing: Image.Image) -> np.ndarray:
    longest = max(drawing.size)
    page = Image.new("L", (longest, longest), 255)
    page.paste(drawing.convert("L"), ((longest-drawing.width)//2, (longest-drawing.height)//2))
    return np.asarray(page.resize((SIZE, SIZE), Image.Resampling.LANCZOS)) < 150


def check_flat(drawing: Image.Image, cleaned: Image.Image) -> dict:
    """The rebuilt flat may straighten lines, never change the garment or lose its construction."""
    source_ink = square_ink(drawing)
    result_ink = np.asarray(cleaned.convert("L")) < 128
    source, result = silhouette(source_ink), silhouette(result_ink)
    overlap = float((source & result).sum() / max(1, (source | result).sum()))
    if overlap < .975:
        raise ValueError(f"Clean-up changed the garment silhouette ({overlap:.1%} overlap)")
    kept = float((source_ink & ndimage.binary_dilation(result_ink, np.ones((3, 3)), iterations=7)).sum() / max(1, source_ink.sum()))
    added = float((result_ink & ~ndimage.binary_dilation(source_ink, np.ones((3, 3)), iterations=7)).sum() / max(1, result_ink.sum()))
    if kept < .965 or added > .03:
        raise ValueError(f"Clean-up lost construction lines ({kept:.1%} kept, {added:.1%} added)")
    if open_panels(source_ink, result_ink).any():
        raise ValueError("Clean-up left an open panel")
    return {"silhouette": overlap, "linesKept": kept, "linesAdded": added}


def without_ribs(drawing: Image.Image) -> tuple[Image.Image, int]:
    """The drawing without its knit ribs: thin separate strokes standing side by side, four or more of them.

    Ribs are a fabric in the Builder. Left in a front they are copied onto its back as solid lines that cut
    panels into strips. Seams, outlines and topstitching (which runs end to end) stay.
    """
    import cv2
    ink = np.asarray(drawing.convert("L")) < 150
    unit = max(ink.shape) / 1024
    count, labels, stats, middles = cv2.connectedComponentsWithStats(ink.astype(np.uint8), connectivity=8)
    strokes = []
    for index in range(1, count):
        left, top, width, height, area = stats[index]
        # Shorter marks are stitch ends and specks; anything filling its box broadly is not a line.
        if max(width, height) < 4 * unit or area > max(width, height) * 8 * unit:
            continue
        rows, columns = np.nonzero(labels[top:top+height, left:left+width] == index)
        points = np.column_stack([columns, rows]).astype(float)
        points -= points.mean(axis=0)
        way = np.linalg.eigh(points.T @ points)[1][:, -1]
        along, across = points @ way, points @ np.array([-way[1], way[0]])
        length, thick = np.ptp(along) + 1, np.ptp(across) + 1
        if thick <= max(5 * unit, length * .16):
            strokes.append((index, middles[index], way, length))
    if len(strokes) < 4:
        return drawing, 0
    centre = np.array([s[1] for s in strokes]); ways = np.array([s[2] for s in strokes]); half = np.array([s[3] for s in strokes]) / 2
    beside = []
    for i in range(len(strokes)):
        step = centre - centre[i]
        along = np.abs(step @ ways[i]); across = step @ np.array([-ways[i][1], ways[i][0]])
        near = (np.abs(ways @ ways[i]) > .98) & (np.abs(across) > 2.5 * unit) & (np.abs(across) < 30 * unit) & (along < half + half[i])
        near[i] = False
        # Two rows of topstitching have one neighbour each; ribs have several, at different distances.
        beside.append(len(set(np.round(across[near] / (3 * unit)).astype(int))) >= 2)
    ribs = [strokes[i][0] for i in range(len(strokes)) if beside[i]]
    if len(ribs) < 4:
        return drawing, 0
    page = np.asarray(drawing.convert("RGB")).copy()
    page[ndimage.binary_dilation(np.isin(labels, ribs), iterations=max(1, round(unit)))] = 255
    # The clearing must not nibble at lines that stay.
    keep = ink & ~np.isin(labels, ribs)
    page[keep] = np.asarray(drawing.convert("RGB"))[keep]
    return Image.fromarray(page), len(ribs)


def panel_count(ink: np.ndarray) -> int:
    """How many fabric areas part finding would see in this drawing, by its own rules."""
    from garment_local_partitions import recover_partitions
    small = np.asarray(Image.fromarray(np.where(ink, 0, 255).astype(np.uint8)).resize((1024, 1024), Image.Resampling.LANCZOS)) < 128
    labels, _ = ndimage.label(~small & ndimage.binary_fill_holes(small))
    sizes = np.bincount(labels.ravel())
    eligible = [label for label in range(1, len(sizes)) if sizes[label] >= 262]
    recovered, _ = recover_partitions(small, labels, eligible)
    return int((np.bincount(recovered.ravel())[1:] >= 262).sum())


def prepare(drawing: Image.Image) -> tuple[Image.Image, dict]:
    """The cleanest faithful version of an AI drawing."""
    reason = ""
    for reach_scale in (1.0, 1.8):
        try:
            cleaned, report = clean_flat(drawing, reach_scale)
            report.pop("svg", None)
            ribbed = report.pop("ribbed", None)
            drawn = np.asarray(cleaned.convert("L")) < 128
            fixed = repair(square_ink(drawing), drawn)
            if fixed is not drawn:
                page = np.asarray(cleaned.convert("L")).copy()
                page[fixed & ~drawn] = 0
                cleaned = Image.fromarray(page).convert("RGB")
                report["repairedGaps"] = int(ndimage.label(fixed & ~drawn, np.ones((3, 3)))[1])
            checks = check_flat(drawing, cleaned)
            if ribbed is not None:
                # Ribs as unbroken lines, unless that would cut a panel into pieces.
                before, page = np.asarray(cleaned.convert("L")) < 128, np.asarray(ribbed.convert("L")).copy()
                page[fixed & ~drawn] = 0
                report["panels"] = [panel_count(before), panel_count(page < 128)]
                report["ribs"] = "lines" if panel_count(page < 128) <= panel_count(before) + 1 else "dashes"
                if report["ribs"] == "lines":
                    cleaned = Image.fromarray(page).convert("RGB")
            return cleaned, {"method": "rebuilt", **report, **checks}
        except ValueError as error:
            reason = str(error)[:200]
            if "open panel" not in reason:
                break
    return softened(drawing), {"method": "softened", "reason": reason}


def align_to_front(back: Image.Image, front: Image.Image, *, from_top: bool = False) -> tuple[Image.Image, float]:
    """Scale and place the back so its outline sits on the front's.

    from_top is for a peaked hat: its back ends at the band, above the front's peak, so it is matched
    from the crown down and compared only as far as it reaches.
    """
    target = silhouette(square_ink(front))
    source = silhouette(square_ink(back))
    box = lambda mask: (np.flatnonzero(mask.any(axis=0))[[0, -1]], np.flatnonzero(mask.any(axis=1))[[0, -1]])
    (tx, ty), (sx, sy) = box(target), box(source)
    # A back neck may sit higher than the front's: match the width and the hem, limit the stretch to 4%.
    width = float(np.ptp(tx) / max(1, np.ptp(sx)))
    height = float(np.clip(np.ptp(ty) / max(1, np.ptp(sy)), width * .96, width * 1.04))
    if from_top:
        height = width
    edge = 0 if from_top else -1
    page = back.convert("L").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    moved = page.transform((SIZE, SIZE), Image.Transform.AFFINE,
                           (1/width, 0, float(sx.mean()) - float(tx.mean())/width, 0, 1/height, float(sy[edge]) - float(ty[edge])/height),
                           Image.Resampling.BICUBIC, fillcolor=255)
    placed = silhouette(np.asarray(moved) < 128)
    if from_top and placed.any():
        end = int(np.flatnonzero(placed.any(axis=1))[-1]) + 1
        # Most of the front must still be covered: a short back is a wrong drawing, not a hidden peak.
        if end - float(ty[0]) >= .68 * float(np.ptp(ty)):
            target = target.copy()
            target[end:] = False
    overlap = float((placed & target).sum() / max(1, (placed | target).sum()))
    return moved.convert("RGB"), overlap
