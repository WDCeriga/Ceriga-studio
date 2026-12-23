"""Bounded curve fitting and real centre-line strokes for newly generated parts.

Original catalogue SVGs are never read or rewritten here. Raster masks remain the
geometry evidence; fitted fabric must pass a rendered overlap check before use.
"""
from __future__ import annotations

import io
import math
import re
from xml.sax.saxutils import escape

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

OUTLINE, CONSTRUCTION, STITCH = 4.8, 3.6, 2.4
# The Builder's own stitch (TECH_STITCH_DASH / TECH_STITCH_GAP): uploads never copy a photo's dash length.
STITCH_DASH = "9 9"


def unit(v):
    return v / max(float(np.linalg.norm(v)), 1e-12)


def curves(points, tolerance=1.0, depth=0, first=None, last=None):
    """Least-squares cubic fit, split at measured error; tangent-continuous at splits."""
    p = np.asarray(points, dtype=float)
    a, b = p[0], p[-1]
    fmt = lambda v: f"{v[0]:.3f},{v[1]:.3f}"
    if len(p) < 3:
        return "L" + fmt(b)
    # Tangents use a window: one raster step only has eight possible directions and kinks every join.
    w = min(4, len(p)-1)
    ta = unit(p[w] - a) if first is None else first
    tb = unit(p[-1-w] - b) if last is None else last
    lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    chord = float(np.linalg.norm(b - a))
    t = lengths / max(lengths[-1], 1e-12)
    for _ in range(3):
        u = 1 - t
        k, l = 3 * u * u * t, 3 * u * t * t
        matrix = np.stack((k[:, None] * ta, l[:, None] * tb), axis=2).reshape(-1, 2)
        residual = p - (u**3 + k)[:, None] * a - (t**3 + l)[:, None] * b
        alpha = np.linalg.lstsq(matrix, residual.ravel(), rcond=None)[0]
        alpha = np.clip(alpha, chord * .03, max(chord / 3, lengths[-1] * .8))
        c, d = a + ta * alpha[0], b + tb * alpha[1]
        q = u[:, None]**3 * a + k[:, None] * c + l[:, None] * d + t[:, None]**3 * b
        errors = np.linalg.norm(q - p, axis=1)
        if errors.max() <= tolerance:
            break
        # Newton step on the parameter, so a good curve is not split for uneven spacing.
        d1 = 3*(u*u)[:, None]*(c-a) + 6*(u*t)[:, None]*(d-c) + 3*(t*t)[:, None]*(b-d)
        step = ((q-p)*d1).sum(axis=1) / np.maximum((d1*d1).sum(axis=1), 1e-9)
        t = np.maximum.accumulate(np.clip(t - step, 0, 1))
        t[0], t[-1] = 0, 1
    split = int(errors.argmax())
    if errors[split] > tolerance and 0 < split < len(p)-1 and depth < 12:
        lo, hi = max(0, split-4), min(len(p)-1, split+4)
        tangent = unit(p[hi] - p[lo])
        return curves(p[:split+1], tolerance, depth+1, ta, -tangent) + curves(p[split:], tolerance, depth+1, tangent, tb)
    return "C" + fmt(c) + " " + fmt(d) + " " + fmt(b)


def resample(points, step=1.0):
    p = np.asarray(points, dtype=float)
    lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    if lengths[-1] < step:
        return p[[0, -1]]
    at = np.linspace(0, lengths[-1], max(2, round(lengths[-1]/step)+1))
    return np.stack([np.interp(at, lengths, p[:, i]) for i in (0, 1)], axis=1)


def smooth_run(p, sigma):
    """Gaussian along the line; odd reflection keeps both ends exactly where they were drawn."""
    if len(p) < 5 or sigma <= 0:
        return p
    pad = min(len(p)-1, math.ceil(sigma*4))
    ext = np.vstack((2*p[0]-p[pad:0:-1], p, 2*p[-1]-p[-2:-pad-2:-1]))
    return ndimage.gaussian_filter1d(ext, sigma, axis=0, mode="nearest")[pad:pad+len(p)]


