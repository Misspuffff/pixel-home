"""
Perspective views for turned furniture.

The packs only ship front-facing sprites. Rotating one of those 90deg just lays it
on its side, so a fridge turned to face east ends up looking like a fridge on the
floor. Here we bake real side and back views as extra atlas entries:

    <name>~90   piece faces west   (we see its south-facing flank + the top)
    <name>~270  piece faces east   (mirror of the above)
    <name>~180  piece faces north  (we see its back + the top)

render.js prefers `<name>~<rot>` when it exists and falls back to rotating the
plain sprite otherwise (rugs, mats, keyboards and toilets are plan views, so
rotating them is right).

Everything is derived from the source sprite so recolours stay in sync:
  * top face   = the front sprite's top strip, quarter-turned and restretched
  * flank/back = the front face flattened to its carcass colour, same feet/legs
  * chairs, office chair, monitor are drawn as profiles from sampled colours
"""
from collections import Counter

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

# ---------------------------------------------------------------- recipes
# t  = rows of the front sprite that are the top surface (0 = none visible)
# D  = depth in px (width of the side view)   T = rows of top surface in side view
# flat = top surface is a plain colour (otherwise the strip is quarter-turned)
BOXES = {
    "fridge_black":      dict(t=3,  D=20, T=8,  flat=True),
    "stove_steel":       dict(t=14, D=22, T=14),
    "washer":            dict(t=3,  D=22, T=8,  flat=True),
    "dryer":             dict(t=3,  D=22, T=8,  flat=True),
    "dishdrawer_clean":  dict(t=7,  D=26, T=11),
    "closet_frosted":    dict(t=2,  D=22, T=9,  flat=True),
    "wardrobe":          dict(t=2,  D=20, T=8,  flat=True, face_mess=True),
    "counter_red":       dict(t=18, D=28, T=20, flat=True, sink=True),
    "bar_counter":       dict(t=10, D=24, T=22),
    "nightstand_b":      dict(t=4,  D=18, T=8,  flat=True),
    "shelf_books":       dict(t=12, D=22, T=10, flat=True, props=(0, 0, 22, 12)),
    "tv_console":        dict(t=6,  D=20, T=10, flat=True),
    "tv_console_b":      dict(t=6,  D=20, T=10, flat=True),
}

OL_DEFAULT = (30, 22, 26)


# ---------------------------------------------------------------- helpers
def arr(im):
    return np.array(im.convert("RGBA"))


def img(a):
    return Image.fromarray(np.ascontiguousarray(a), "RGBA")


def trim(a):
    ys, xs = np.where(a[..., 3] > 0)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1].copy()


def nn(a, w, h):
    return np.array(Image.fromarray(np.ascontiguousarray(a), "RGBA").resize((max(1, w), max(1, h)), Image.NEAREST))


def lum(c):
    return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]


def shade(c, f):
    return tuple(int(max(0, min(255, v * f))) for v in c[:3])


def mode(cols, default=None):
    cols = [tuple(int(v) for v in c[:3]) for c in cols]
    return Counter(cols).most_common(1)[0][0] if cols else default


def outline_of(a):
    al = a[..., 3] > 0
    edge = al & ~ndi.binary_erosion(np.pad(al, 1), iterations=1)[1:-1, 1:-1]
    cols = [tuple(a[y, x, :3]) for y, x in zip(*np.where(edge)) if lum(a[y, x]) < 90]
    return mode(cols, OL_DEFAULT)


def edge_mask(al):
    pad = np.pad(al, 1)
    n = pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    return al & ~n


def fix_outline(a, ol):
    """silhouette pixels that aren't already dark get the outline colour"""
    al = a[..., 3] > 0
    for y, x in zip(*np.where(edge_mask(al))):
        if lum(a[y, x]) > 70:
            a[y, x, :3] = ol
    return a


def rect(a, x0, y0, x1, y1, col):
    H, W = a.shape[:2]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W - 1, x1), min(H - 1, y1)
    if x1 >= x0 and y1 >= y0:
        a[y0:y1 + 1, x0:x1 + 1, :3] = col
        a[y0:y1 + 1, x0:x1 + 1, 3] = 255


# ---------------------------------------------------------------- box furniture
def sat(c):
    return int(max(c[:3])) - int(min(c[:3]))


