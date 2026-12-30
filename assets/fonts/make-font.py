#!/usr/bin/env python3
"""Draws Frostgrid Display, the weekday font of the Mond card. Needs fonttools and shapely.

Every letter is a few strokes on a 700 unit grid, with a gap where two strokes would meet.
"""
import math
import pathlib

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely import LineString, Polygon, unary_union
from shapely.geometry import box
from shapely.geometry.polygon import orient

H, S, GAP, SIDE = 700, 74, 62, 40
R = H / 2
h = S / 2
TOP, MID, LOW = H - h, H / 2, h


def line(*points):
    return LineString(points).buffer(h, cap_style='flat', join_style='mitre', mitre_limit=6)


def arc(cx, cy, r, start, end):
    steps = 40
    return line(*[(cx + r * math.cos(math.radians(start + (end - start) * i / steps)),
                   cy + r * math.sin(math.radians(start + (end - start) * i / steps))) for i in range(steps + 1)])


def legs(points):
    """Slanted strokes, cut flat at the baseline and at capital height."""
    first, *_, last = points
    def beyond(a, b):
        k = 1.2
        return (b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k)
    path = [beyond(first, points[1]), *points[1:-1], beyond(last, points[-2])]
    return line(*path).intersection(box(-500, 0, 2000, H))


def letters():
    r = R - h
    bowl = lambda x, cy, q: [line((0, cy + q), (x, cy + q)), arc(x, cy, q, 90, -90), line((x, cy - q), (0, cy - q))]
    q = (H - S) / 4
    ring = lambda a, b: arc(R, R, r, a, b)
    return {
        'A': [legs([(0, 0), (300, H - 40), (600, 0)])],
        'B': bowl(260, TOP - q, q) + bowl(290, LOW + q, q),
        'C': [ring(48, 312)],
        'D': [*bowl(230, R, r), line((h, S + GAP), (h, H - S - GAP))],
        'E': [line((0, y), (440, y)) for y in (TOP, MID, LOW)],
        'F': [line((0, TOP), (430, TOP)), line((0, MID), (370, MID)), line((h, 0), (h, MID - h - GAP))],
        'G': [ring(48, 345), line((R + 40, MID), (H, MID))],
        'H': [line((h, 0), (h, H)), line((540 - h, 0), (540 - h, H)), line((S + GAP, MID), (540 - S - GAP, MID))],
        'I': [line((h, 0), (h, H))],
        'J': [line((400 - h, H), (400 - h, 200)), arc(200, 200, 200 - h, 0, -160)],
        'K': [line((h, 0), (h, H)), legs([(520, H), (S + GAP + 60, MID), (520, 0)])],
        'L': [line((h, H), (h, S + GAP)), line((0, LOW), (420, LOW))],
        'M': [line((h, 0), (h, H)), line((700 - h, 0), (700 - h, H)), legs([(S + GAP + 20, H), (350, 190), (700 - S - GAP - 20, H)])],
        'N': [line((h, 0), (h, H)), line((580 - h, 0), (580 - h, H)),
              line((S + GAP - 20, H + 60), (580 - S - GAP + 20, -60)).intersection(box(0, 0, 600, H))],
        'O': [ring(0, 180), ring(180, 360)],
        'P': bowl(270, TOP - 180, 180) + [line((h, 0), (h, TOP - 360 - h - GAP))],
        'Q': [ring(-28, 298), line((R + 130, 220), (R + 330, 20))],
        'R': bowl(270, TOP - 175, 175) + [legs([(120, 420), (260, 246), (458, 0)]).intersection(box(0, 0, 900, TOP - 350 - h - GAP)),
              line((h, 0), (h, TOP - 350 - h - GAP))],
        'S': [line((440, TOP), (q + h, TOP)), arc(q + h, TOP - q, q, 90, 270), line((q + h, MID), (470 - q - h, MID)),
              arc(470 - q - h, LOW + q, q, 90, -90), line((470 - q - h, LOW), (20, LOW))],
        'T': [line((0, TOP), (540, TOP)), line((270, 0), (270, H - S - GAP))],
        'U': [line((h, H), (h, 270)), arc(270, 270, 270 - h, 180, 360), line((540 - h, 270), (540 - h, H))],
        'V': [legs([(0, H), (300, 40), (600, H)])],
        'W': [legs([(0, H), (225, 40), (450, H - 120), (675, 40), (900, H)])],
        'X': [legs([(0, 0), (270, R), (540, H)]), legs([(0, H), (270, R), (540, 0)])],
        'Y': [legs([(0, H), (280, 350), (560, H)]), line((280, 0), (280, 350 - h - GAP - 20))],
        'Z': [line((0, TOP), (500, TOP)), line((0, LOW), (500, LOW)),
              line((20, -30), (480, H + 30)).intersection(box(0, S + GAP, 500, H - S - GAP))],
    }


def glyph(shapes):
    shape = unary_union([s.buffer(0.5, join_style='mitre') for s in shapes]).simplify(0.4)
    left = shape.bounds[0]
    pen = TTGlyphPen(None)
    for part in getattr(shape, 'geoms', [shape]):
        part = orient(Polygon(part), -1)
        for loop in (part.exterior, *part.interiors):
            points = [(round(x - left + SIDE), round(y)) for x, y in loop.coords[:-1]]
            pen.moveTo(points[0])
            for point in points[1:]:
                pen.lineTo(point)
            pen.closePath()
    return pen.glyph(), round(shape.bounds[2] - left + 2 * SIDE)


drawn = {name: glyph(shapes) for name, shapes in letters().items()}
blank = TTGlyphPen(None).glyph()
order = ['.notdef', 'space', *drawn]
font = FontBuilder(1000, isTTF=True)
font.setupGlyphOrder(order)
font.setupCharacterMap({32: 'space', **{ord(c): c for c in drawn}, **{ord(c.lower()): c for c in drawn}})
font.setupGlyf({'.notdef': blank, 'space': blank, **{c: g for c, (g, _) in drawn.items()}})
glyf = font.font['glyf']
font.setupHorizontalMetrics({'.notdef': (400, 0), 'space': (300, 0), **{c: (w, glyf[c].xMin) for c, (_, w) in drawn.items()}})
font.setupHorizontalHeader(ascent=850, descent=-200)
font.setupNameTable({'familyName': 'Frostgrid Display', 'styleName': 'Regular', 'uniqueFontIdentifier': 'Frostgrid Display 1.0',
                     'fullName': 'Frostgrid Display', 'psName': 'FrostgridDisplay-Regular', 'version': 'Version 1.000',
                     'licenseDescription': 'GPL-3.0, like the rest of Frostgrid. Documents may embed the font.'})
font.setupOS2(sTypoAscender=850, sTypoDescender=-200, usWinAscent=850, usWinDescent=200, sCapHeight=H, sxHeight=H, fsType=0)
font.setupPost()
font.save(pathlib.Path(__file__).with_name('FrostgridDisplay.ttf'))
