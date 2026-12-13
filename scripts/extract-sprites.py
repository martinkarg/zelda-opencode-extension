#!/usr/bin/env python3
"""Slice and chroma-key assets/zelda-sprite.webp into compact 18x6 (36x12 sub-px) 2x2 quadrant blocks."""

import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "zelda-sprite.webp"
OUT_TS = ROOT / "src" / "sprites-data.ts"

ROW_BANDS = [(2, 125), (129, 252), (256, 379), (383, 506), (510, 633), (637, 752)]
COL_BANDS = [
    [(2, 171), (175, 344), (348, 517), (521, 694), (697, 875), (878, 1048), (1052, 1221), (1225, 1380)],
    [(2, 139), (142, 278), (281, 416), (420, 555), (559, 694), (697, 832), (836, 971), (975, 1110), (1113, 1249), (1253, 1380)],
    [(2, 139), (142, 278), (281, 416), (420, 555), (559, 694), (697, 832), (836, 971), (975, 1110), (1113, 1249), (1253, 1380)],
    [(2, 139), (142, 278), (281, 416), (420, 555), (559, 694), (697, 832), (836, 971), (975, 1110), (1113, 1249), (1253, 1380)],
    [(2, 139), (142, 278), (281, 416), (420, 555), (559, 694), (697, 832), (836, 971), (975, 1110), (1113, 1249), (1253, 1380)],
    [(2, 173), (177, 347), (350, 520), (523, 694), (697, 867), (871, 1041), (1045, 1215), (1218, 1380)],
]

# Compact 18 cols x 6 terminal rows (36x12 sub-pixels via 2x2 Unicode quadrant blocks).
# Normalized so 8-col rows (walk, eat) match the exact scale of 10-col rows (sit, sniff, drink, sleep, belly).
CELL_COLS = 18
CELL_ROWS = 6
SUB_W = CELL_COLS * 2
SUB_H = CELL_ROWS * 2
SCALE_Y_10COL = 11.4 / 108.0
SCALE_Y_8COL = SCALE_Y_10COL * 0.86

ICY_BLUE_EYE = (104, 232, 255)
WARM_BROWN_EYE = (216, 132, 48)

BANDANA_MAIN = "BANDANA_MAIN"
BANDANA_SHADE = "BANDANA_SHADE"

QUAD_CHARS = [
    " ", "▘", "▝", "▀",
    "▖", "▌", "▞", "▛",
    "▗", "▚", "▐", "▜",
    "▄", "▙", "▟", "█",
]


def is_green_bg(r: int, g: int, b: int) -> bool:
    if g > 95 and g > r * 1.22 and g > b * 1.22:
        return True
    if g > 65 and (g - r) > 26 and (g - b) > 26:
        return True
    return False


def clean_cell(im: Image.Image, x0: int, y0: int, x1: int, y1: int, anchor_torso: bool = False) -> Image.Image:
    crop = im.crop((x0 + 2, y0 + 2, x1 - 2, y1 - 2)).convert("RGBA")
    cw, ch = crop.size
    cpx = crop.load()
    for y in range(ch):
        for x in range(cw):
            r, g, b, _ = cpx[x, y]
            if is_green_bg(r, g, b):
                cpx[x, y] = (0, 0, 0, 0)
            else:
                mx = max(r, b)
                if g > mx + 3:
                    g = mx
                cpx[x, y] = (r, g, b, 255)
    bb = crop.getbbox()
    if not bb:
        return crop
    if anchor_torso:
        # Lock torso centroid + ground plane onto a fixed canvas so head & body never jitter mid-stride!
        xs = [
            x
            for y in range(bb[1], bb[1] + int((bb[3] - bb[1]) * 0.55))
            for x in range(bb[0], bb[2])
            if cpx[x, y][3] > 0
        ]
        cx = sum(xs) / max(1, len(xs))
        canvas = Image.new("RGBA", (170, 110), (0, 0, 0, 0))
        canvas.paste(crop, (int(round(88 - cx)), int(round(107 - bb[3]))), crop)
        return canvas
    return crop.crop(bb)