def flat_face(F, w, ring=1, light_left=True, centre=False):
    """front face -> plain carcass panel (no doors/handles), same feet/legs, width w"""
    R = nn(F, w, F.shape[0])
    al = R[..., 3] > 0
    dist = ndi.distance_transform_edt(np.pad(al, 1))[1:-1, 1:-1]
    out = R.copy()
    for y in range(F.shape[0]):
        xs = np.where(F[y, :, 3] > 0)[0]
        if len(xs) == 0:
            continue
        a0 = xs.min()
        a1 = xs.max()
        samp = [tuple(F[y, x, :3]) for x in list(range(a0 + 1, min(a0 + 4, a1))) + list(range(max(a0 + 1, a1 - 3), a1))]
        if centre:
            q = max(2, (a1 - a0) // 5)
            samp = [tuple(F[y, x, :3]) for x in range(a0 + (a1 - a0) // 2 - q, a0 + (a1 - a0) // 2 + q + 1)]
        samp = [c for c in samp if lum(c) > 40] or samp
        calm = [c for c in samp if sat(c) < 35]          # control strips / badges are saturated
        if calm and len(calm) < len(samp) and not centre:
            samp = calm
        col = mode(samp, tuple(F[y, xs[len(xs) // 2], :3]))
        m = al[y] & (dist[y] > ring)
        out[y, m, :3] = col
    # soft form shading on the first interior column each side
    for y in range(out.shape[0]):
        xs = np.where(al[y])[0]
        if len(xs) < 6:
            continue
        for x, f in ((xs.min() + ring + 1, 1.10 if light_left else 0.84),
                     (xs.max() - ring - 1, 0.84 if light_left else 1.10)):
            if dist[y, x] > ring:
                out[y, x, :3] = shade(out[y, x], f)
    return out


def top_face(strip, w, h, k, flat, carcass=None, sink=False):
    inner = strip[1:-1, 1:-1] if strip.shape[0] > 2 and strip.shape[1] > 2 else strip
    opaque = inner[(inner[..., 3] > 0)]
    bright = [tuple(p[:3]) for p in opaque if lum(p) > 110]
    if flat or inner.shape[0] <= 3 or len(opaque) == 0:
        if carcass is not None and strip.shape[0] <= 3:
            col = shade(carcass, 1.06)
        else:
            col = shade(mode(bright or [tuple(p[:3]) for p in opaque], (180, 180, 180)), 1.04)
        tex = np.zeros((h, w, 4), np.uint8)
        tex[..., :3] = col
    else:
        tex = nn(np.rot90(inner, k), w, h)
        fill = mode(bright, (180, 180, 180))
        tex[tex[..., 3] == 0, :3] = fill
    tex[..., 3] = 255
    if sink:                                   # a basin and tap read as 'kitchen counter' from above
        col = tex[h // 2, w // 2, :3].astype(int)
        bx0, bx1 = w // 2 - 6, w // 2 + 6
        by0, by1 = h // 2 - 5, h // 2 + 6
        rect(tex, bx0, by0, bx1, by1, shade(col, 0.72))
        rect(tex, bx0 + 1, by0 + 1, bx1 - 1, by1 - 1, shade(col, 0.88))
        rect(tex, w // 2 - 1, by0 - 3, w // 2 + 1, by0 - 2, shade(col, 1.25))
    return tex


def stack(top, face, ol):
    w = top.shape[1]
    out = np.zeros((top.shape[0] + face.shape[0], w, 4), np.uint8)
    out[:top.shape[0]] = top
    fy = top.shape[0]
    m = face[..., 3] > 0
    out[fy:][m] = face[m]
    # lip between top and body: a thin darker row reads as the edge of the top
    lip = out[fy - 1, :, :3].astype(np.float32) * 0.72 + np.array(ol, np.float32) * 0.28
    out[fy - 1, :, :3] = lip.astype(np.uint8)
    return out


def sprinkle(a, col, n, box, seed):
    rng = np.random.RandomState(seed)
    x0, y0, x1, y1 = box
    for _ in range(n):
        x = rng.randint(x0, max(x0 + 1, x1 - 1)); y = rng.randint(y0, max(y0 + 1, y1 - 1))
        rect(a, x, y, x + 1, y + 1, col)


def mess_color(src, clean):
    """most distinctive colour that differs between the messy and clean sprite"""
    src, clean = trim(src), trim(clean)
    h = min(src.shape[0], clean.shape[0]); w = min(src.shape[1], clean.shape[1])
    d = np.abs(src[:h, :w, :3].astype(int) - clean[:h, :w, :3].astype(int)).sum(-1) > 60
    cols = [tuple(src[y, x, :3]) for y, x in zip(*np.where(d & (src[:h, :w, 3] > 0)))
            if lum(src[y, x]) > 70 and int(src[y, x, :3].max()) - int(src[y, x, :3].min()) > 25]
    return mode(cols, (190, 150, 60))


def box_views(src, r, variant=None):
    """src: the clean sprite (geometry); variant: an optional messy/due sprite that only
    contributes its 'mess' colour, so side views never inherit clutter silhouettes"""
    a = trim(arr(src))
    H, W = a.shape[:2]
    t, D, T = r["t"], r["D"], r["T"]
    ol = outline_of(a)
    strip = a[:t] if t else a[:1]
    F = a[t:]
    views = {}
    mc = mess_color(arr(variant), a) if variant is not None else None
    carcass = tuple(flat_face(F, W)[min(2, F.shape[0] - 1), W // 2, :3])
    for rot in (90, 270, 180):
        if rot == 180:
            face = flat_face(F, W)
            top = top_face(strip, W, max(t, 3), 2, r.get("flat"), carcass, r.get("sink"))
        else:
            face = flat_face(F, D, light_left=(rot == 90))
            top = top_face(strip, D, T, -1 if rot == 90 else 1, r.get("flat"), carcass, r.get("sink"))
        v = stack(top, face, ol)
        if r.get("props"):                       # things standing on top (plant on the shelf)
            px0, py0, pw, ph = r["props"]
            prop = a[py0:py0 + ph, px0:px0 + pw].copy()
            prop = nn(prop, min(pw, v.shape[1] - 2), ph) if v.shape[1] - 2 < pw else prop
            canvas = np.zeros((v.shape[0] + ph - 4, v.shape[1], 4), np.uint8)
            canvas[ph - 4:] = v
            ox = (v.shape[1] - prop.shape[1]) // 2
            m = prop[..., 3] > 0
            region = canvas[0:ph, ox:ox + prop.shape[1]]
            region[m] = prop[m]
            v = canvas
        if mc:                                   # keep the 'due' state readable from the side
            sprinkle(v, mc, 5 if rot != 180 else 4, (2, 2, v.shape[1] - 2, T if rot != 180 else max(t, 4)), 7 + rot)
            if r.get("face_mess"):
                sprinkle(v, shade(mc, 0.8), 3, (2, v.shape[0] - 14, v.shape[1] - 2, v.shape[0] - 3), 11 + rot)
        fix_outline(v, ol)
        views[rot] = v
    return views


# ---------------------------------------------------------------- chairs
def region_mode(a, y0, y1, minlum=55):
    px = [tuple(a[y, x, :3]) for y in range(y0, min(y1 + 1, a.shape[0])) for x in range(a.shape[1])
          if a[y, x, 3] > 0 and lum(a[y, x]) > minlum]
    return mode(px, (170, 130, 40))


def chair_views(src, D, back_rows, seat_top_rows, seat_rows, drape=False):
    a = trim(arr(src))
    H, W = a.shape[:2]
    ol = outline_of(a)
    c_back = region_mode(a, 1, max(1, back_rows - 2))
    c_top = region_mode(a, back_rows, back_rows + seat_top_rows - 1)
    c_apr = region_mode(a, back_rows + seat_top_rows, back_rows + seat_rows - 1)
    c_leg = region_mode(a, back_rows + seat_rows, H - 1)
    views = {}
    bc = mode([tuple(a[y, x, :3]) for y in range(H) for x in range(W)
               if a[y, x, 3] > 0 and int(a[y, x, 2]) > int(a[y, x, 0]) + 40], (90, 160, 200))
    for rot in (90, 270):
        v = np.zeros((H, D, 4), np.uint8)
        sy = back_rows                                      # seat starts
        rect(v, 0, sy + seat_top_rows, D - 1, sy + seat_rows - 1, c_apr)     # apron / flank
        rect(v, 0, sy, D - 1, sy + seat_top_rows - 1, c_top)                # seat top
        rect(v, D - 4, 0, D - 1, sy + 1, c_back)                            # backrest
        rect(v, D - 3, 1, D - 3, sy, shade(c_back, 1.2))
        rect(v, 0, sy + seat_rows, 2, H - 1, c_leg)                         # legs
        rect(v, D - 3, sy + seat_rows, D - 1, H - 1, c_leg)
        if drape:                                                           # the jacket over the chair
            rect(v, D - 7, 2, D - 5, sy + seat_top_rows + 3, bc)
            rect(v, D - 6, 2, D - 6, sy + seat_top_rows + 3, shade(bc, 1.2))
        fix_outline(v, ol)
        views[rot] = v
    views[270] = views[270][:, ::-1].copy()
    bk = np.zeros((H, W, 4), np.uint8)
    sy = back_rows
    rect(bk, 1, 0, W - 2, sy + 1, c_back)
    rect(bk, 1, 0, 1, sy + 1, shade(c_back, 1.2))
    for i in (0, 1):                                         # rounded top corners
        bk[i, :2 - i, 3] = 0; bk[i, W - (2 - i):, 3] = 0
    rect(bk, 1, sy + 2, W - 2, sy + seat_rows - 1, c_apr)
    rect(bk, 1, sy + seat_rows, 3, H - 1, c_leg); rect(bk, W - 4, sy + seat_rows, W - 2, H - 1, c_leg)
    if drape:
        rect(bk, 1, 0, 5, sy + seat_top_rows + 4, bc)
    views[180] = fix_outline(bk, ol)
    return views


def office_chair_views(src, D=24):
    a = trim(arr(src))
    H, W = a.shape[:2]
    ol = outline_of(a)
    body = region_mode(a, 21, 27, -1)
    pad = region_mode(a, 2, 10, -1)
    yel = mode([tuple(a[y, x, :3]) for y in range(H) for x in range(W)
                if a[y, x, 3] > 0 and a[y, x, 0] > 190 and a[y, x, 1] > 130 and a[y, x, 2] < 90], (230, 170, 40))
    base = region_mode(a, 42, H - 2, -1)
    views = {}
    v = np.zeros((H, D, 4), np.uint8)
    rect(v, D - 9, 0, D - 2, 19, pad)                       # backrest slab
    rect(v, D - 9, 0, D - 9, 19, yel); rect(v, D - 2, 0, D - 2, 19, yel)
    rect(v, D - 8, 20, D - 5, 24, body)                     # neck
    rect(v, 0, 22, D - 6, 25, shade(body, 1.18))            # seat top
    rect(v, 0, 26, D - 6, 30, body)                         # seat flank
    rect(v, 0, 30, D - 6, 30, yel)
    rect(v, 3, 15, 13, 21, body)                            # armrest
    rect(v, 3, 15, 13, 15, yel)
    rect(v, 8, 31, 10, 41, base)                            # post
    rect(v, 2, 43, D - 4, 44, base)                         # base bar
    rect(v, 1, 46, 3, 49, base); rect(v, D - 6, 46, D - 4, 49, base)
    rect(v, 10, 46, 12, 50, base)
    fix_outline(v, ol)
    views[90] = v
    views[270] = v[:, ::-1].copy()
    views[180] = fix_outline(flat_face(a, W, ring=2, centre=True), ol)
    return views


def monitor_views(src, D=8):
    a = trim(arr(src))
    H, W = a.shape[:2]
    ol = outline_of(a)
    bez = region_mode(a, 1, 2, -1)
    stand = region_mode(a, H - 5, H - 1, -1)
    v = np.zeros((H, D, 4), np.uint8)
    rect(v, 1, 0, 5, 16, shade(bez, 1.25))
    rect(v, 1, 0, 1, 16, shade(bez, 1.6))
    rect(v, 2, 17, 3, 19, stand)
    rect(v, 0, 20, D - 1, H - 1, stand)
    fix_outline(v, ol)
    back = flat_face(a, W)
    for y in range(0, 17):                                  # plain back panel
        for x in range(1, W - 1):
            if back[y, x, 3] > 0 and y > 0 and y < 16 and 0 < x < W - 1:
                back[y, x, :3] = shade(bez, 1.25)
    rect(back, W // 2 - 1, 7, W // 2 + 1, 9, shade(bez, 1.7))   # logo dot
    return {90: v, 270: v[:, ::-1].copy(), 180: fix_outline(back, ol)}


# ---------------------------------------------------------------- entry point
def add_views(S):
    """S: dict name -> RGBA image. Adds `<name>~90|180|270` entries in place."""
    made = {}
    for n, r in BOXES.items():
        if n in S:
            made[n] = box_views(S[n], r)
    # alt (messy / due) variants: same geometry as the clean piece + their own clutter colour
    for alt, base in (("fridge_black_messy", "fridge_black"), ("dishdrawer_due", "dishdrawer_clean"),
                      ("counter_red_messy", "counter_red"), ("wardrobe_messy", "wardrobe")):
        if alt in S and base in S:
            made[alt] = box_views(S[base], BOXES[base], variant=S[alt])
    if "chair_mustard" in S:
        made["chair_mustard"] = chair_views(S["chair_mustard"], 16, 12, 4, 15)
    if "chair" in S:
        made["chair"] = chair_views(S["chair"], 18, 12, 3, 14, drape=True)
    if "office_chair" in S:
        made["office_chair"] = office_chair_views(S["office_chair"])
    if "monitor" in S:
        made["monitor"] = monitor_views(S["monitor"])
    for n, vs in made.items():
        for rot, v in vs.items():
            S[f"{n}~{rot}"] = img(v)
    return sorted(made)