def corners(p, closed, window=8, degrees=38):
    """Real pattern corners (points, notches, hem ends), not raster steps."""
    n = len(p)
    if n < window*2+1:
        return []
    base = ndimage.gaussian_filter1d(p, 1.2, axis=0, mode="wrap" if closed else "nearest")
    i = np.arange(n)
    back = base[(i-window) % n] if closed else base[np.maximum(i-window, 0)]
    ahead = base[(i+window) % n] if closed else base[np.minimum(i+window, n-1)]
    v1, v2 = base-back, ahead-base
    norm = np.linalg.norm(v1, axis=1)*np.linalg.norm(v2, axis=1)
    angle = np.degrees(np.arccos(np.clip((v1*v2).sum(axis=1)/np.maximum(norm, 1e-9), -1, 1)))
    if not closed:
        angle[:window] = angle[-window:] = 0
    found = []
    for index in np.argsort(-angle):
        if angle[index] < degrees:
            break
        gap = [min(abs(index-k), n-abs(index-k)) if closed else abs(index-k) for k in found]
        if not gap or min(gap) >= window:
            found.append(int(index))
    return sorted(found)


def straight(points, tolerance=1.2):
    """An edge drawn straight by eye is straight in the flat."""
    a, b = points[0], points[-1]
    chord = b - a
    length = float(np.linalg.norm(chord))
    if length < 10:
        return False
    normal = np.array([-chord[1], chord[0]]) / length
    return float(np.abs((points - a) @ normal).max()) <= (max(tolerance, min(3.0, length * .007)) if tolerance > .6 else tolerance)


def parallel_rows(rows, gap):
    """A double-needle seam is one row at this size; drop rows that would merge with a longer one."""
    kept = []
    for row in sorted(rows, key=lambda r: -r[1]):
        pixels = row[2].astype(float)
        if not any(np.median(np.sqrt(((pixels[:, None, :] - other[2][None, ::2, :].astype(float))**2).sum(axis=2)).min(axis=1)) < gap for other in kept):
            kept.append(row)
    return kept


def fitted(points, closed=False, sigma=4.0, tolerance=.8, scale=1.0, offset=(0, 0), to=None):
    """Smooth between real corners, then fit. `points` and tolerances are source pixels."""
    to = to or (lambda q: q*scale + np.asarray(offset))
    if closed:
        p = resample(np.vstack((points, points[:1])))[:-1]
        if len(p) < 12:
            return ""
        breaks = corners(p, True)
        if not breaks:
            q = to(ndimage.gaussian_filter1d(p, sigma, axis=0, mode="wrap") if sigma > 0 else p)
            tangent = unit(q[4] - q[-4])
            half = len(q)//2
            middle = unit(q[half+4] - q[half-4])
            return (f"M{q[0,0]:.3f},{q[0,1]:.3f}" + curves(q[:half+1], tolerance*scale, 0, tangent, -middle)
                    + curves(np.vstack((q[half:], q[:1])), tolerance*scale, 0, middle, -tangent) + "Z")
        p = np.roll(p, -breaks[0], axis=0)
        breaks = [k-breaks[0] for k in breaks]
        p = np.vstack((p, p[:1]))
        ends = breaks + [len(p)-1]
    else:
        p = resample(points)
        ends = [0, *corners(p, False), len(p)-1]
    start = to(p[:1])[0]
    d = f"M{start[0]:.3f},{start[1]:.3f}"
    for i, j in zip(ends, ends[1:]):
        if j > i:
            if straight(p[i:j+1], min(1.2, tolerance*1.5)):
                end = to(p[j:j+1])[0]
                d += f"L{end[0]:.3f},{end[1]:.3f}"
            else:
                d += curves(to(smooth_run(p[i:j+1], sigma)), tolerance*scale)
    return d + ("Z" if closed else "")