def sharpen_color(r: int, g: int, b: int):
    r = 120 + (r - 120) * 1.22
    g = 120 + (g - 120) * 1.22
    b = 120 + (b - 120) * 1.22
    lum = (r + g + b) / 3.0
    r = lum + (r - lum) * 1.25
    g = lum + (g - lum) * 1.25
    b = lum + (b - lum) * 1.25
    return (
        max(0, min(255, int(round(r)))),
        max(0, min(255, int(round(g)))),
        max(0, min(255, int(round(b)))),
    )


def quantize_hex(rgb):
    if rgb is None:
        return None
    if isinstance(rgb, str):
        return rgb
    r, g, b = rgb
    r = (min(255, max(0, r)) >> 3) << 3
    g = (min(255, max(0, g)) >> 3) << 3
    b = (min(255, max(0, b)) >> 3) << 3
    return f"#{r:02x}{g:02x}{b:02x}"


def find_eye_point(crop: Image.Image, enabled: bool = True):
    if not enabled:
        return None
    w, h = crop.size
    px = crop.load()
    best = None
    best_score = 0.0
    for y in range(int(h * 0.10), int(h * 0.30)):
        for x in range(int(w * 0.62), int(w * 0.90)):
            r, g, b, a = px[x, y]
            if a == 0 or (r + g + b) / 3 < 175:
                continue
            dark_ring = 0
            ring_total = 0
            for dy in (-3, -2, 0, 2, 3):
                for dx in (-3, -2, 0, 2, 3):
                    if abs(dx) < 2 and abs(dy) < 2:
                        continue
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        rr, gg, bb, aa = px[nx, ny]
                        ring_total += 1
                        if aa > 0 and (rr + gg + bb) / 3 < 90:
                            dark_ring += 1
            score = dark_ring / max(1, ring_total)
            if score > best_score and score >= 0.50:
                best_score = score
                best = (x, y)
    return best


def find_neck_bandana_cells(grid, pose: str, flip: bool = False):
    xs = [x for y in range(SUB_H) for x in range(SUB_W) if grid[y][x] is not None]
    ys = [y for y in range(SUB_H) for x in range(SUB_W) if grid[y][x] is not None]
    if not xs:
        return []
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    gw = max_x - min_x + 1
    gh = max_y - min_y + 1

    specs = {
        "walk": (0.58, 0.86, 0.28, 0.54, "upright"),
        "sit": (0.46, 0.86, 0.34, 0.62, "upright"),
        "alert": (0.52, 0.86, 0.34, 0.60, "upright"),
        "sniff": (0.50, 0.80, 0.30, 0.64, "down"),
        "drink": (0.52, 0.84, 0.40, 0.68, "down"),
        "eat": (0.62, 0.86, 0.28, 0.62, "down"),
        "sleep": (0.56, 0.82, 0.28, 0.75, "down"),
        "belly": (0.56, 0.82, 0.44, 0.84, "belly"),
    }
    if pose not in specs:
        return []
    rx0, rx1, ry0, ry1, style = specs[pose]
    if flip:
        rx0, rx1 = 1.0 - rx1, 1.0 - rx0

    x0 = min_x + int(gw * rx0)
    x1 = min_x + int(gw * rx1)
    y0 = min_y + int(gh * ry0)
    y1 = min_y + int(gh * ry1)

    by_row = {}
    for y in range(max(0, y0), min(SUB_H, y1 + 1)):
        row_xs = []
        for x in range(max(0, x0), min(SUB_W, x1 + 1)):
            c = grid[y][x]
            if not isinstance(c, tuple):
                continue
            r, g, b = c
            if (r + g + b) / 3 >= 165 and (max(r, g, b) - min(r, g, b)) < 60:
                row_xs.append(x)
        if row_xs:
            by_row[y] = row_xs
    if not by_row:
        return []

    sorted_ys = sorted(by_row.keys())
    neck_y = next((y for y in sorted_ys if len(by_row[y]) >= 3), sorted_ys[0])
    row_opaque = [x for x in range(max(0, x0 - 2), min(SUB_W, x1 + 4)) if grid[neck_y][x] is not None]
    if not row_opaque:
        return []

    dir_sign = -1 if flip else 1
    if not flip:
        front_x = max(row_opaque)
        back_x = max(min(by_row[neck_y]), front_x - 4)
    else:
        front_x = min(row_opaque)
        back_x = min(max(by_row[neck_y]), front_x + 4)

    out = []
    if style == "upright":
        lo, hi = min(back_x, front_x), max(back_x, front_x)
        for x in range(lo, hi + 1):
            if grid[neck_y][x] is not None:
                is_back = x == lo if not flip else x == hi
                out.append((x, neck_y, BANDANA_SHADE if is_back else BANDANA_MAIN))
        if neck_y + 1 < SUB_H:
            for k in (0, 1):
                tx = front_x - k * dir_sign
                if 0 <= tx < SUB_W and grid[neck_y + 1][tx] is not None:
                    out.append((tx, neck_y + 1, BANDANA_MAIN if k == 0 else BANDANA_SHADE))
    else:
        for idx_y, y in enumerate(sorted_ys[:2]):
            rxs = by_row[y]
            cx = rxs[-1] if not flip else rxs[0]
            for k in (0, 1):
                tx = cx - k * dir_sign
                if 0 <= tx < SUB_W and grid[y][tx] is not None:
                    out.append((tx, y, BANDANA_MAIN if (idx_y == 0 and k == 0) else BANDANA_SHADE))
    return out


