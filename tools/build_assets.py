#!/usr/bin/env python3
"""
Bakes everything the game draws into three small, transparent PNGs:

    assets/atlas.png   furniture, plants, props, floor tiles
    assets/maddy.png   Mini-Maddy frames (down / up / side, 2 frames each)
    assets/ivy.png     Ivy frames (nap / walkDown / walkUp / eat)
    assets/manifest.js frame rectangles for all three (window.SPRITES)

Inputs live in art-source/ (the third-party packs there are git-ignored: their
licenses forbid redistribution of the raw packs).

    python3 tools/build_assets.py

Needs: pillow, numpy, scipy.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "art-source")
OUT = os.path.join(ROOT, "assets")

MESSY = os.path.join(SRC, "packs", "Messy", "Messy 32x32 Grid")
PLANTS = os.path.join(SRC, "packs", "plants", "plants.png")
TOILET = os.path.join(SRC, "packs", "Garden_Planters", "Garden_Planters_Toilet.png")

# Character sheets are AI-made pixel art on opaque white JPEGs. SCALE is the
# downsample factor (source px -> game px); the art's native "pixel" is ~11.5px
# (Maddy) / ~5.75px (Ivy), so these land on a clean game-size.
MADDY_SCALE = 17.0   # ~56px tall in game
IVY_SCALE = 8.0      # nap cat ~30px wide in game


MANIFEST = {}


def load(path):
    return Image.open(path).convert("RGBA")


def crop(img, x, y, w, h):
    return img.crop((x, y, x + w, y + h))


# --------------------------------------------------------------------------
# Procedural pixel sprites (things the packs don't have): ASCII -> RGBA
# --------------------------------------------------------------------------
def from_ascii(rows, palette):
    h, w = len(rows), max(len(r) for r in rows)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in palette:
                px[x, y] = palette[ch]
    return im


def hexc(s, a=255):
    s = s.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


OL = hexc("2a1d17")


def washer(color="e8ecee", door="a9d6e0"):
    from PIL import ImageDraw
    im = Image.new("RGBA", (26, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 25, 31], fill=OL)
    d.rectangle([1, 1, 24, 30], fill=hexc(color))
    d.rectangle([1, 24, 24, 30], fill=hexc("c3cacf"))          # plinth shadow
    d.rectangle([1, 1, 24, 7], fill=hexc("d5dade"))             # control strip
    d.rectangle([3, 3, 6, 5], fill=hexc("5aa6b0"))              # display
    d.rectangle([19, 3, 21, 5], fill=hexc("7d8c94"))            # knob
    d.ellipse([4, 9, 21, 26], fill=OL)                          # door ring
    d.ellipse([5, 10, 20, 25], fill=hexc("9aa6ad"))
    d.ellipse([7, 12, 18, 23], fill=hexc(door))                 # glass
    d.rectangle([9, 14, 11, 15], fill=hexc("ffffff"))           # glint
    return im


WASHER = washer()
DRYER = washer("dfe4e7", "b8c4cc")

LITTER = from_ascii([
    "      oooooooooooooooo      ",
    "    ooccccccccccccccccoo    ",
    "  oocccddddddddddddddccoo   ",
    " occcdddsdddsdddddsdddccco  ",
    "occcddsddddddsddddddsddcccco",
    "occdddddsddddddsddddddddccco",
    "occcccccccccccccccccccccccco",
    " occccccccccccccccccccccccco ",
    "  oooooooooooooooooooooooo  ",
], {"o": OL, "c": hexc("65a3a6"), "d": hexc("d2bd94"), "s": hexc("a98d62")})
LITTER_DIRTY = from_ascii([
    "      oooooooooooooooo      ",
    "    ooccccccccccccccccoo    ",
    "  oocccddddddddddddddccoo   ",
    " occcdddsdddsdddxddsdddccco ",
    "occcddsddxddddsddddxdsddcccco",
    "occdddxddsddxdddsdddddxdccco",
    "occcccccccccccccccccccccccco",
    " occccccccccccccccccccccccco ",
    "  oooooooooooooooooooooooo  ",
], {"o": OL, "c": hexc("65a3a6"), "d": hexc("b09870"), "s": hexc("8a7048"),
    "x": hexc("4b3a28")})


def bowl(fill, rim, food):
    pal = {"o": OL, "r": hexc(rim), "f": hexc(fill), "k": hexc(food) if food else hexc(fill)}
    return from_ascii([
        "  oooooooo  ",
        " orrrrrrrro ",
        "orkkkkkkkkro",
        "orfkkkkkkfro",
        " orrrrrrrro ",
        "  oooooooo  ",
    ], pal)


# --------------------------------------------------------------------------
# Colour tricks baked in so the game needs no ctx.filter (unsupported on iOS)
# --------------------------------------------------------------------------
def wilt(im):
    """Droopy, dry-looking copy of a plant sprite."""
    arr = np.array(im.convert("RGBA")).astype(np.float32)
    rgb, a = arr[..., :3] / 255.0, arr[..., 3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    # desaturate toward olive/brown, darken a touch
    grey = (rgb * [0.3, 0.59, 0.11]).sum(-1, keepdims=True)
    rgb = grey + (rgb - grey) * 0.35
    rgb = rgb * [1.08, 0.98, 0.72] * 0.92
    out = np.dstack([np.clip(rgb, 0, 1) * 255, a]).astype(np.uint8)
    res = Image.fromarray(out, "RGBA")
    # droop: shift the upper half down 1px
    w, h = res.size
    top = res.crop((0, 0, w, h // 2))
    res2 = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    res2.paste(res.crop((0, h // 2, w, h)), (0, h // 2))
    res2.alpha_composite(top, (0, 1))
    return res2


def recolor(im, test, to):
    arr = np.array(im)
    m = test(arr)
    arr[m, 0], arr[m, 1], arr[m, 2] = to
    return Image.fromarray(arr, "RGBA")


# --------------------------------------------------------------------------
# Recolour helpers (numpy HSV) so stock furniture can match Maddy's real place
# --------------------------------------------------------------------------
import random
from PIL import ImageDraw

MIDCENTURY = os.path.join(SRC, "packs", "Midcentury", "midcentury_modern_furnitureset.png")


def _hsv(arr):
    rgb = arr[..., :3].astype(np.float32) / 255.0
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    nz = d > 1e-6
    rc = np.where(nz, (mx - r) / np.where(nz, d, 1), 0)
    gc = np.where(nz, (mx - g) / np.where(nz, d, 1), 0)
    bc = np.where(nz, (mx - b) / np.where(nz, d, 1), 0)
    h = np.where(mx == r, bc - gc, np.where(mx == g, 2.0 + rc - bc, 4.0 + gc - rc))
    h = (h / 6.0) % 1.0
    h = np.where(nz, h, 0)
    s = np.where(mx > 0, d / np.where(mx > 0, mx, 1), 0)
    return h, s, mx


def _rgb(h, s, v):
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


def remap(im, select, fn):
    """select(h,s,v)->bool mask ; fn(h,s,v)->(h,s,v) applied where selected."""
    arr = np.array(im.convert("RGBA"))
    h, s, v = _hsv(arr)
    m = select(h, s, v) & (arr[..., 3] > 0)
    nh, ns, nv = fn(h, s, v)
    h, s, v = np.where(m, nh, h), np.where(m, ns, s), np.where(m, nv, v)
    arr[..., :3] = np.clip(_rgb(h, np.clip(s, 0, 1), np.clip(v, 0, 1)) * 255, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def is_brown(h, s, v):          # orange/brown wood
    return ((h < 0.12) | (h > 0.95)) & (s > 0.3)


def to_crimson(im):             # wood -> glossy red cabinet
    return remap(im, is_brown, lambda h, s, v: (np.full_like(h, 0.955), np.clip(s * 1.05, 0, 1), np.clip(v * 1.0 + 0.05, 0, 1)))


def to_black(im):               # white appliance -> black
    return remap(im, lambda h, s, v: (s < 0.35) & (v > 0.35),
                 lambda h, s, v: (h, s * 0.3, 0.07 + 0.22 * v ** 1.6))


def to_steel(im):
    return remap(im, lambda h, s, v: (s < 0.3) & (v > 0.7),
                 lambda h, s, v: (np.full_like(h, 0.58), np.full_like(s, 0.06), v * 0.78))


def to_velvet_blue(im):         # pastel blue -> deep teal velvet
    return remap(im, lambda h, s, v: (h > 0.4) & (h < 0.7) & (s > 0.12),
                 lambda h, s, v: (np.full_like(h, 0.55), np.clip(s * 1.35 + 0.1, 0, 1), v * 0.55))


def to_pink_bedding(im):
    return remap(im, lambda h, s, v: (s < 0.22) & (v > 0.55),
                 lambda h, s, v: (np.full_like(h, 0.96), np.full_like(s, 0.16), np.clip(v * 0.98, 0, 1)))


def to_charcoal(im):
    return remap(im, is_brown, lambda h, s, v: (np.full_like(h, 0.7), s * 0.12, v * 0.5))


def to_light_wood(im):
    return remap(im, is_brown, lambda h, s, v: (np.full_like(h, 0.1), s * 0.35, np.clip(v * 1.45, 0, 1)))


def to_dark_wood(im):
    return remap(im, is_brown, lambda h, s, v: (np.full_like(h, 0.06), s * 0.9, v * 0.5))


def to_color(im, hue):          # recolour saturated pixels to a hue (stools, chairs)
    return remap(im, lambda h, s, v: (s > 0.3), lambda h, s, v: (np.full_like(h, hue), np.clip(s * 1.1, 0, 1), v))


def sunburst_bw(im):
    arr = np.array(im.convert("RGBA"))
    h, s, v = _hsv(arr)
    m = (arr[..., 3] > 0) & (s > 0.3)
    arr[m & (v > 0.75), :3] = 250
    arr[m & (v <= 0.75), :3] = 20
    return Image.fromarray(arr, "RGBA")


def swap_mustard(im):           # green chair seats -> mustard
    return remap(im, lambda h, s, v: (h > 0.15) & (h < 0.45) & (s > 0.3),
                 lambda h, s, v: (np.full_like(h, 0.115), np.clip(s * 1.1, 0, 1), np.clip(v * 1.15, 0, 1)))


# ---- procedural bits (hard-edged pixels, dark outline like the packs) ----
def new(w, h):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def box(d, xy, fill, outline=OL):
    d.rectangle(xy, fill=fill, outline=outline)


def make_floors(S):
    rng = random.Random(7)

    def noise_tile(base, specks, n=70, seam=None):
        im = Image.new("RGBA", (32, 32), hexc(base))
        px = im.load()
        for _ in range(n):
            px[rng.randrange(32), rng.randrange(32)] = hexc(rng.choice(specks))
        return im

    # blonde hardwood (living / dining)
    im = Image.new("RGBA", (32, 32), hexc("d8a860"))
    d = ImageDraw.Draw(im)
    shades = ["d8a860", "cf9d55", "dfb26a", "d3a25a"]
    for i in range(4):
        d.rectangle([0, i * 8, 31, i * 8 + 6], fill=hexc(shades[i]))
        d.line([0, i * 8 + 7, 31, i * 8 + 7], fill=hexc("a97a3c"))
        off = (i * 11) % 32
        d.line([off, i * 8, off, i * 8 + 6], fill=hexc("b98a46"))
    S["floor_blonde"] = im
    # outside the unit: dark hatch so cut-away corners read as "not apartment"
    im = Image.new("RGBA", (32, 32), hexc("17131c"))
    d = ImageDraw.Draw(im)
    for k in range(-32, 64, 8):
        d.line([k, 0, k + 31, 31], fill=hexc("211b29"))
    S["floor_void"] = im
    # beige carpet (bedroom / studio)
    S["floor_carpet"] = noise_tile("bcab8e", ["ad9c80", "c9baa0", "b3a287"], 150)
    # stained concrete (kitchen / hall)
    c = noise_tile("5e5a5f", ["55515a", "68636a", "4e4a50", "625d66"], 190)
    d = ImageDraw.Draw(c)
    d.line([3, 29, 14, 24], fill=hexc("48444a"))
    S["floor_concrete"] = c
    # balcony deck
    im = Image.new("RGBA", (32, 32), hexc("8b6c4c"))
    d = ImageDraw.Draw(im)
    for i in range(4):
        d.rectangle([0, i * 8, 31, i * 8 + 6], fill=hexc(["8b6c4c", "826444", "917252", "866848"][i]))
        d.line([0, i * 8 + 7, 31, i * 8 + 7], fill=hexc("5f4730"))
    S["floor_deck"] = im


def make_place(S, mc):
    """Everything that exists because it's in Maddy's actual apartment."""
    def m(x, y, w, h):
        return crop(mc, x, y, w, h)

    # ---------------- kitchen: crimson glossy cabinets, black fridge, steel range
    S["counter_red"] = to_crimson(S["counter_clean"])
    S["counter_red_messy"] = to_crimson(S["counter_messy"])
    S["fridge_black"] = to_black(S["fridge_clean"])
    S["fridge_black_messy"] = to_black(crop(load(os.path.join(MESSY, "Messy_Furniture_32x32.png")), 0, 134, 28, 53))
    S["stove_steel"] = to_steel(S["stove"])
    for i, (nm, hue) in enumerate([("green", 0.27), ("orange", 0.07), ("red", 0.98), ("teal", 0.5)]):
        S["stool_" + nm] = to_color(m(384, 101, 16, 26), hue)

    im, d = new(34, 36)         # dishdrawer set into red cabinetry
    box(d, [0, 6, 33, 35], hexc("a8143f"))
    box(d, [0, 0, 33, 7], hexc("6e6870"))
    box(d, [3, 12, 30, 31], hexc("b9c0c5"))
    d.line([6, 16, 27, 16], fill=hexc("7d868c"))
    d.rectangle([10, 14, 23, 15], fill=hexc("e7ecef"))
    S["dishdrawer_clean"] = im
    dd = im.copy()
    dd.alpha_composite(S["dishes"], (10, -3))
    dd.alpha_composite(S["dishes"], (20, -2))
    S["dishdrawer_due"] = dd

    im, d = new(74, 26)         # bar peninsula: concrete top, red base
    box(d, [0, 0, 73, 9], hexc("6e6870"))
    d.line([2, 2, 71, 2], fill=hexc("857f88"))
    box(d, [0, 9, 73, 25], hexc("a8143f"))
    for x in (16, 36, 56):
        d.line([x, 12, x, 23], fill=hexc("6a0c2b"))
    S["bar_counter"] = im

    im, d = new(30, 46)         # pink anti-fatigue mat on a clear plastic sheet
    d.rectangle([0, 6, 29, 45], fill=hexc("c9d6dc", 130))
    box(d, [2, 0, 25, 38], hexc("e0aab6"), outline=hexc("a06b78"))
    for y in range(4, 36, 4):
        d.line([4, y, 23, y], fill=hexc("d196a3"))
    S["mat_pink"] = im

    im, d = new(10, 36)         # black tower fan
    box(d, [0, 0, 9, 35], hexc("2b2b30"))
    for y in range(4, 32, 3):
        d.line([2, y, 7, y], fill=hexc("4a4a52"))
    d.rectangle([3, 32, 6, 33], fill=hexc("88888f"))
    S["tower_fan"] = im

    # ---------------- work nook / standing desk set
    S["desk_light"] = to_light_wood(m(65, 217, 46, 38))
    S["office_chair"] = m(6, 139, 36, 51)
    im, d = new(26, 22)
    box(d, [0, 0, 25, 16], hexc("17171c"))
    d.rectangle([2, 2, 23, 14], fill=hexc("26334a"))
    for i, y in enumerate(range(4, 13, 2)):
        d.line([4, y, 4 + (i * 5) % 14 + 5, y], fill=hexc(["7ec4d8", "e5a155", "a9e27a"][i % 3]))
    d.rectangle([11, 17, 14, 19], fill=hexc("2b2b30"))
    d.rectangle([6, 20, 19, 21], fill=hexc("2b2b30"))
    S["monitor"] = im
    im, d = new(14, 5)
    box(d, [0, 0, 13, 4], hexc("f0a9bd"), outline=hexc("a86a7c"))
    S["keyboard_pink"] = im

    # ---------------- living room
    blue_big = to_velvet_blue(m(384, 370, 48, 38))
    S["sofa_blue"] = blue_big
    S["sofa_blue_long"] = to_velvet_blue(m(448, 384, 48, 32))
    S["sofa_blue_side"] = to_velvet_blue(m(519, 361, 25, 53))
    S["ottoman_blue"] = to_velvet_blue(m(353, 156, 38, 35))
    S["tv_console"] = to_charcoal(m(3, 97, 42, 31))
    S["tv_console_b"] = to_charcoal(m(67, 97, 42, 31))

    im, d = new(48, 30)         # wall TV
    box(d, [0, 0, 47, 25], hexc("0e0e12"))
    d.rectangle([2, 2, 45, 23], fill=hexc("182235"))
    d.rectangle([4, 4, 23, 13], fill=hexc("3a6a8c"))
    d.rectangle([25, 4, 43, 13], fill=hexc("5a8a52"))
    d.rectangle([4, 15, 43, 21], fill=hexc("2f4d3a"))
    d.rectangle([20, 26, 27, 29], fill=hexc("2b2b30"))
    S["tv"] = im

    im, d = new(16, 22)         # green neon sign (bottle + hand)
    for pts in ([(8, 1), (8, 8)], [(5, 8), (11, 8), (11, 16), (5, 16), (5, 8)], [(7, 16), (7, 21)]):
        d.line(pts, fill=hexc("a8ff7a"))
    d.line([(3, 3), (6, 6)], fill=hexc("7dff6a"))
    S["neon"] = im

    im, d = new(40, 30)         # round pedestal coffee table, a little cluttered
    d.ellipse([0, 4, 39, 22], fill=OL)
    d.ellipse([1, 4, 38, 20], fill=hexc("c9a070"))
    d.ellipse([4, 6, 35, 17], fill=hexc("d6b184"))
    d.rectangle([14, 21, 25, 28], fill=hexc("9a7048"), outline=OL)
    d.rectangle([17, 7, 20, 11], fill=hexc("f0a050"))      # candle
    d.rectangle([17, 6, 20, 6], fill=hexc("ffe27a"))
    d.rectangle([24, 9, 30, 12], fill=hexc("2f3a2f"))      # controller
    d.rectangle([7, 9, 13, 13], fill=hexc("e07a9a"))       # sticker laptop
    S["coffee_table"] = im

    im, d = new(36, 30)         # squishmallow in a woven basket
    d.ellipse([4, 0, 31, 20], fill=hexc("a8d65a"), outline=OL)
    d.ellipse([10, 8, 27, 19], fill=hexc("efe9d6"))
    d.rectangle([0, 14, 35, 29], fill=hexc("8a6238"), outline=OL)
    for y in range(17, 29, 4):
        d.line([1, y, 34, y], fill=hexc("6b4a2a"))
    S["squish_basket"] = im

    im, d = new(36, 56)         # christmas tree, two twinkle frames
    for frame in (0, 1):
        t = Image.new("RGBA", (36, 56), (0, 0, 0, 0))
        td = ImageDraw.Draw(t)
        td.rectangle([15, 48, 20, 55], fill=hexc("5b3a22"), outline=OL)
        for k, (top, half) in enumerate([(6, 8), (16, 12), (28, 16), (40, 17)]):
            td.polygon([(18, top), (18 - half, top + 14), (18 + half, top + 14)], fill=hexc(["2f7d3c", "2a7236", "26692f", "225e2a"][k]), outline=OL)
        td.polygon([(18, 0), (15, 6), (21, 6)], fill=hexc("ffe27a"), outline=OL)
        cols = ["ff5a5a", "ffd84a", "5ab8ff", "6aff7a", "ff8ad8", "ffa24a"]
        r2 = random.Random(3)
        for i in range(26):
            y = r2.randrange(10, 46)
            span = min(17, 4 + (y - 6) // 2)
            x = 18 + r2.randrange(-span, span + 1)
            c = cols[i % 6]
            if (i + frame) % 3 == 0:
                c = "fff7c0"
            if td.im.getpixel((x, y))[3] if False else True:
                td.point((x, y), fill=hexc(c))
        if frame == 0:
            S["tree_a"] = t
        else:
            S["tree_b"] = t

    # colourful swirl rug (blue base, yellow / red / green blobs)
    rr = random.Random(11)
    im = Image.new("RGBA", (92, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([0, 0, 91, 63], fill=hexc("2d7a88"))
    for cx, cy, r, c in [(24, 22, 13, "f0c24b"), (62, 18, 11, "d9483b"), (70, 44, 14, "f0c24b"),
                         (30, 46, 11, "6aa84f"), (48, 32, 9, "e07a9a"), (12, 38, 8, "d9483b"), (80, 28, 7, "6aa84f")]:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=hexc(c))
        d.ellipse([cx - r // 2, cy - r // 2, cx + r // 2, cy + r // 2], fill=hexc("2d7a88"))
    d.ellipse([0, 0, 91, 63], outline=hexc("1d5560"))
    S["rug_swirl"] = im

    # ---------------- dining
    S["dining_table"] = to_dark_wood(m(65, 217, 46, 38))
    S["chair_mustard"] = swap_mustard(m(135, 308, 18, 34))
    S["rug_blue"] = m(451, 195, 58, 58)
    S["shelf_plants"] = m(388, 433, 40, 46)

    # ---------------- bedroom
    S["bed_pink"] = to_pink_bedding(m(165, 192, 54, 64))
    bm = S["bed_pink"].copy()
    bd = ImageDraw.Draw(bm)
    bd.polygon([(10, 22), (30, 20), (40, 34), (28, 44), (12, 38)], fill=hexc("9c1c3a"), outline=hexc("5e0f24"))   # tossed red blanket
    bd.polygon([(24, 40), (46, 36), (50, 52), (30, 54)], fill=hexc("a7aaa0"), outline=hexc("6c6e66"))            # grey throw
    S["bed_pink_messy"] = bm
    S["sunburst"] = sunburst_bw(m(353, 194, 29, 29))

    im, d = new(34, 16)         # laundry pile
    rr = random.Random(5)
    for _ in range(14):
        x, y = rr.randrange(0, 24), rr.randrange(2, 10)
        c = rr.choice(["1c1c22", "34343c", "6a6a72", "9c1c3a", "d9483b", "e8e4dc", "2a3a5a"])
        d.ellipse([x, y, x + rr.randrange(7, 12), y + rr.randrange(5, 8)], fill=hexc(c), outline=OL)
    S["laundry_pile"] = im

    im, d = new(16, 24)         # black fan / air purifier
    box(d, [0, 0, 15, 23], hexc("26262c"))
    d.ellipse([2, 2, 13, 13], fill=hexc("14141a"), outline=hexc("4a4a52"))
    d.line([7, 3, 7, 12], fill=hexc("4a4a52")); d.line([3, 7, 12, 7], fill=hexc("4a4a52"))
    d.rectangle([3, 17, 12, 20], fill=hexc("3a3a42"))
    S["purifier"] = im

    im, d = new(22, 12)         # green storage bin
    box(d, [0, 0, 21, 3], hexc("3d7a46"))
    box(d, [1, 3, 20, 11], hexc("8fb8a0", 190))
    S["bin_green"] = im

    im, d = new(46, 62)         # closet with frosted sliding doors
    box(d, [0, 0, 45, 61], hexc("e6e2dc"), outline=hexc("8c9298"))
    box(d, [3, 3, 22, 58], hexc("b9c3c9"), outline=hexc("8c9298"))
    box(d, [23, 3, 42, 58], hexc("c7d0d5"), outline=hexc("8c9298"))
    d.line([7, 8, 7, 52], fill=hexc("e8eef0"))
    d.line([27, 8, 27, 52], fill=hexc("e8eef0"))
    d.line([19, 28, 19, 36], fill=hexc("6c747a"))
    S["closet_frosted"] = im

    # ---------------- creative studio
    S["table_orange"] = m(0, 309, 32, 42)
    im, d = new(34, 16)         # pink/teal craft mat with supplies
    box(d, [0, 0, 33, 15], hexc("e86fa0"), outline=hexc("8a3a5c"))
    d.polygon([(4, 3), (18, 3), (12, 13), (2, 13)], fill=hexc("3fc3c0"))
    d.rectangle([22, 4, 30, 8], fill=hexc("ffd84a"))
    S["craft_mat"] = im
    im, d = new(34, 26)         # keyboard on an X stand
    box(d, [0, 0, 33, 8], hexc("1c1c22"))
    for x in range(2, 31, 3):
        d.rectangle([x, 4, x + 1, 7], fill=hexc("f2f2ee"))
    d.line([6, 9, 26, 24], fill=hexc("2b2b30"), width=2)
    d.line([26, 9, 6, 24], fill=hexc("2b2b30"), width=2)
    S["keyboard_stand"] = im
    im, d = new(22, 20)         # black bins, yellow lids
    for y in (10, 0):
        box(d, [0, y, 21, y + 2], hexc("f2c230"))
        box(d, [1, y + 3, 20, y + 9], hexc("1c1c22"))
    S["bins_yellow"] = im
    im, d = new(16, 56)         # tall mirror
    box(d, [0, 0, 15, 55], hexc("17171c"))
    d.rectangle([2, 2, 13, 53], fill=hexc("7e98a8"))
    d.line([4, 6, 4, 22], fill=hexc("c3d6e0"))
    S["mirror_tall"] = im
    S["shelf_books"] = m(97, 373, 44, 74)


# --------------------------------------------------------------------------
# Atlas
# --------------------------------------------------------------------------
def build_atlas():
    mf = load(os.path.join(MESSY, "Messy_Furniture_32x32.png"))
    mw = load(os.path.join(MESSY, "Messy_Walls_32x32.png"))
    pl = load(PLANTS)
    toilet_src = load(TOILET)

    S = {}  # name -> RGBA image

    # --- Messy furniture (rects are native px in the 32x32 sheet) ---
    messy = {
        "couch": (1, 23, 62, 38), "sofa_long": (65, 36, 62, 27),
        "armchair": (161, 24, 30, 38), "armchair_b": (193, 35, 30, 28),
        "bed_made": (320, 64, 64, 64),
        "wardrobe": (67, 69, 26, 56), "wardrobe_messy": (3, 69, 26, 56),
        "bookshelf": (161, 80, 30, 47), "cabinet": (193, 80, 30, 47),
        "desk": (65, 213, 46, 37), "desk_white": (1, 213, 46, 37),
        "chair": (163, 196, 22, 35),
        "fridge_clean": (128, 133, 23, 57), "fridge_messy": (32, 134, 29, 53),
        "counter_messy": (9, 277, 46, 41), "counter_clean": (73, 277, 46, 41),
        "stove": (132, 345, 24, 37),
        "table_white": (193, 146, 31, 42),
        "nightstand": (229, 262, 20, 24), "nightstand_b": (261, 262, 20, 24),
        "lamp_floor": (322, 201, 30, 48),
        "rug_runner": (13, 327, 37, 53), "rug_yellow": (66, 323, 59, 58),
        "rug_green": (170, 386, 44, 30), "rug_brown": (234, 385, 44, 30),
        "ironing": (265, 347, 46, 35),
        "sock": (364, 299, 9, 13), "sock_b": (330, 300, 13, 9),
        "shirt_dark": (4, 420, 24, 25), "shirt_white": (38, 419, 20, 26),
        "papers": (289, 293, 19, 15), "mail": (234, 300, 19, 13),
        "dishes": (229, 298, 12, 9),
        "plant_wilted": (386, 164, 19, 19), "plant_flower": (388, 229, 15, 24),
        "trash_full": (268, 131, 16, 24),
        "crate": (103, 395, 18, 16),
        "art_a": (260, 2, 12, 14), "art_b": (292, 4, 26, 24),
    }
    for k, (x, y, w, h) in messy.items():
        S[k] = crop(mf, x, y, w, h)
    # messy bed = the made bed with clothes dumped on it
    bm = S["bed_made"].copy()
    bm.alpha_composite(S["shirt_dark"], (30, 18))
    bm.alpha_composite(S["sock"], (22, 40))
    S["bed_messy"] = bm
    # empty trash can = lower part of the full one
    tf = S["trash_full"]
    S["trash_empty"] = crop(tf, 0, 9, tf.width, tf.height - 9)
    # fridge when due: open door / contents (use the open fridge); washer below

    # --- Floor tiles from the walls sheet ---
    S["floor_wood"] = crop(mw, 9 * 32, 7 * 32, 32, 32)
    S["floor_wood_b"] = crop(mw, 9 * 32, 8 * 32, 32, 32)
    S["floor_tile"] = crop(mw, 8 * 32, 7 * 32, 32, 32)
    S["floor_tile_b"] = crop(mw, 8 * 32, 8 * 32, 32, 32)
    S["wall_cream"] = crop(mw, 6 * 32, 7 * 32, 32, 32)

    # --- User's plant sheet: healthy + baked wilted copy ---
    plants = {
        "plant_palm": (20, 30, 23, 34), "plant_tree": (55, 26, 19, 38),
        "plant_leafy": (85, 30, 22, 34), "plant_vine": (117, 23, 20, 41),
        "plant_monstera": (19, 86, 24, 25), "plant_fern": (116, 80, 23, 32),
        "plant_bushy": (149, 86, 21, 26), "plant_snake": (18, 135, 13, 24),
        "plant_spiky": (80, 135, 15, 25), "plant_tall": (112, 129, 15, 31),
        "plant_pothos": (144, 132, 14, 28), "plant_small": (177, 138, 15, 21),
    }
    for k, (x, y, w, h) in plants.items():
        S[k] = crop(pl, x, y, w, h)
        S[k + "_wilt"] = wilt(S[k])

    # --- Maddy's real apartment: recoloured packs + procedural sprites ---
    make_floors(S)
    make_place(S, load(MIDCENTURY))

    # --- Toilet: the planter sheet's toilet with water instead of soil ---
    t = crop(toilet_src, 0, 0, 32, 64)
    t = recolor(t, lambda a: (a[..., 3] > 0) & (a[..., 0] > 70) & (a[..., 0] < 140)
                & (a[..., 1] > 50) & (a[..., 1] < 110) & (a[..., 2] < 40), (122, 190, 205))
    S["toilet"] = t
    S["toilet_dirty"] = recolor(t, lambda a: (a[..., 3] > 0) & (a[..., 2] > 180) & (a[..., 0] < 150),
                                (150, 140, 90))

    # --- Procedural ---
    S["washer"] = WASHER
    S["dryer"] = DRYER
    S["litter_clean"] = LITTER
    S["litter_dirty"] = LITTER_DIRTY
    S["bowl_food"] = bowl("#8a5a3a", "#d97559", "#8a5a3a")
    S["bowl_food_empty"] = bowl("#6d5a50", "#8a796d", None)
    S["bowl_water"] = bowl("#7ec4d8", "#65a3a6", "#9fd8ea")
    S["bowl_water_dirty"] = bowl("#8a8060", "#8a796d", "#8a8060")

    # --- Side / back views for furniture that the layout turns ---
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import build_views
    print("perspective views:", ", ".join(build_views.add_views(S)))

    # --- Pack into a shelf atlas ---
    names = sorted(S, key=lambda n: (-S[n].height, n))
    W = 512
    x = y = row_h = 0
    rects = {}
    for n in names:
        im = S[n]
        if x + im.width + 1 > W:
            x, y, row_h = 0, y + row_h + 1, 0
        rects[n] = [x, y, im.width, im.height]
        x += im.width + 1
        row_h = max(row_h, im.height)
    H = y + row_h
    atlas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for n, (rx, ry, _, _) in rects.items():
        atlas.paste(S[n], (rx, ry))
    atlas.save(os.path.join(OUT, "atlas.png"), optimize=True)
    MANIFEST["atlas"] = rects
    print(f"atlas.png {W}x{H}, {len(rects)} sprites")


# --------------------------------------------------------------------------
# Characters: white JPEG sheets -> transparent frames
# --------------------------------------------------------------------------
def remove_white(path):
    im = Image.open(path).convert("RGB")
    a = np.array(im).astype(np.int16)
    near_white = (a.min(-1) >= 222) & ((a.max(-1) - a.min(-1)) <= 24)
    # every near-white region is paper: the outside AND enclosed pockets
    # (e.g. the gap between Maddy's legs)
    bg = near_white.copy()
    # eat the JPEG halo: near-white-ish pixels touching the background
    halo = ndi.binary_dilation(bg, iterations=2) & (a.min(-1) >= 190)
    bg |= halo
    out = np.dstack([a.astype(np.uint8), np.where(bg, 0, 255).astype(np.uint8)])
    return Image.fromarray(out, "RGBA")


def components(rgba, merge=6, min_area=400):
    alpha = np.array(rgba)[..., 3] > 0
    lab, n = ndi.label(ndi.binary_dilation(alpha, iterations=merge), structure=np.ones((3, 3)))
    boxes = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        m = alpha[sl] & (lab[sl] == i)
        if m.sum() < min_area:
            continue
        yy, xx = np.where(m)
        x0, y0 = sl[1].start + xx.min(), sl[0].start + yy.min()
        x1, y1 = sl[1].start + xx.max() + 1, sl[0].start + yy.max() + 1
        boxes.append((int(x0), int(y0), int(x1), int(y1)))
    return boxes


def shrink(frame, scale):
    w, h = frame.size
    nw, nh = max(1, round(w / scale)), max(1, round(h / scale))
    # premultiplied resize so edge colours don't bleed to black/white
    arr = np.array(frame).astype(np.float32)
    arr[..., :3] *= arr[..., 3:4] / 255.0
    pm = Image.fromarray(arr.astype(np.uint8), "RGBA").resize((nw, nh), Image.BOX)
    p = np.array(pm).astype(np.float32)
    a = p[..., 3:4]
    p[..., :3] = np.where(a > 0, p[..., :3] / np.maximum(a, 1) * 255.0, 0)
    mask = a[..., 0] >= 110          # hard edge: keeps it reading as pixel art
    p[..., 3] = np.where(mask, 255, 0)
    return Image.fromarray(np.clip(p, 0, 255).astype(np.uint8), "RGBA")


def pack_rows(rows, name, pad=1):
    """rows: {group: [RGBA frames]} -> png + json {group: [[x,y,w,h]...]}"""
    cw = {g: max(f.width for f in fr) for g, fr in rows.items()}
    ch = {g: max(f.height for f in fr) for g, fr in rows.items()}
    W = max(cw[g] * len(fr) + pad * (len(fr) - 1) for g, fr in rows.items())
    H = sum(ch.values()) + pad * (len(rows) - 1)
    sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    meta, y = {}, 0
    for g, fr in rows.items():
        meta[g] = []
        for i, f in enumerate(fr):
            cx = i * (cw[g] + pad)
            # bottom-centre aligned inside a uniform cell
            sheet.paste(f, (cx + (cw[g] - f.width) // 2, y + ch[g] - f.height))
            meta[g].append([cx, y, cw[g], ch[g]])
        y += ch[g] + pad
    sheet.save(os.path.join(OUT, name + ".png"), optimize=True)
    MANIFEST[name] = meta
    print(f"{name}.png {W}x{H}: " + ", ".join(f"{g}={len(fr)}" for g, fr in rows.items()))


def build_maddy():
    img = remove_white(os.path.join(SRC, "characters", "maddy-sheet.jpeg"))
    boxes = sorted(components(img, merge=10), key=lambda b: b[0])
    assert len(boxes) == 6, f"expected 6 Maddy poses, found {len(boxes)}"
    frames = [shrink(img.crop(b), MADDY_SCALE) for b in boxes]
    # order in the sheet: front idle, front step, back idle, back step, side idle, side step
    # (side poses face RIGHT; the game mirrors for LEFT)
    pack_rows({
        "down": [frames[0], frames[1]],
        "up": [frames[2], frames[3]],
        "side": [frames[4], frames[5]],
    }, "maddy")


def build_ivy():
    img = remove_white(os.path.join(SRC, "characters", "ivy-sheet.jpeg"))
    boxes = components(img, merge=8, min_area=600)
    # cluster into rows by vertical centre
    boxes.sort(key=lambda b: (b[1] + b[3]) / 2)
    rows, cur = [], [boxes[0]]
    for b in boxes[1:]:
        cy = (b[1] + b[3]) / 2
        prev = sum((c[1] + c[3]) / 2 for c in cur) / len(cur)
        if abs(cy - prev) > 90:
            rows.append(cur)
            cur = []
        cur.append(b)
    rows.append(cur)
    assert len(rows) == 5, f"expected 5 Ivy rows, found {len(rows)}"
    names = ["nap1", "nap2", "walkDown", "walkUp", "eat"]
    grouped = {}
    for nm, r in zip(names, rows):
        r.sort(key=lambda b: b[0])
        grouped[nm] = [shrink(img.crop(b), IVY_SCALE) for b in r]
    grouped["nap"] = grouped.pop("nap1") + grouped.pop("nap2")
    order = ["nap", "walkDown", "walkUp", "eat"]
    pack_rows({k: grouped[k] for k in order}, "ivy")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:] or ["atlas", "maddy", "ivy"]
    # A partial build (e.g. "atlas") must keep the other sheets' frames, so start from the old manifest.
    old = os.path.join(OUT, "manifest.js")
    if os.path.exists(old):
        txt = open(old).read()
        i = txt.find("{")
        try:
            MANIFEST.update(json.loads(txt[i:].strip().rstrip(";")))
        except ValueError:
            pass
    if "atlas" in only:
        build_atlas()
    if "maddy" in only:
        build_maddy()
    if "ivy" in only:
        build_ivy()
    with open(os.path.join(OUT, "manifest.js"), "w") as f:
        f.write("// generated by tools/build_assets.py - do not edit\n")
        f.write("window.SPRITES = " + json.dumps(MANIFEST, separators=(",", ":"), sort_keys=True) + ";\n")
