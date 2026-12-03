"""Attach an uploaded sleeve as a clean flat, sized to the garment it goes on.

The upload supplies its construction: how long it is, the sections it is made of (an
over-sleeve, an under-sleeve, a cuff), how wide each is where it starts and ends, and the
seams, stitch rows and ribbing that cross it. Each section is drawn pressed flat along the
garment's own sleeve line, so a photo's pose and wrinkles cannot reach the drawing. Its
armhole is the garment's own armhole seam, so nothing can gap or overlap.
"""
from __future__ import annotations

import io
import math

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

from clean_vector import CONSTRUCTION, OUTLINE, STITCH, STITCH_DASH, corners, curves, join_chains, pixel_chains, resample, smooth_run, stitch_rows, unit

TEXTURE = 1.4


def outline(mask: np.ndarray) -> np.ndarray:
    contours, _ = cv2.findContours(cv2.resize(mask.astype(np.uint8), None, fx=4, fy=4, interpolation=cv2.INTER_NEAREST), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        raise ValueError("The sleeve has no closed outline")
    points = (max(contours, key=cv2.contourArea)[:, 0, :].astype(float) + .5) / 4
    return resample(np.vstack((points, points[:1])))[:-1]


def nearest(points: np.ndarray, target) -> int:
    return int(np.linalg.norm(points - np.asarray(target, dtype=float), axis=1).argmin())


def armhole_edge(body: np.ndarray, sleeve: np.ndarray) -> np.ndarray:
    """The visible armhole seam: the garment's own left sleeve edge lying on the body, shoulder to underarm."""
    points = outline(sleeve)
    touch = ndimage.binary_dilation(body, iterations=4)
    rows = np.clip(np.round(points[:, 1]).astype(int), 0, body.shape[0]-1)
    columns = np.clip(np.round(points[:, 0]).astype(int), 0, body.shape[1]-1)
    on = touch[rows, columns]
    if on.sum() < 40 or on.all():
        raise ValueError("The garment has no open armhole to attach this sleeve to")
    roll = int(np.flatnonzero(~on)[0])
    points, on = np.roll(points, -roll, axis=0), np.roll(on, -roll)
    labels, count = ndimage.label(ndimage.binary_closing(on, iterations=6))
    run = points[labels == 1 + int(np.argmax(np.bincount(labels)[1:]))]
    run = run if run[0, 1] < run[-1, 1] else run[::-1]

    # The run can turn a pixel or two round the shoulder or underarm point.
    def ends_at(line):
        for k in range(0, min(18, len(line)//6)):
            if float(unit(line[k+3]-line[k]) @ unit(line[k+26]-line[k+14])) > .8:
                return k
        return 0
    return run[ends_at(run):len(run)-ends_at(run[::-1])]


def measure(contour: np.ndarray, shoulder, outer, inner) -> dict:
    """A sleeve in its own frame: along its outer edge, and across towards its under edge."""
    shoulder, outer, inner = (np.asarray(p, dtype=float) for p in (shoulder, outer, inner))
    axis = unit(outer - shoulder)
    across = np.array([axis[1], -axis[0]])
    if float((inner - outer) @ across) < 0:
        across = -across
    length = float(np.linalg.norm(outer - shoulder))
    along, side = (contour - shoulder) @ axis, (contour - shoulder) @ across
    bins = np.linspace(.04, .96, 47) * length
    reach = length * .02
    span = np.array([side[np.abs(along - at) < reach].max() if (np.abs(along - at) < reach).any() else 0 for at in bins])
    edge = np.array([side[np.abs(along - at) < reach].min() if (np.abs(along - at) < reach).any() else 0 for at in bins])
    opening = inner - outer
    # A hanging arm is cut off by the body above its underarm, so the widest place is where the sleeve is fully seen.
    upper = float(np.percentile(span[:max(6, int(len(span) * .75))], 92))
    return {"axis": axis, "across": across, "length": length, "upper": max(upper, 1.0), "span": span, "edge": edge, "bins": bins,
            "opening": float(abs(opening @ across)), "skew": math.atan2(float(opening @ axis), float(opening @ across)),
            "slant": float(np.clip(opening @ axis, -length * .3, length * .3)), "wide_end": float(opening @ across),
            "bow": float(np.clip(-ndimage.gaussian_filter1d(edge, 4)[14:33].mean() / length, -.02, .03))}


def source_shape(fabric: np.ndarray, landmarks: dict) -> tuple[np.ndarray, dict, np.ndarray]:
    labels, count = ndimage.label(fabric)
    if not count:
        raise ValueError("The sleeve has no closed fabric")
    fabric = ndimage.binary_fill_holes(labels == 1 + int(np.argmax(np.bincount(labels.ravel())[1:])))
    contour = outline(fabric)
    hole = np.asarray(landmarks["armhole"], dtype=float)
    cuff = np.asarray(landmarks["cuff"], dtype=float)
    shoulder = hole[0] if hole[0, 1] <= hole[-1, 1] else hole[-1]
    shoulder = contour[nearest(contour, shoulder)]
    ends = np.array([contour[nearest(contour, cuff[0])], contour[nearest(contour, cuff[-1])]])
    centre = contour.mean(axis=0)
    # The outer end of the opening is on the same side of the sleeve as the shoulder point.
    middle = ends.mean(axis=0)
    line = unit(middle - hole.mean(axis=0))
    side = lambda p: float(line[0]*(p - middle)[1] - line[1]*(p - middle)[0])
    turn = float(line[0]*(shoulder - hole.mean(axis=0))[1] - line[1]*(shoulder - hole.mean(axis=0))[0])
    outer, inner = ends if side(ends[0]) * turn >= side(ends[1]) * turn else ends[::-1]
    if np.linalg.norm(outer - inner) < 8 or np.linalg.norm(outer - shoulder) < 20:
        raise ValueError("The sleeve armhole and opening could not be told apart")
    shape = measure(contour, shoulder, outer, inner)
    # A marked opening that leaves part of the sleeve beyond it is the wrong place: the opening is the sleeve's far end.
    if float(((contour - shoulder) @ shape["axis"]).max()) > shape["length"] * 1.08:
        tip = contour[int(np.linalg.norm(contour - hole.mean(axis=0), axis=1).argmax())]
        direction = unit(tip - hole.mean(axis=0))
        reach_along = contour @ direction
        end = contour[reach_along >= reach_along.max() - np.linalg.norm(tip - hole.mean(axis=0)) * .06]
        across_end = np.array([direction[1], -direction[0]])
        ends = np.array([end[int((end @ across_end).argmin())], end[int((end @ across_end).argmax())]])
        middle = ends.mean(axis=0)
        line = unit(middle - hole.mean(axis=0))
        found = ends if side(ends[0]) * turn >= side(ends[1]) * turn else ends[::-1]
        retry = measure(contour, shoulder, *found)
        # Only a long sleeve whose far end is a clear opening is re-measured; a short sleeve keeps its marked hem.
        if np.linalg.norm(found[1] - found[0]) > retry["upper"] * .3 and retry["length"] > shape["length"] * 1.15 and retry["length"] > retry["upper"] * 1.75:
            outer, inner = found
            shape = retry
    # Where the under edge begins. A hanging arm is often marked open far down its side: an armhole is not that deep.
    underarm = hole[-1] if hole[0, 1] <= hole[-1, 1] else hole[0]
    along = float((underarm - shoulder) @ shape["axis"])
    limit = .32 if shape["length"] > shape["upper"] * 1.75 else .85
    shape["underarm"] = float(np.clip(along, 0, shape["length"] * limit))
    shape["outer_point"], shape["inner_point"] = outer, inner
    return fabric, shape, shoulder


def arc(contour: np.ndarray, start: int, end: int, avoid: int) -> np.ndarray:
    """The run of a closed outline from one point to another that does not pass a third."""
    n = len(contour)
    ahead = (start + np.arange((end - start) % n + 1)) % n
    if avoid in set(ahead.tolist()):
        ahead = (start - np.arange((start - end) % n + 1)) % n
    return contour[ahead]


def press(points: np.ndarray, sigma: float = 9.0, step: float = 2.0, corner: float = 40) -> np.ndarray:
    """A drawn edge pressed flat: ripples and wrinkles go, real corners (a cuff step) stay sharp."""
    p = resample(points, step)
    if len(p) < 8:
        return p
    keys = [0] + [k for k in corners(p, False, window=14, degrees=corner) if 4 < k < len(p) - 5] + [len(p) - 1]
    runs = [smooth_run(p[a:b + 1], sigma) for a, b in zip(keys, keys[1:])]
    return np.vstack([runs[0]] + [run[1:] for run in runs[1:]])


def by_place(points: np.ndarray, places: np.ndarray):
    """Look a point up by its place along the sleeve."""
    order = np.argsort(places, kind="stable")
    xs, ys = places[order], points[order]
    return lambda t: np.array([np.interp(t, xs, ys[:, 0]), np.interp(t, xs, ys[:, 1])])


def widths(contour: np.ndarray, shape: dict, shoulder: np.ndarray) -> np.ndarray:
    """Width across the sleeve at 200 places from shoulder to opening, without wrinkle ripples."""
    along, side = (contour - shoulder) @ shape["axis"], (contour - shoulder) @ shape["across"]
    reach = shape["length"] * .008
    bins = np.linspace(.01, .985, 200) * shape["length"]
    values = np.full(len(bins), np.nan)
    for index, at in enumerate(bins):
        near = np.abs(along - at) < reach
        if near.any():
            values[index] = np.ptp(side[near])
    good = np.isfinite(values)
    return ndimage.median_filter(np.interp(bins, bins[good], values[good]), size=9, mode="nearest")


def sections(contour: np.ndarray, shape: dict, shoulder: np.ndarray, marks: dict) -> list[dict]:
    """The sleeve's parts from armhole to opening; widths are fractions of its upper width, places of its length."""
    width = widths(contour, shape, shoulder) / shape["upper"]
    places = np.linspace(.01, .985, 200)
    level = lambda first, last: float(np.median(width[(places >= first) & (places <= last)]))
    cuts = []
    for mark in marks["across"]:
        at = float(mark[:, 0].mean())
        if .2 < at < .985:
            # A cuff seam close to the opening measures the cuff from just past the seam to the end.
            before, after = level(at-.09, at-.025), level(min(at+.025, .975), max(.985, min(.985, at+.09)))
            cuts.append({"at": at, "before": before, "after": after, "step": abs(after-before) > .09 and max(after, before) > min(after, before) * 1.15})
    result, start, top = [], 0.0, 1.0

    def swell(first, last):
        """How far the middle stands out from a straight line between the ends, as a share of the upper width."""
        if last - first < .12:
            return 0.0
        # Near the armhole the photo shows only part of the width, so measure from a third of the way down.
        span = last - first
        start, end = first + span*.3, last - span*.06
        inside = (places >= first + span*.38) & (places <= last - span*.14)
        if not inside.any():
            return 0.0
        a, b = level(start - .015, start + .015), level(end - .03, end)
        line = a + (b - a) * (places[inside] - start) / max(end - start, 1e-6)
        return float(np.clip(np.percentile(width[inside] - line, 80) / 2, 0, .4))
    for cut in cuts:
        # A seam without a change of width is only a line across one section.
        if cut["step"]:
            result.append({"start": start, "end": cut["at"], "top": top, "bottom": max(cut["before"], cut["after"] if cut["after"] < cut["before"] else cut["before"]), "swell": swell(start, cut["at"])})
            start, top = cut["at"], cut["after"]
    result.append({"start": start, "end": 1.0, "top": top, "bottom": level(max(start+.02, .9), .985) if start < .93 else top, "swell": swell(start, 1.0)})
    return result


def details(fabric: np.ndarray, ink: np.ndarray, shape: dict, shoulder: np.ndarray) -> dict:
    """Seams and stitch rows that run from edge to edge, long seams along the sleeve, and ribbing."""
    rim = fabric & ~ndimage.binary_erosion(fabric, iterations=14)
    depth = ndimage.distance_transform_edt(ink)
    ridge = rim & ink & (depth >= ndimage.maximum_filter(depth, 5))
    thickness = float(np.percentile(depth[ridge], 70)) * 2 if ridge.any() else 4.0
    margin = max(4, math.ceil(min(thickness, 14) * 1.25) + 3)
    inner = ink & ndimage.binary_erosion(fabric, iterations=margin)
    chains = join_chains(pixel_chains(inner))
    rows, members = stitch_rows(chains, max(8, round(max(fabric.shape) * .03)))
    length = shape["length"]
    frame = lambda q: np.column_stack(((q - shoulder) @ shape["axis"], (q - shoulder) @ shape["across"])) / [length, shape["upper"]]
    points = lambda chain: np.asarray(chain, dtype=float)[:, ::-1] + .5
    edge = ndimage.distance_transform_edt(fabric)

    def crossing(line):
        """Both ends reach an edge and it runs across rather than along."""
        a, b = line[0], line[-1]
        close = [edge[min(fabric.shape[0]-1, int(q[1])), min(fabric.shape[1]-1, int(q[0]))] for q in (a, b)]
        span = abs(float((b - a) @ shape["across"]))
        local = np.interp((line[:, :].mean(axis=0) - shoulder) @ shape["axis"], shape["bins"], shape["span"] - shape["edge"])
        return max(close) < max(local * .16, margin * 2.2) and span > local * .62 and span > abs(float((b - a) @ shape["axis"])) * .9
    across, stitched, along, ribs = [], [], [], []
    for row in rows:
        line = np.vstack([points(chains[k]) for k in row])
        line = line[np.argsort(line @ shape["across"])]
        local = np.interp((line.mean(axis=0) - shoulder) @ shape["axis"], shape["bins"], shape["span"] - shape["edge"])
        a, b = line[0], line[-1]
        beside = [edge[min(fabric.shape[0]-1, int(q[1])), min(fabric.shape[1]-1, int(q[0]))] for q in (a, b)]
        start = min(float((q - shoulder) @ shape["axis"]) for q in (a, b)) / length
        span = abs(float((b - a) @ shape["across"]))
        if span > local * .5 and span > abs(float((b - a) @ shape["axis"])) and max(beside) < local * .35 and start > .12:
            stitched.append(frame(line[[0, len(line)//2, -1]]))
    for index, chain in enumerate(chains):
        if index in members or len(chain) < 4:
            continue
        line = points(chain)
        run = float(np.linalg.norm(line[-1] - line[0]))
        if crossing(line):
            line = line[np.argsort(line @ shape["across"])]
            across.append(frame(line[[0, len(line)//2, -1]]))
        elif run > length * .5 and abs(float(unit(line[-1] - line[0]) @ shape["axis"])) > .9:
            line = line[np.argsort(line @ shape["axis"])]
            along.append(frame(line[np.linspace(0, len(line)-1, 12).astype(int)]))
        elif run > length * .01 and abs(float(unit(line[-1] - line[0]) @ shape["axis"])) > .86:
            ribs.append((min(float((q - shoulder) @ shape["axis"]) for q in (line[0], line[-1])) / length,))

    def distinct(lines, gap):
        kept = []
        for line in sorted(lines, key=lambda q: q[1, 0]):
            if not kept or line[:, 0].mean() - kept[-1][:, 0].mean() > gap:
                kept.append(line)
        return kept
    across = distinct(across, .02)

    def ordered(row):
        pieces = [points(chains[k]) for k in row]
        every = np.vstack(pieces)
        centre = every.mean(axis=0)
        direction = np.linalg.svd(every - centre, full_matrices=False)[2][0]
        # Dashes follow on from the nearest end, so a curved row stays one clean line.
        pieces.sort(key=lambda q: float((q.mean(axis=0) - centre) @ direction))
        line = pieces.pop(0)
        line = line if float((line[-1] - line[0]) @ direction) >= 0 or len(pieces) == 0 else line[::-1]
        while pieces:
            gaps = [(float(np.linalg.norm(q[0] - line[-1])), k, False) for k, q in enumerate(pieces)] + [(float(np.linalg.norm(q[-1] - line[-1])), k, True) for k, q in enumerate(pieces)]
            _, k, backwards = min(gaps)
            piece = pieces.pop(k)
            line = np.vstack((line, piece[::-1] if backwards else piece))
        return line
    depth_at = lambda line: edge[np.clip(line[:, 1].astype(int), 0, fabric.shape[0]-1), np.clip(line[:, 0].astype(int), 0, fabric.shape[1]-1)]
    seams, rows_inside = [], []
    for index, chain in enumerate(chains):
        if index in members or len(chain) < 4:
            continue
        line = points(chain)
        run = float(np.linalg.norm(line[-1] - line[0]))
        travel = float(np.linalg.norm(np.diff(line, axis=0), axis=1).sum())
        if crossing(line) or travel < length * .03:
            continue
        if run < length * .06 and abs(float(unit(line[-1] - line[0]) @ shape["axis"])) > .86:
            continue
        seams.append(line)
    for row in rows:
        line = ordered(row)
        travel = float(np.linalg.norm(np.diff(line, axis=0), axis=1).sum())
        a, b = line[0], line[-1]
        local = np.interp((line.mean(axis=0) - shoulder) @ shape["axis"], shape["bins"], shape["span"] - shape["edge"])
        if abs(float((b - a) @ shape["across"])) > local * .5 and abs(float((b - a) @ shape["across"])) > abs(float((b - a) @ shape["axis"])):
            continue
        # Topstitching that follows the outline (the underarm seam, the armhole) belongs to the garment, not a panel.
        if travel < length * .03 or float(np.median(depth_at(line))) < shape["upper"] * .15:
            continue
        rows_inside.append(line)
    def merge(lines, reach_gap):
        """Pieces of one seam broken by a notch or a gap join up; side-by-side rows (a twin seam) stay apart."""
        lines = [line for line in lines]
        joined = True
        while joined:
            joined = False
            for i in range(len(lines)):
                for j in range(len(lines)):
                    if i == j:
                        continue
                    for one in (lines[i], lines[i][::-1]):
                        for two in (lines[j], lines[j][::-1]):
                            step = two[0] - one[-1]
                            if np.linalg.norm(step) > reach_gap:
                                continue
                            leaving, arriving = unit(one[-1] - one[max(0, len(one)-12)]), unit(two[min(len(two)-1, 11)] - two[0])
                            if float(leaving @ arriving) > .6 and (np.linalg.norm(step) < 3 or float(unit(step) @ leaving) > .6):
                                lines[i] = np.vstack((one, two))
                                del lines[j]
                                joined = True
                                break
                        if joined:
                            break
                    if joined:
                        break
                if joined:
                    break
        return lines
    rows_inside = merge(rows_inside, shape["upper"] * .14)
    seams = merge(seams, shape["upper"] * .1)
    run_length = lambda line: float(np.linalg.norm(np.diff(line, axis=0), axis=1).sum())
    rows_inside = [line for line in rows_inside if run_length(line) >= length * .1]
    seams = [line for line in seams if run_length(line) >= length * .08]

    crossing_ink = [points(chain) for index, chain in enumerate(chains) if index not in members and len(chain) >= 4 and crossing(points(chain))]
    crossing_ink += [np.vstack([points(chains[k]) for k in row]) for row in rows]
    crossing_ink = np.vstack(crossing_ink) if crossing_ink else np.zeros((0, 2))

    def anchored(line, slack):
        """A seam runs from edge to edge (or to a seam across the sleeve); a fold or a wrinkle line stops in the open fabric."""
        local = float(np.interp((line.mean(axis=0) - shoulder) @ shape["axis"], shape["bins"], shape["span"] - shape["edge"]))
        reach_limit = max(margin * 3, local * slack)
        for end in line[[0, -1]]:
            if depth_at(end[None])[0] < reach_limit:
                continue
            others = crossing_ink[np.linalg.norm(crossing_ink - end, axis=1) > 2] if len(crossing_ink) else crossing_ink
            # Its own row's points do not count: only ink that is a different line.
            others = others[np.min(np.linalg.norm(others[:, None] - line[None, ::max(1, len(line)//60)], axis=2), axis=1) > 6] if len(others) else others
            if not len(others) or float(np.min(np.linalg.norm(others - end, axis=1))) > reach_limit:
                return False
        return True
    seams = [line for line in seams if anchored(line, .15)]
    gap = lambda one, two:float(np.median(np.min(np.linalg.norm(one[:, None] - two[None, ::max(1, len(two)//200)], axis=2), axis=1)))
    panels, paired = [], set()
    for line in seams:
        panels.append({"kind": "seam", "points": frame(line)})
    # A row with others running close beside it (whole, or in pieces) is a topstitched seam.
    rows_inside.sort(key=lambda line: -len(line))
    twins = []
    for i, one in enumerate(rows_inside):
        if i in paired:
            continue
        partners = [j for j in range(i + 1, len(rows_inside)) if j not in paired and gap(rows_inside[j], one) < shape["upper"] * .09]
        if not partners:
            continue
        paired.update([i, *partners])
        normal = np.gradient(ndimage.gaussian_filter1d(one, 3, axis=0), axis=0)[:, ::-1] * [1, -1]
        normal = normal / np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-6)
        others = np.vstack([rows_inside[j] for j in partners])
        nearest_other = others[np.argmin(np.linalg.norm(one[:, None] - others[None, ::max(1, len(others)//300)], axis=2), axis=1) * max(1, len(others)//300)]
        side_gap = float(np.median(((nearest_other - one) * normal).sum(axis=1)))
        middle = one + normal * side_gap / 2
        if not any(gap(seam, middle) < shape["upper"] * .03 for seam in seams):
            twins.append(middle)
        else:
            panels.append({"kind": "stitch", "points": frame(one)})
            panels.extend({"kind": "stitch", "points": frame(rows_inside[j])} for j in partners)
    # A single row carrying straight on from a topstitched seam is the rest of that seam.
    for i, one in enumerate(rows_inside):
        if i in paired:
            continue
        for k, middle in enumerate(twins):
            joined = merge([middle, one], shape["upper"] * .2)
            if len(joined) == 1:
                twins[k] = joined[0]
                paired.add(i)
                break
    panels.extend({"kind": "twin", "points": frame(middle)} for middle in twins if anchored(middle, .2))
    for i, one in enumerate(rows_inside):
        if i not in paired and anchored(one, .15):
            panels.append({"kind": "stitch", "points": frame(one)})
    band = [line for line in across if line[:, 0].mean() > .72]
    cuff_ribs = [rib for rib in ribs if rib[0] > .7]
    ribbed = None
    if len(cuff_ribs) >= 6:
        start = float(np.median([rib[0] for rib in cuff_ribs]))
        close = [line for line in band if abs(line[:, 0].mean() - start) < .07]
        # Ribs start at a cuff seam even where the drawn seam is broken up by them.
        ribbed = close[-1] if close else np.array([[start, 0.0], [start, .25], [start, .5]])
        if not close:
            across.append(ribbed)
    return {"across": across, "stitched": distinct(stitched, .006), "along": along, "ribbed": ribbed, "panels": panels}


def attach_once(fabric: np.ndarray, ink: np.ndarray, landmarks: dict, body: np.ndarray, native: np.ndarray, side: str, shorten: float = 1.0) -> dict:
    if side == "right":
        body, native = np.fliplr(body), np.fliplr(native)
    # Some garments (the hoodie) draw their sleeves inside the body layer: the body is what is left without them.
    if (body & native).sum() > native.sum() * .3:
        body = body & ~ndimage.binary_erosion(native, iterations=2)
    fabric, shape, shoulder = source_shape(fabric, landmarks)
    marks = details(fabric, ink, shape, shoulder)
    parts = sections(outline(fabric), shape, shoulder, marks)

    edge = armhole_edge(body, native)
    top, low = edge[0], edge[-1]
    drop = float(np.linalg.norm(low - top))
    own = outline(native)
    hem = own[int(own[:, 0].argmin())]
    far = own[int((own[:, 1] - own[:, 0] * .2).argmax())]
    reference = measure(own, top, hem, far)
    full = reference["upper"]
    ratio = shape["length"] / shape["upper"]
    long = ratio > 1.75 or len(parts) > 1 and ratio > 1.5 or ratio > 1.4 and parts[-1]["bottom"] < .6

    # A garment with its own long sleeves (a hoodie) shows how a sleeve hangs on it, and how long and full it is.
    lowest = own[int(own[:, 1].argmax())]
    native_long = float(lowest[1] - top[1]) > max(full * 1.75, drop * 1.15)
    if long and native_long:
        hang = float(np.linalg.norm(lowest - top))
        length = float(np.clip(ratio * full, hang, hang * 1.06)) * shorten
        axis = unit(lowest - top)
        hemline = np.array([axis[1], -axis[0]])
    elif long:
        length = float(np.clip(ratio * full, drop * 1.8, drop * 2.15)) * shorten
        axis = unit(np.array([-.46, 1.0]))
        for lower in np.linspace(0, .46, 10):
            axis = unit(np.array([-.46 + lower, 1.0]))
            if (top + axis * length)[0] > 30:
                break
        hemline = np.array([axis[1], -axis[0]])
    else:
        length = float(np.clip(ratio * full, reference["length"] * .92, reference["length"] * 1.4)) * shorten
        axis, hemline = reference["axis"], unit(far - hem)
        native_opening = float(np.linalg.norm(far - hem))
    if hemline[0] < 0:
        hemline = -hemline

    # Where the upload's own outline runs, in its frame: along its length, and across in shares of its upper width.
    source = outline(fabric)
    in_frame = lambda q: np.column_stack(((q - shoulder) @ shape["axis"], (q - shoulder) @ shape["across"])) / [shape["length"], shape["upper"]]
    corner_shoulder, corner_outer, corner_inner = nearest(source, shoulder), nearest(source, shape["outer_point"]), nearest(source, shape["inner_point"])
    outer_source = in_frame(arc(source, corner_shoulder, corner_outer, corner_inner))
    early = np.flatnonzero(outer_source[:len(outer_source)//3, 0] < .01)
    if len(early):
        outer_source = np.vstack(([[0.0, 0.0]], outer_source[early[-1] + 1:]))
    far_source = in_frame(arc(source, corner_shoulder, corner_inner, corner_outer))
    inner_u, inner_v = in_frame(np.asarray(shape["inner_point"], dtype=float)[None])[0]
    shear = float(np.clip((inner_u - 1) / max(inner_v * inner_u, .05), -1.2, 1.2)) if long else 0.0
    level = lambda uv: np.column_stack((uv[:, 0] - shear * uv[:, 1] * np.clip(uv[:, 0], 0, None), uv[:, 1]))
    outer_source, far_source = level(outer_source), level(far_source)
    source_outer, source_far = by_place(outer_source, outer_source[:, 0]), by_place(far_source, far_source[:, 0])

    # Pairs of points, outer and under, from the armhole down: where a section ends and the next begins.
    stations: list[tuple[np.ndarray, np.ndarray]] = []
    traced = None
    if long:
        # A long sleeve follows the upload's own outline (a balloon, a gathered cuff), scaled to the garment and pressed flat.
        start = int(np.argmax(far_source[:, 0] >= max(shape["underarm"] / shape["length"], float((low - top) @ axis) / length + .05)))
        under_source = far_source[start:] if len(far_source) - start >= 8 else far_source[len(far_source)//3:]
        # Pressed flat, a sleeve hangs straight: a drawn bend goes, its widths (a balloon, a gathered cuff) stay.
        armpit = float(np.clip(under_source[0, 0], .02, .6))
        places = np.linspace(armpit, 1, 80)
        middle = ndimage.gaussian_filter1d(np.array([(source_outer(t)[1] + source_far(t)[1]) / 2 for t in places]), 4, mode="nearest")
        bend = middle - (middle[0] + (middle[-1] - middle[0]) * (places - armpit) / (1 - armpit))
        straighten = lambda uv: np.column_stack((uv[:, 0], uv[:, 1] - np.interp(uv[:, 0], places, bend, left=0.0, right=float(bend[-1]))))
        outer_source, under_source = straighten(outer_source), straighten(under_source)
        upper_arm = (places >= armpit + .02) & (places <= armpit + .22)
        reference_width = float(np.median([source_far(t)[1] - source_outer(t)[1] for t in places[upper_arm]])) if upper_arm.any() else 1.0
        widest = float(np.max([source_far(t)[1] - source_outer(t)[1] for t in places]))
        native_widest = float(np.max(reference["span"] - reference["edge"])) / max(float(np.linalg.norm(reference["axis"])), 1e-6)
        size = min(full / max(reference_width, .3), (1.0 if native_long else 1.35) * native_widest / max(widest, .3))
        # A band cuff is at least as deep as the Builder's own (a drawing often squashes it).
        band = len(parts) > 1 and parts[-1]["end"] - parts[-1]["start"] < .12 and parts[-1]["top"] < parts[-2]["bottom"] * .9
        band_start = parts[-1]["start"] if band else 1.0
        band_to = 1 - max(1 - band_start, min(.075, 1 - band_start + .05)) if band else 1.0
        remap = lambda t: np.where(np.asarray(t) <= band_start, np.asarray(t) * band_to / max(band_start, 1e-6), band_to + (np.asarray(t) - band_start) * (1 - band_to) / max(1 - band_start, 1e-6))
        place = lambda uv: top + np.outer(remap(uv[:, 0]) * length, axis) + np.outer(uv[:, 1] * size, hemline)
        firm = max(9.0, length * .03 / 2)
        outer_line = press(place(outer_source), firm, corner=58)
        under_line = press(place(under_source), firm, corner=58)
        reach_out = under_line - low
        ahead = reach_out @ axis
        # Only within the first section: a layered sleeve's step stays where it is.
        first_end = float(remap(parts[0]["end"])) if len(parts) > 1 else .6
        window = np.flatnonzero((ahead > length * .03) & (ahead < length * (first_end - .02)))
        if len(window):
            # The upload is fuller than the armhole: one clean line out to where it meets the upload's edge, never a hook.
            touch = int(window[np.argmax((reach_out[window] @ hemline) / ahead[window])])
            bridge = np.linspace(low, under_line[touch], max(3, int(np.linalg.norm(under_line[touch] - low) / 2)))
            under_line = press(np.vstack((bridge, under_line[touch + 1:])), 6.0, corner=58)
        else:
            # Narrower: the edge eases in from the underarm.
            travel = np.r_[0, np.cumsum(np.linalg.norm(np.diff(under_line, axis=0), axis=1))]
            ease = np.clip(travel / max(travel[-1] * .4, 1e-6), 0, 1)
            under_line = press(under_line + np.outer(1 - ease * ease * (3 - 2 * ease), low - under_line[0]), firm, corner=58)
        under_line[0] = low
        along_of = lambda q: ((np.asarray(q) - top) @ axis) / length
        # The opening is square across the sleeve: both edges end at the same place.
        # A small difference is drawing error and is squared off; a clearly slanted hem stays slanted.
        ends_along = [float(along_of(outer_line[-1])), float(along_of(under_line[-1]))]
        finish = max(ends_along)
        carry = lambda line: line if float(along_of(line[-1])) >= finish - .002 else np.vstack((line, line[-1] + axis * (finish - float(along_of(line[-1]))) * length))
        outer_line, under_line = carry(outer_line), carry(under_line)
        outer_at = by_place(outer_line, along_of(outer_line))
        far_line = np.vstack((edge, under_line))
        under_at = by_place(far_line, along_of(far_line))
        edge_at = lambda t: (outer_at(float(remap(t))), under_at(float(remap(t))))
        if band and marks["ribbed"] is None:
            # A sweatshirt band cuff is rib knit, like the Builder's own.
            marks["ribbed"] = np.array([[band_start, 0.0], [band_start, .5], [band_start, 1.0]])
            marks["stitched"] = [mark for mark in marks["stitched"] if float(mark[:, 0].mean()) < band_start - .02]

        def across_at(t):
            """The width across a seam at a step: the narrower side's."""
            before, after = edge_at(t - .004), edge_at(t + .004)
            return before if np.linalg.norm(before[1] - before[0]) < np.linalg.norm(after[1] - after[0]) else after
        for index, part in enumerate(parts):
            stations.append((top, low) if index == 0 else across_at(part["start"]))
            stations.append(across_at(part["end"]) if index < len(parts) - 1 else (outer_line[-1], under_line[-1]))
        traced = (outer_line, under_line)
    else:
        outer = top + axis * length
        longer = (length - reference["length"]) / reference["length"]
        opening = native_opening * (float(np.clip(parts[-1]["bottom"] * full / native_opening, .72, 1.35)) if longer > .12 else 1.0)
        inner = outer + hemline * opening if longer > .12 else low
        if longer > .12 and float((inner - low) @ axis) < drop * .05:
            inner = inner + axis * (drop * .05 - float((inner - low) @ axis))
        stations = [(top, low), (outer, inner)]

    everything = np.vstack([np.array([q for pair in stations for q in pair])] + (list(traced) if traced else []))
    if everything.min() < 6 or everything[:, 1].max() > body.shape[0] - 6:
        raise ValueError("Sleeve cannot fit this garment canvas while retaining its length and armhole connection.")

    flip = (lambda q: np.column_stack((body.shape[1] - np.asarray(q, dtype=float)[:, 0], np.asarray(q, dtype=float)[:, 1]))) if side == "right" else (lambda q: np.asarray(q, dtype=float))
    text = lambda q: "{:.3f},{:.3f}".format(*flip(np.asarray([q]))[0])

    def eased(a, b, bow):
        """A pressed edge: straight, with at most the slight curve the built-in long sleeves have."""
        chord = b - a
        normal = np.array([chord[1], -chord[0]]) / max(float(np.linalg.norm(chord)), 1e-6)
        if normal[0] > 0:
            normal = -normal
        lift = normal * float(np.linalg.norm(chord)) * bow * 4/3
        return f"C{text(a + chord/3 + lift)} {text(a + chord*2/3 + lift)} {text(b)}"

    back = smooth_run(flip(resample(edge[::-1])), 3.0)
    seam = curves(back, .5)
    def long_side(a, b, outward, amount):
        """One long side of a section: straight, or one smooth outward curve for a full sleeve."""
        chord = b - a
        lift = outward * amount * 4/3
        return f"C{text(a + chord*.3 + lift)} {text(a + chord*.7 + lift)} {text(b)}"
    out_dir = -np.array([axis[1], -axis[0]]) if np.array([axis[1], -axis[0]])[0] > 0 else np.array([axis[1], -axis[0]])
    # Only a sleeve that is really full (a balloon) curves; an ordinary sleeve stays straight however it was photographed.
    swells = [min(max(0.0, part["swell"] - .12) * full * 1.4, float(np.linalg.norm(stations[i*2+1][0] - stations[i*2][0])) * .1) for i, part in enumerate(parts)] if long else [0.0]
    d = "M" + text(top)
    for index in range(len(stations)//2):
        first, last = stations[index*2], stations[index*2+1]
        if index:
            d += "L" + text(first[0])
        # A full first section also takes the shoulder's slight natural curve.
        d += long_side(first[0], last[0], out_dir, max(swells[index] if index < len(swells) else 0.0, float(np.linalg.norm(last[0]-first[0])) * (.012 if long and index == 0 else 0)))
    d += "L" + text(stations[-1][1])
    for index in range(len(stations)//2 - 1, -1, -1):
        first, last = stations[index*2], stations[index*2+1]
        d += long_side(last[1], first[1], -out_dir, (swells[index] if index < len(swells) else 0.0) * (.6 if index == 0 else 1))
        if index:
            d += "L" + text(stations[index*2-1][1])
    if traced:
        outer_line, under_line = traced
        d = "M" + text(top) + curves(flip(outer_line), .6) + "L" + text(under_line[-1]) + curves(flip(under_line[::-1]), .6)
    d += f"L{back[0,0]:.3f},{back[0,1]:.3f}" + seam + "Z"

    def at(t):
        """Outer and under point at a place along the source sleeve, on the pressed sleeve."""
        if traced:
            return edge_at(t)
        for index, part in enumerate(parts):
            if t <= part["end"] + 1e-6 or index == len(parts)-1:
                first, last = stations[index*2], stations[index*2+1]
                share = float(np.clip((t - part["start"]) / max(1e-6, part["end"] - part["start"]), 0, 1))
                low_outer, low_inner = last
                outer_point = first[0] + (low_outer - first[0]) * share
                if index == 0:
                    # Crossing lines stay parallel to the hem; above the underarm they end on the armhole side.
                    room = max(float((low_inner - low) @ axis), 1e-6)
                    level = float((low_outer - outer_point) @ axis)
                    inner_point = low_inner + (low - low_inner) * float(np.clip(level / room, 0, 1))
                else:
                    inner_point = first[1] + (low_inner - first[1]) * share
                return outer_point, inner_point
    lines = []
    steps = [part["end"] for part in parts[:-1]]
    for index, part in enumerate(parts[:-1]):
        outer_point, inner_point = stations[index*2+1]
        lines.append(f'<path data-line-kind="construction" d="M{text(outer_point)}L{text(inner_point)}" fill="none" stroke-width="{CONSTRUCTION}"/>')
    for mark in marks["across"]:
        place = float(mark[:, 0].mean())
        if any(abs(place - step) < .05 for step in steps) or not .3 < place < .99:
            continue
        outer_point, inner_point = at(place)
        lines.append(f'<path data-line-kind="construction" d="M{text(outer_point)}L{text(inner_point)}" fill="none" stroke-width="{CONSTRUCTION}"/>')
    final_outer, final_inner = stations[-1]
    if marks["ribbed"] is not None:
        place = float(marks["ribbed"][:, 0].mean())
        near = [k for k, part in enumerate(parts[:-1]) if abs(part["end"] - place) < .06]
        first, last = stations[near[-1]*2+2] if near else at(place)
        count = max(6, round(float(np.linalg.norm(last - first)) / 10))
        for t in np.arange(1, count) / count:
            lines.append(f'<path data-texture="rib" data-line-kind="rib" d="M{text(first + (last-first)*t)}L{text(final_outer + (final_inner-final_outer)*t)}" fill="none" stroke-width="{TEXTURE}"/>')
    # Stitch rows sit at the Builder's hem spacing above the hem or seam they belong to.
    hems = [stations[index*2+1] for index in range(len(parts))]
    ends = [part["end"] for part in parts]
    drawn = {}
    for mark in marks["stitched"]:
        place = float(mark[:, 0].mean())
        owner = min(range(len(ends)), key=lambda k: abs(ends[k] - place))
        if abs(ends[owner] - place) < .16 and not (owner == len(parts)-1 and marks["ribbed"] is not None and place > float(marks["ribbed"][:, 0].mean())):
            drawn[owner] = min(2, drawn.get(owner, 0) + 1)
    for owner, count in drawn.items():
        outer_point, inner_point = hems[owner]
        above_outer, above_inner = stations[owner*2]
        for row in range(count):
            inset = 22 + row * 12
            slide = lambda q, r: q + unit(r - q) * inset
            lines.append(f'<path data-line-kind="stitch" d="M{text(slide(outer_point, above_outer))}L{text(slide(inner_point, above_inner) if np.linalg.norm(above_inner - inner_point) > inset + 4 else inner_point - axis * inset)}" fill="none" stroke-width="{STITCH}" stroke-dasharray="{STITCH_DASH}"/>')
    fill = np.zeros(body.shape, np.uint8)
    outline_points = np.vstack((traced[0], traced[1][::-1], edge[::-1])) if traced else np.array([top, *[pair[0] for pair in stations[1:]], *[pair[1] for pair in stations[::-1]]])
    cv2.fillPoly(fill, [np.round(outline_points).astype(np.int32)], 1)
    inside = ndimage.binary_erosion(fill.astype(bool), iterations=7)

    def placed(uv):
        """A point inside the upload to the same share of the way across the pressed sleeve."""
        uv = level(np.asarray(uv, dtype=float))
        result = []
        for u, v in uv:
            low_v, high_v = float(source_outer(u)[1]), float(source_far(u)[1])
            share = float(np.clip((v - low_v) / max(high_v - low_v, 1e-6), 0, 1))
            outer_point, inner_point = at(float(np.clip(u, 0, 1)))
            result.append(outer_point + (inner_point - outer_point) * share)
        return np.array(result)

    def kept(line):
        """The longest run of a line that stays inside the sleeve."""
        on = inside[np.clip(np.round(line[:, 1]).astype(int), 0, inside.shape[0]-1), np.clip(np.round(line[:, 0]).astype(int), 0, inside.shape[1]-1)]
        labels, count = ndimage.label(on)
        if not count:
            return line[:0]
        return line[labels == 1 + int(np.argmax(np.bincount(labels)[1:]))]

    def reach(line):
        """A seam ends on the outline, not just short of it."""
        for end, inward in ((0, 1), (-1, -2)):
            direction = unit(line[end] - line[inward])
            for step in range(1, 40):
                probe = line[end] + direction * step
                if not fill[min(fill.shape[0]-1, max(0, int(round(probe[1])))), min(fill.shape[1]-1, max(0, int(round(probe[0]))))]:
                    if step < 36:
                        line = np.vstack((probe, line)) if end == 0 else np.vstack((line, probe))
                    break
        return line

    def offset(line, by):
        normal = np.gradient(line, axis=0)[:, ::-1] * [1, -1]
        return line + normal / np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-6) * by
    for panel in marks["panels"]:
        line = press(placed(panel["points"]), 4.0)
        if len(line) < 6 or float(np.linalg.norm(line[-1] - line[0])) < 24:
            continue
        if panel["kind"] in ("seam", "twin"):
            # Small gaps left where the seam meets the outline close up; the seam itself is never shortened.
            seam_line = reach(line)
            lines.append(f'<path data-line-kind="construction" data-panel-seam="true" d="M{text(seam_line[0])}{curves(flip(seam_line), .6)}" fill="none" stroke-width="{CONSTRUCTION}"/>')
        rows = [offset(line, 9), offset(line, -9)] if panel["kind"] == "twin" else [line] if panel["kind"] == "stitch" else []
        for row in rows:
            row = kept(row)
            if len(row) > 12:
                lines.append(f'<path data-line-kind="stitch" d="M{text(row[0])}{curves(flip(row), .6)}" fill="none" stroke-width="{STITCH}" stroke-dasharray="{STITCH_DASH}"/>')
    join = f'<path data-sleeve-join="true" fill="none" d="M{back[0,0]:.3f},{back[0,1]:.3f}{seam}"/>'
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048"><title>Custom sleeve</title>'
           f'<g id="fabric" fill="#000000"><path fill-rule="evenodd" d="{d}"/></g>'
           f'<g id="outline" fill="none" stroke="#141414" stroke-width="{OUTLINE}" stroke-linejoin="round" stroke-linecap="round"><path d="{d}"/></g>'
           f'<g id="construction" fill="none" stroke="#141414" stroke-linecap="round" stroke-linejoin="round">{"".join(lines)}</g>{join}</svg>')
    old = native & ~ndimage.binary_dilation(body, iterations=3)
    keep = ~ndimage.binary_dilation(old, iterations=10) | body
    if side == "right":
        keep = np.fliplr(keep)
    return {"svg": svg, "keep": keep, "anchors": flip(np.array([top, low])).round().astype(int).tolist(),
            "scale": length / shape["length"]}


def attach(fabric: np.ndarray, ink: np.ndarray, landmarks: dict, body: np.ndarray, native: np.ndarray, side: str) -> dict:
    """A sleeve always fits: if the garment cannot hold its full length, it is shortened until it does."""
    for shorten in (1.0, .92, .84, .76, .68, .6):
        try:
            result = attach_once(fabric, ink, landmarks, body, native, side, shorten)
            result["shortened"] = round(1 - shorten, 2)
            return result
        except ValueError as error:
            if "cannot fit this garment canvas" not in str(error):
                raise
    raise ValueError("This sleeve is far longer than the garment allows; crop it closer to the sleeve and retry.")


def check(svg: str) -> None:
    """Render proof: one complete piece, inside the canvas."""
    import resvg_py

    alpha = np.asarray(Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string=svg, width=1024, height=1024))).convert("RGBA"))[..., 3] > 127
    labels, count = ndimage.label(alpha, np.ones((3, 3)))
    if not count or np.bincount(labels.ravel())[1:].max() < alpha.sum() * .99:
        raise ValueError("The attached sleeve is not one complete piece")