def closed_path(mask, scale=1.0, offset=(0, 0), tolerance=.8, sigma=4.0):
    # Pixel centres are not fabric edges. Supersample before contour extraction so
    # a fitted boundary does not erode narrow bands by half a source pixel.
    contours, _ = cv2.findContours(cv2.resize(mask.astype(np.uint8),None,fx=4,fy=4,interpolation=cv2.INTER_NEAREST), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    paths = []
    for contour in contours:
        points = (contour[:, 0, :].astype(float)+.5)/4
        if len(points) < 16 or abs(cv2.contourArea(contour)) < 48:
            continue
        paths.append(fitted(points, True, sigma, tolerance, scale, offset))
    return " ".join(path for path in paths if path)


def thin(mask):
    """Zhang–Suen thinning, retaining topology and endpoints of the observed ink."""
    padded = np.pad(mask.astype(bool), 1)
    a, width = padded.ravel(), padded.shape[1]
    around = (-width, -width+1, 1, width+1, width, width-1, -1, -width-1)
    # Only ink can be removed, so only ink pixels are looked at: a line drawing is nearly all paper.
    ink = np.flatnonzero(a)
    for _ in range(128):
        changed = False
        for phase in (0, 1):
            p = [a[ink+step] for step in around]
            count = np.sum(p, axis=0)
            transitions = sum((~p[i] & p[(i+1)%8]).astype(np.uint8) for i in range(8))
            triplets = (p[0]&p[2]&p[4],p[2]&p[4]&p[6]) if phase == 0 else (p[0]&p[2]&p[6],p[0]&p[4]&p[6])
            remove = (count>=2) & (count<=6) & (transitions==1) & ~triplets[0] & ~triplets[1]
            if remove.any():
                a[ink[remove]] = False
                ink = ink[~remove]
                changed = True
        if not changed:
            return a.reshape(padded.shape)[1:-1,1:-1]
    raise ValueError("Construction ink is too thick to recover clean stroke paths")


def pixel_chains(mask):
    """Centre lines as ordered pixel chains, with thinning spurs removed."""
    pixels = {tuple(p) for p in np.argwhere(thin(mask))}
    def neighbours(p):
        y, x = p
        result = []
        for dy, dx in ((-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)):
            q = y+dy, x+dx
            if q in pixels and not (dy and dx and ((y+dy,x) in pixels or (y,x+dx) in pixels)):
                result.append(q)
        return result
    def trace():
        graph = {p:neighbours(p) for p in pixels}
        visited, chains = set(), []
        for start in sorted(pixels, key=lambda p:(len(graph[p])==2,p)):
            if not graph[start]:
                chains.append([start])
            for next_point in graph[start]:
                if frozenset((start,next_point)) in visited:
                    continue
                visited.add(frozenset((start,next_point)))
                chain = [start,next_point]
                while len(graph[chain[-1]]) == 2:
                    q = next(q for q in graph[chain[-1]] if q != chain[-2])
                    edge = frozenset((chain[-1],q))
                    if edge in visited:
                        break
                    visited.add(edge)
                    chain.append(q)
                chains.append(chain)
        return graph, chains
    for _ in range(2):
        graph, chains = trace()
        spurs = [c for c in chains if 1 < len(c) <= 5 and (len(graph[c[0]])==1) != (len(graph[c[-1]])==1)
                 and max(len(graph[c[0]]), len(graph[c[-1]])) >= 3]
        if not spurs:
            break
        for chain in spurs:
            for q in chain:
                if len(graph[q]) < 3:
                    pixels.discard(q)
    return trace()[1]


def join_chains(chains):
    """One seam crossing a junction is one line, not two that meet with a kink."""
    live = {i: list(c) for i, c in enumerate(chains)}
    ends = {}
    for index, chain in live.items():
        if len(chain) >= 6 and chain[0] != chain[-1]:
            ends.setdefault(chain[0], set()).add(index)
            ends.setdefault(chain[-1], set()).add(index)
    queue = [at for at, members in ends.items() if len(members) > 1]
    following = len(live)
    while queue:
        at = queue.pop()
        members = [i for i in ends.get(at, ()) if i in live]
        best = None
        for m, ai in enumerate(members):
            for bi in members[m+1:]:
                out = []
                for c in (live[ai], live[bi]):
                    c = c if c[0] == at else c[::-1]
                    out.append(unit(np.subtract(c[min(6, len(c)-1)], c[0]).astype(float)))
                straight = -float(out[0] @ out[1])
                if straight > .9 and (best is None or straight > best[0]):
                    best = straight, ai, bi
        if not best:
            continue
        _, ai, bi = best
        left, right = live.pop(ai), live.pop(bi)
        left = left if left[-1] == at else left[::-1]
        right = right if right[0] == at else right[::-1]
        merged = left + right[1:]
        live[following] = merged
        if merged[0] != merged[-1]:
            for end in (merged[0], merged[-1]):
                ends.setdefault(end, set()).add(following)
        following += 1
        queue.append(at)
    return list(live.values())


def stitch_rows(chains, limit):
    """Aligned short dashes become one row. Ribs run across their row, so they stay separate seams."""
    short = [i for i, c in enumerate(chains) if 2 <= len(c) <= limit]
    info = {}
    for i in short:
        c = np.asarray(chains[i], dtype=float)
        info[i] = c.mean(axis=0), unit(c[-1]-c[0]), float(np.linalg.norm(c[-1]-c[0]))
    if len(short) < 4:
        return [], set()
    typical = float(np.median([v[2] for v in info.values()]))
    keys = np.array(short)
    centres = np.array([info[i][0] for i in short])
    axes = np.array([info[i][1] for i in short])
    lengths = np.array([info[i][2] for i in short])
    tree = cKDTree(centres)
    around = tree.query_ball_point(centres, (lengths+lengths.max())/2 + typical*2.2 + 4)
    def nearest(i, sense, close):
        centre, axis, length = info[i]
        steps = centres[close]-centre
        distances = np.linalg.norm(steps, axis=1)
        ways = steps/np.maximum(distances, 1e-9)[:, None]
        fits = ((distances >= 1) & (distances <= (length+lengths[close])/2 + typical*2.2 + 3) & (sense*(ways@axis) > .95)
                & (np.abs((ways*axes[close]).sum(axis=1)) > .9) & (keys[close] != i))
        return int(keys[close][np.where(fits, distances, np.inf).argmin()]) if fits.any() else None
    around = {i: np.sort(np.asarray(close, dtype=int)) for i, close in zip(short, around)}
    links = {i: {j for j in (nearest(i, 1, around[i]), nearest(i, -1, around[i])) if j is not None} for i in short}
    mutual = {i: {j for j in links[i] if i in links[j]} for i in short}
    rows, used = [], set()
    for start in sorted(short, key=lambda i: len(mutual[i])):
        if start in used:
            continue
        row, at = [start], start
        used.add(start)
        while True:
            onward = [j for j in mutual[at] if j not in used]
            if not onward:
                break
            at = onward[0]
            used.add(at)
            row.append(at)
        rows.append(row)
    # Continue a row across a noisy dash or wider gap, following the row's own direction.
    def heading(row, head):
        ordered = row[::-1] if head else row
        points = np.array([info[i][0] for i in ordered[-4:]])
        return points[-1], (unit(points[-1]-points[0]) if len(points) > 1 else info[ordered[-1]][1]), len(points) > 1
    rows.sort(key=len, reverse=True)
    # A chunky rib knit has thousands of dashes. A row's ends are worked out once, only rows ending close by are
    # compared, and a row that found nothing is compared again only with rows joined since then.
    ends = lambda row: {head: heading(row, head) for head in (False, True)}
    known_ends = {id(row): ends(row) for row in rows}
    joined, nothing = [], {}
    alive = list(rows)  # rows are told apart by id, so none may be freed while this runs
    index = 0
    while index < len(rows):
        row = rows[index]
        if len(row) < 2:
            index += 1
            continue
        since = nothing.get(id(row))
        if since is not None and since == len(joined):
            index += 1
            continue
        if since is None:
            places = range(len(rows))
        else:
            fresh = {id(r) for r in joined[since:]}
            places = [k for k, r in enumerate(rows) if id(r) in fresh]
        best = None
        tips = np.array([[known_ends[id(rows[k])][True][0], known_ends[id(rows[k])][False][0]] for k in places]).reshape(-1, 2, 2)
        for head in (False, True):
            at, way, _ = known_ends[id(row)][head]
            within = np.linalg.norm(tips-at, axis=2).min(axis=1) <= typical*4+9 if len(tips) else ()
            for k in (places[n] for n in np.flatnonzero(within)):
                if k == index:
                    continue
                other = rows[k]
                for other_head in ((True, False) if len(other) > 1 else (True,)):
                    end, back, known = known_ends[id(other)][other_head]
                    step = end-at
                    distance = float(np.linalg.norm(step))
                    if distance < 1 or distance > typical*4+8:
                        continue
                    along = float(unit(step)@way)
                    aligned = -float(back@way) if known else (abs(float(back@way)) if info[other[0]][2] > 4 else 1.0)
                    if along > .95 and aligned > .9 and (best is None or distance < best[0]):
                        best = distance, head, k, other_head
        if not best:
            nothing[id(row)] = len(joined)
            index += 1
            continue
        _, head, k, other_head = best
        other = rows[k] if other_head or len(rows[k]) == 1 else rows[k][::-1]
        merged = (row[::-1] if head else row) + other
        rows = [r for q, r in enumerate(rows) if q not in (index, k)]
        rows.append(merged)
        known_ends[id(merged)] = ends(merged)
        joined.append(merged)
        rows.sort(key=len, reverse=True)
        index = 0
    rows = [row for row in rows if len(row) >= 4]
    return rows, {i for row in rows for i in row}


def reach_edge(points, edge):
    """Carry a line's end straight on to the fabric edge it stopped just short of."""
    distance, limit = edge
    for head in (False, True):
        run = points[::-1] if head else points
        if len(run) < 8:
            continue
        x, y = run[-1]
        gap = float(distance[min(distance.shape[0]-1, int(y)), min(distance.shape[1]-1, int(x))])
        if 1 < gap <= limit:
            way = unit(run[-1] - run[-min(12, len(run))])
            at = run[-1]
            for step in range(1, int(limit*1.6)):
                q = run[-1] + way*step
                if not (0 <= q[1] < distance.shape[0] and 0 <= q[0] < distance.shape[1]) or distance[int(q[1]), int(q[0])] <= 1:
                    at = q
                    break
            if at is not run[-1] and np.linalg.norm(at - run[-1]) > .5:
                run = np.vstack((run, at))
        points = run[::-1] if head else run
    return points


def stroke_paths(mask, scale=1.0, offset=(0, 0), to=None, edge=None):
    """Rows of (path, length, pixels, dash). dash is (on, off) in output units for a stitch row, else None."""
    chains = join_chains(pixel_chains(mask))
    limit = max(8, round(max(mask.shape)*.03))
    rows, members = stitch_rows(chains, limit)
    result = []
    to = to or (lambda q: np.asarray(q, dtype=float)*scale + np.asarray(offset))
    span = lambda q: float(np.linalg.norm(np.diff(to(q), axis=0), axis=1).sum())
    centre = lambda c: np.asarray(c, dtype=float)[:, ::-1]+.5
    for row in rows:
        ordered = []
        for index, k in enumerate(row):
            c = centre(chains[k])
            toward = centre(chains[row[index+1]]).mean(axis=0) if index+1 < len(row) else c.mean(axis=0)*2-centre(chains[row[index-1]]).mean(axis=0)
            ordered.append(c if np.linalg.norm(c[-1]-toward) <= np.linalg.norm(c[0]-toward) else c[::-1])
        points = np.vstack(ordered)
        if edge is not None:
            points = reach_edge(points, edge)
        on = float(np.median([np.linalg.norm(c[-1]-c[0])+1 for c in ordered]))
        off = float(np.median([np.linalg.norm(after[0]-before[-1])-1 for before, after in zip(ordered, ordered[1:])]))
        d = fitted(points, False, 5.0, .8, scale, offset, to)
        length = span(points)
        unit_scale = length / max(float(np.linalg.norm(np.diff(points, axis=0), axis=1).sum()), 1e-6)
        result.append((d, length, np.vstack([np.asarray(chains[k]) for k in row]), (max(1.5, on*unit_scale), max(1.5, off*unit_scale))))
    for index, chain in enumerate(chains):
        if index in members:
            continue
        points = centre(chain)
        pixels = np.asarray(chain)
        if len(points) < 2:
            x, y = to(points[:1])[0]
            result.append((f"M{x:.3f},{y:.3f}L{x:.3f},{y:.3f}", 0.0, pixels, None))
            continue
        if edge is not None and chain[0] != chain[-1]:
            points = reach_edge(points, edge)
        length = span(points)
        loop = len(points) > 16 and chain[0] == chain[-1]
        result.append((fitted(points[:-1] if loop else points, loop, 4.0, .8, scale, offset, to), length, pixels, None))
    return [row for row in result if row[0]]


def part_svg(fabric, ink, title="Custom garment part", smoothing=((4.0,.8),(2.2,.5),(1.2,.35)), shown_width=None):
    if fabric.shape != ink.shape or not fabric.any():
        raise ValueError("Missing closed fabric geometry")
    labels, count = ndimage.label(fabric)
    areas = np.bincount(labels.ravel())[1:]
    if count > 16 or (len(areas) and np.sum(areas[areas < 8]) > 24):
        raise ValueError("Stray fabric islands: crop to one complete garment component")
    h,w = fabric.shape
    scale = 2048 / max(h,w)
    offset = ((2048-w*scale)/2,(2048-h*scale)/2)
    import resvg_py
    # Bounded local repair: retain the same overlap gate and tighten the fit.
    for sigma, tolerance in smoothing:
        fabric_d = closed_path(fabric,scale,offset,tolerance,sigma)
        proof = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><path d="{closed_path(fabric,1,(0,0),tolerance,sigma)}" fill="black" fill-rule="evenodd"/></svg>'
        rendered = np.asarray(Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string=proof,width=w,height=h))).convert('RGBA'))[...,3]>=128
        overlap = float((rendered & fabric).sum()/max(1,(rendered | fabric).sum()))
        if overlap >= .985:
            break
    if overlap < .985:
        raise ValueError(f"Clean curve fit changed the source silhouette ({overlap:.1%} overlap). Review the boundary.")
    if not fabric_d:
        raise ValueError("The component has no complete fabric boundary")
    # Native weights are in the garment canvas, independent of raster resolution.
    internal = ink & ndimage.binary_erosion(fabric, iterations=max(2,math.ceil(3/scale)))
    rows = [row for row in stroke_paths(internal,scale,offset) if row[1] > 4]
    if shown_width:
        # Rows closer than the Builder can show at the part's real size become one row.
        columns = np.flatnonzero(fabric.any(axis=0))
        pixel = shown_width / max(1, int(np.ptp(columns)))
        stitched = parallel_rows([row for row in rows if row[3]], 11/pixel)
        rows = [row for row in rows if not row[3]] + stitched
    if len(rows) > 2000:
        raise ValueError("Too many disconnected construction lines; use a cleaner reference")
    pieces = [f'<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048"><title>{escape(title)}</title>',
        f'<g id="fabric" fill="#000000"><path fill-rule="evenodd" d="{fabric_d}"/></g>',
        f'<g id="outline" fill="none" stroke="#141414" stroke-width="{OUTLINE}" stroke-linejoin="round" stroke-linecap="round"><path d="{fabric_d}"/></g>',
        '<g id="construction" fill="#141414" stroke="#141414" stroke-linecap="round" stroke-linejoin="round">']
    for index,(d,length,_,dash) in enumerate(rows):
        weight = STITCH if dash else CONSTRUCTION
        dashes = f' stroke-dasharray="{STITCH_DASH}"' if dash else ''
        pieces.append(f'<path id="line-{index+1}" data-line-kind="{"stitch" if dash else "construction"}" d="{d}" fill="none" stroke-width="{weight}"{dashes}/>')
    pieces.append('</g></svg>')
    svg = ''.join(pieces)
    if svg.count('C') + svg.count('L') > 12000:
        raise ValueError("Excessive curve nodes: construction is too noisy to install")
    return svg