def sample_subgrid(
    crop: Image.Image,
    pose: str,
    scale_y: float,
    flip: bool = False,
    eye_rgb=None,
    detect_eye: bool = True,
    lift_y: int = 0,
    shift_x: int = 0,
):
    eye_pt = find_eye_point(crop, enabled=detect_eye) if eye_rgb else None
    if flip:
        if eye_pt:
            eye_pt = (crop.size[0] - 1 - eye_pt[0], eye_pt[1])
        crop = crop.transpose(Image.FLIP_LEFT_RIGHT)

    sw, sh = crop.size
    scale_x = scale_y * 2.0
    tw = max(1, min(SUB_W - 1, round(sw * scale_x)))
    th = max(1, min(SUB_H, round(sh * scale_y)))

    spx = crop.load()
    grid = [[None for _ in range(SUB_W)] for _ in range(SUB_H)]

    ox = max(0, min(SUB_W - tw, (((SUB_W - tw) // 2) & ~1) + shift_x))
    oy = max(0, SUB_H - th - lift_y)

    eye_cell = None
    if eye_pt:
        eye_cell = (min(tw - 1, int(eye_pt[0] * tw / sw)), min(th - 1, int(eye_pt[1] * th / sh)))

    for ty in range(th):
        sy0 = int(ty * sh / th)
        sy1 = max(sy0 + 1, int((ty + 1) * sh / th))
        for tx in range(tw):
            sx0 = int(tx * sw / tw)
            sx1 = max(sx0 + 1, int((tx + 1) * sw / tw))
            opaque = []
            red_bark = []
            total = 0
            for sy in range(sy0, min(sy1, sh)):
                for sx in range(sx0, min(sx1, sw)):
                    r, g, b, a = spx[sx, sy]
                    total += 1
                    if a > 0:
                        opaque.append((r, g, b))
                        if r > 155 and r > g + 45 and r > b + 45:
                            red_bark.append((r, g, b))

            gx, gy = ox + tx, oy + ty
            if not (0 <= gx < SUB_W and 0 <= gy < SUB_H):
                continue

            if len(red_bark) >= 2:
                r = min(255, sum(c[0] for c in red_bark) // len(red_bark) + 20)
                g = sum(c[1] for c in red_bark) // len(red_bark)
                b = sum(c[2] for c in red_bark) // len(red_bark)
                grid[gy][gx] = (r, g, b)
                continue

            if len(opaque) / max(1, total) < 0.36:
                continue

            if eye_cell == (tx, ty) and eye_rgb:
                grid[gy][gx] = eye_rgb
                continue

            opaque.sort(key=lambda c: c[0] + c[1] + c[2])
            lo = len(opaque) // 4
            hi = max(lo + 1, (3 * len(opaque)) // 4)
            mid = opaque[lo:hi]
            r = sum(c[0] for c in mid) // len(mid)
            g = sum(c[1] for c in mid) // len(mid)
            b = sum(c[2] for c in mid) // len(mid)
            grid[gy][gx] = sharpen_color(r, g, b)

    for bx, by, token in find_neck_bandana_cells(grid, pose, flip=flip):
        grid[by][bx] = token
    return grid


def solve_quadrant_cell(tl, tr, bl, br):
    pts = [tl, tr, bl, br]
    opaque_idx = [i for i, p in enumerate(pts) if p is not None]
    if not opaque_idx:
        return " ", None, None

    bandana_idx = [i for i in opaque_idx if isinstance(pts[i], str)]
    fur_idx = [i for i in opaque_idx if isinstance(pts[i], tuple)]

    def avg_col(idxs):
        return (
            sum(pts[i][0] for i in idxs) // len(idxs),
            sum(pts[i][1] for i in idxs) // len(idxs),
            sum(pts[i][2] for i in idxs) // len(idxs),
        )

    if bandana_idx:
        main_idx = [i for i in bandana_idx if pts[i] == BANDANA_MAIN]
        shade_idx = [i for i in bandana_idx if pts[i] == BANDANA_SHADE]
        if len(bandana_idx) == 4:
            if main_idx and shade_idx:
                mask = sum(1 << i for i in main_idx)
                return QUAD_CHARS[mask], BANDANA_MAIN, BANDANA_SHADE
            tok = BANDANA_MAIN if main_idx else BANDANA_SHADE
            return "█", tok, None
        bandana_tok = BANDANA_MAIN if len(main_idx) >= len(shade_idx) else BANDANA_SHADE
        mask = sum(1 << i for i in bandana_idx)
        bg = quantize_hex(avg_col(fur_idx)) if len(opaque_idx) == 4 and fur_idx else None
        return QUAD_CHARS[mask], bandana_tok, bg

    if len(opaque_idx) < 4:
        mask = sum(1 << i for i in opaque_idx)
        return QUAD_CHARS[mask], quantize_hex(avg_col(opaque_idx)), None

    def err(idxs, c):
        return sum((pts[i][0] - c[0]) ** 2 + (pts[i][1] - c[1]) ** 2 + (pts[i][2] - c[2]) ** 2 for i in idxs)

    all_c = avg_col([0, 1, 2, 3])
    if err([0, 1, 2, 3], all_c) <= 600:
        return "█", quantize_hex(all_c), None

    best_err = 10**18
    best = (15, all_c, None)
    for mask in range(1, 8):
        fg_i = [i for i in range(4) if (mask >> i) & 1]
        bg_i = [i for i in range(4) if not ((mask >> i) & 1)]
        fc = avg_col(fg_i)
        bc = avg_col(bg_i)
        e = err(fg_i, fc) + err(bg_i, bc)
        if e < best_err:
            best_err = e
            best = (mask, fc, bc)

    mask, fc, bc = best
    fg_hex = quantize_hex(fc)
    bg_hex = quantize_hex(bc)
    if fg_hex == bg_hex:
        return "█", fg_hex, None
    return QUAD_CHARS[mask], fg_hex, bg_hex


def grid_to_rle_rows(grid):
    rows = []
    for cy in range(CELL_ROWS):
        segs = []
        for cx in range(CELL_COLS):
            ch, fg, bg = solve_quadrant_cell(
                grid[cy * 2][cx * 2],
                grid[cy * 2][cx * 2 + 1],
                grid[cy * 2 + 1][cx * 2],
                grid[cy * 2 + 1][cx * 2 + 1],
            )
            if segs and segs[-1][1] == fg and segs[-1][2] == bg:
                segs[-1][0] += ch
            else:
                segs.append([ch, fg, bg])
        while segs and segs[-1][1] is None and segs[-1][2] is None:
            segs.pop()
        rows.append(segs)
    return rows


# Leg colors matching Zelda's real Aussie copper points & fluffy snow-white socks
NEAR_UPPER = (176, 120, 72)
NEAR_PAW = (236, 240, 248)
FAR_UPPER = (106, 78, 58)
FAR_PAW = (168, 178, 194)


def draw_dog_leg(grid, pts, upper_col, paw_col):
    for i, (x, y) in enumerate(pts):
        if 0 <= x < SUB_W and 0 <= y < SUB_H:
            is_paw = i >= len(pts) - 1
            col = paw_col if is_paw else upper_col
            grid[y][x] = col
            if i == 0 and x + 1 < SUB_W:
                grid[y][x + 1] = upper_col
            # Give grounded paws a cute sturdy Aussie paw pixel
            if is_paw and y == SUB_H - 1 and x + 1 < SUB_W and grid[y][x + 1] is None:
                grid[y][x + 1] = paw_col


def make_trot_grid(base_grid, phase: int, flip: bool = False, shift_x: int = 0):
    """Build a true 4-frame diagonal dog trot (X-stride + joyful bounce + tail perk) from Zelda's upper body."""
    lift = 1 if phase in (1, 3) else 0
    g = [[None for _ in range(SUB_W)] for _ in range(SUB_H)]

    # Copy Zelda's real blue-merle upper body, head, eye, bandana & tail (y=0..8)
    for y in range(0, 9):
        ny = y - lift
        if 0 <= ny < SUB_H:
            for x in range(SUB_W):
                g[ny][x] = base_grid[y][x]

    # Joyful fluffy tail wag/perk on bounce frames
    if lift == 1:
        for x in range(2, 5):
            if g[7][x] is not None and g[6][x] is None:
                g[6][x] = g[7][x]

    # True diagonal 2-beat dog trot: Front-Near pairs with Rear-Far, Front-Far pairs with Rear-Near!
    if phase == 0:
        # Open diagonal stride A: Front-Near forward + Rear-Near back; Front-Far back + Rear-Far forward
        draw_dog_leg(g, [(10, 9), (11, 10), (13, 11)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(19, 9), (18, 10), (16, 11)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(8, 9), (7, 10), (5, 11)], NEAR_UPPER, NEAR_PAW)
        draw_dog_leg(g, [(20, 9), (22, 10), (24, 11)], NEAR_UPPER, NEAR_PAW)
    elif phase == 1:
        # Passing bounce A: Front-Near & Rear-Far support; Front-Far & Rear-Near tucked & swinging forward
        draw_dog_leg(g, [(9, 8), (9, 9), (9, 10), (9, 11)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(19, 8), (21, 9), (22, 10)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(9, 8), (11, 9), (12, 10)], NEAR_UPPER, NEAR_PAW)
        draw_dog_leg(g, [(20, 8), (20, 9), (20, 10), (20, 11)], NEAR_UPPER, NEAR_PAW)
    elif phase == 2:
        # Open diagonal stride B: opposite diagonal pair!
        draw_dog_leg(g, [(8, 9), (7, 10), (5, 11)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(20, 9), (22, 10), (24, 11)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(10, 9), (11, 10), (13, 11)], NEAR_UPPER, NEAR_PAW)
        draw_dog_leg(g, [(19, 9), (18, 10), (16, 11)], NEAR_UPPER, NEAR_PAW)
    else:
        # Passing bounce B: Front-Far & Rear-Near support; Front-Near & Rear-Far tucked & swinging forward
        draw_dog_leg(g, [(9, 8), (11, 9), (12, 10)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(20, 8), (20, 9), (20, 10), (20, 11)], FAR_UPPER, FAR_PAW)
        draw_dog_leg(g, [(9, 8), (9, 9), (9, 10), (9, 11)], NEAR_UPPER, NEAR_PAW)
        draw_dog_leg(g, [(19, 8), (21, 9), (22, 10)], NEAR_UPPER, NEAR_PAW)

    if flip:
        # Mirror horizontally & swap icy-blue eye to warm chestnut-brown for heterochromia!
        mirrored = [[None for _ in range(SUB_W)] for _ in range(SUB_H)]
        for y in range(SUB_H):
            for x in range(SUB_W):
                val = g[y][SUB_W - 1 - x]
                if val == ICY_BLUE_EYE:
                    val = WARM_BROWN_EYE
                mirrored[y][x] = val
        g = mirrored

    if shift_x != 0:
        shifted = [[None for _ in range(SUB_W)] for _ in range(SUB_H)]
        for y in range(SUB_H):
            for x in range(SUB_W):
                nx = x + shift_x
                if 0 <= nx < SUB_W:
                    shifted[y][nx] = g[y][x]
        g = shifted

    return g


def wag_sit_tail(grid, wag: int):
    """Subtly swish Zelda's isolated fluffy curled tail (x <= 8, y in 7..10) on sit frames."""
    if wag == 0:
        return grid
    out = [row[:] for row in grid]
    tail_pixels = []
    for y in range(7, 11):
        for x in range(0, 9):
            if out[y][x] is not None:
                tail_pixels.append((x, y, out[y][x]))
                out[y][x] = None
    for x, y, col in tail_pixels:
        if wag > 0:
            # Curl happily up & inward toward her back
            nx = min(SUB_W - 1, x + 1)
            ny = max(0, y - (1 if y <= 9 else 0))
        else:
            # Swish playfully outward
            nx = max(0, x - (1 if y <= 9 else 0))
            ny = y
        out[ny][nx] = col
    return out


def main() -> None:
    im = Image.open(SRC).convert("RGB")

    def extract(
        row_idx,
        col_specs,
        pose,
        flip=False,
        eye_rgb=ICY_BLUE_EYE,
        detect_eye=True,
        anchor_torso=False,
        shift_x=0,
    ):
        y0, y1 = ROW_BANDS[row_idx]
        scale_y = SCALE_Y_8COL if row_idx in (0, 5) else SCALE_Y_10COL
        frames = []
        for spec in col_specs:
            if isinstance(spec, tuple):
                ci = spec[0]
                lift_y = spec[1]
                wag = spec[2] if len(spec) > 2 else 0
            else:
                ci, lift_y, wag = spec, 0, 0
            x0, x1 = COL_BANDS[row_idx][ci]
            crop = clean_cell(im, x0, y0, x1, y1, anchor_torso=anchor_torso)
            grid = sample_subgrid(
                crop,
                pose=pose,
                scale_y=scale_y,
                flip=flip,
                eye_rgb=eye_rgb,
                detect_eye=detect_eye,
                lift_y=lift_y,
                shift_x=shift_x,
            )
            if wag != 0:
                grid = wag_sit_tail(grid, wag)
            frames.append(grid_to_rle_rows(grid))
        return frames

    # Build true 4-frame diagonal dog trot from Zelda's anchored blue-merle upper body (Row 0, col 2)
    wx0, wx1 = COL_BANDS[0][2]
    wy0, wy1 = ROW_BANDS[0]
    walk_crop = clean_cell(im, wx0, wy0, wx1, wy1, anchor_torso=True)
    walk_base = sample_subgrid(
        walk_crop,
        pose="walk",
        scale_y=SCALE_Y_8COL,
        flip=False,
        eye_rgb=ICY_BLUE_EYE,
        detect_eye=True,
    )

    # Sitting with happy tail wags between ear scratches!
    sit_seq = [
        (0, 0, 0),
        (0, 0, 1),
        (0, 0, 0),
        (0, 0, -1),
        (0, 0, 0),
        (0, 0, 1),
        (0, 0, 0),
        1, 2, 3, 4, 5, 6, 7, 8, 9,
        (0, 0, 0),
        (0, 0, -1),
        (0, 0, 0),
        (0, 0, 1),
    ]

    animations = {
        "walkRight": [grid_to_rle_rows(make_trot_grid(walk_base, p, flip=False, shift_x=0)) for p in range(4)],
        "walkRightHalf": [grid_to_rle_rows(make_trot_grid(walk_base, p, flip=False, shift_x=1)) for p in range(4)],
        "walkLeft": [grid_to_rle_rows(make_trot_grid(walk_base, p, flip=True, shift_x=0)) for p in range(4)],
        "walkLeftHalf": [grid_to_rle_rows(make_trot_grid(walk_base, p, flip=True, shift_x=1)) for p in range(4)],
        "sit": extract(1, sit_seq, "sit", flip=False, eye_rgb=ICY_BLUE_EYE, detect_eye=True),
        "drink": extract(2, list(range(10)), "drink", flip=False, detect_eye=False),
        "alert": extract(3, [0, 1, 1, 2, 3, 3, 2, 1], "alert", flip=False, detect_eye=False),
        "jump": extract(3, [0, (1, 1), (1, 1), 2], "alert", flip=False, detect_eye=False),
        "sniff": extract(3, [2, 3, 3, 3, 2, 3, 3], "sniff", flip=False, detect_eye=False),
        "sleep": extract(3, [6, 7, 8, 8, 7, 6], "sleep", flip=False, detect_eye=False),
        "belly": extract(4, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5], "belly", flip=False, detect_eye=False),
        "eat": extract(5, list(range(7)), "eat", flip=False, detect_eye=False),
    }

    palette = ["#e63946", "#a41d2a"]
    pal_idx = {BANDANA_MAIN: 0, BANDANA_SHADE: 1}

    def to_idx(c):
        if c is None:
            return -1
        if c not in pal_idx:
            pal_idx[c] = len(palette)
            palette.append(c)
        return pal_idx[c]

    encoded = {
        name: [[[[t, to_idx(fg), to_idx(bg)] for (t, fg, bg) in row] for row in frame] for frame in frames]
        for name, frames in animations.items()
    }

    ts = f"""// Auto-generated from assets/zelda-sprite.webp — Blue Merle Australian Shepherd animations
// Canvas: {CELL_COLS} cols x {CELL_ROWS} terminal rows ({SUB_W}x{SUB_H} sub-pixels via 2x2 Unicode quadrant blocks)
// Palette indices 0 (BANDANA_MAIN_IDX) and 1 (BANDANA_SHADE_IDX) are dynamically recolored at runtime.

export const CANVAS_WIDTH = {CELL_COLS};
export const CANVAS_ROWS = {CELL_ROWS};
export const BANDANA_MAIN_IDX = 0;
export const BANDANA_SHADE_IDX = 1;

export type ZeldaAction =
  | "walkRight"
  | "walkRightHalf"
  | "walkLeft"
  | "walkLeftHalf"
  | "sit"
  | "drink"
  | "alert"
  | "jump"
  | "sniff"
  | "sleep"
  | "belly"
  | "eat";

export const PALETTE: readonly string[] = {json.dumps(palette)};

// Each row is an array of [text, fgPaletteIdx (-1 = none), bgPaletteIdx (-1 = none)]
export type EncodedSegment = readonly [string, number, number];
export type EncodedFrame = readonly (readonly EncodedSegment[])[];

export const ANIMATIONS: Record<ZeldaAction, readonly EncodedFrame[]> = {json.dumps(encoded)};
"""
    OUT_TS.write_text(ts, encoding="utf-8")
    print(f"Wrote {OUT_TS} ({len(ts) // 1024} KB, {len(palette)} colors)")


if __name__ == "__main__":
    main()
