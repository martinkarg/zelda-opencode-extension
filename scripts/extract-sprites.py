#!/usr/bin/env python3
"""Slice and chroma-key assets/zelda-sprite.webp into src/sprites-data.ts."""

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

CANVAS_W = 36
CANVAS_H = 24  # 12 terminal rows via Unicode half-blocks
SCALE = 34.0 / 164.0
ICY_BLUE_EYE = "#68e8ff"
WARM_BROWN_EYE = "#d88430"


def is_green_bg(r: int, g: int, b: int) -> bool:
    if g > 95 and g > r * 1.22 and g > b * 1.22:
        return True
    if g > 65 and (g - r) > 26 and (g - b) > 26:
        return True
    return False


def clean_cell(im: Image.Image, x0: int, y0: int, x1: int, y1: int) -> Image.Image:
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
    if bb:
        crop = crop.crop(bb)
    return crop


def find_eye_point(crop: Image.Image, enabled: bool = True):
    if not enabled:
        return None
    w, h = crop.size
    px = crop.load()
    best = None
    best_score = 0.0
    for y in range(int(h * 0.08), int(h * 0.28)):
        for x in range(int(w * 0.65), int(w * 0.90)):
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


def quantize_rgb(r: int, g: int, b: int):
    return (
        (min(255, max(0, r)) >> 3) << 3,
        (min(255, max(0, g)) >> 3) << 3,
        (min(255, max(0, b)) >> 3) << 3,
    )


def downsample_to_canvas(crop: Image.Image, flip: bool = False, eye_color=None, detect_eye: bool = True):
    eye_pt = find_eye_point(crop, enabled=detect_eye) if eye_color else None
    if flip:
        if eye_pt:
            eye_pt = (crop.size[0] - 1 - eye_pt[0], eye_pt[1])
        crop = crop.transpose(Image.FLIP_LEFT_RIGHT)

    sw, sh = crop.size
    tw = max(1, min(CANVAS_W, round(sw * SCALE)))
    th = max(1, min(CANVAS_H, round(sh * SCALE)))

    spx = crop.load()
    grid = [[None for _ in range(CANVAS_W)] for _ in range(CANVAS_H)]

    ox = (CANVAS_W - tw) // 2
    oy = CANVAS_H - th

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

            if len(red_bark) >= 2:
                r = min(255, sum(c[0] for c in red_bark) // len(red_bark) + 20)
                g = sum(c[1] for c in red_bark) // len(red_bark)
                b = sum(c[2] for c in red_bark) // len(red_bark)
                r, g, b = quantize_rgb(r, g, b)
                grid[oy + ty][ox + tx] = f"#{r:02x}{g:02x}{b:02x}"
                continue

            if len(opaque) / max(1, total) < 0.34:
                continue

            if eye_cell == (tx, ty) and eye_color:
                grid[oy + ty][ox + tx] = eye_color
                continue

            r = sum(c[0] for c in opaque) // len(opaque)
            g = sum(c[1] for c in opaque) // len(opaque)
            b = sum(c[2] for c in opaque) // len(opaque)

            if (r + g + b) / 3 < 75:
                r = int(r * 0.85)
                g = int(g * 0.88)
                b = int(b * 0.94)
            r, g, b = quantize_rgb(r, g, b)
            grid[oy + ty][ox + tx] = f"#{r:02x}{g:02x}{b:02x}"
    return grid


def grid_to_rle_rows(grid):
    rows = []
    for y in range(0, CANVAS_H, 2):
        segs = []
        for x in range(CANVAS_W):
            top = grid[y][x]
            bot = grid[y + 1][x]
            if not top and not bot:
                ch, fg, bg = " ", None, None
            elif top and not bot:
                ch, fg, bg = "▀", top, None
            elif not top and bot:
                ch, fg, bg = "▄", bot, None
            elif top == bot:
                ch, fg, bg = "█", top, None
            else:
                ch, fg, bg = "▀", top, bot
            if segs and segs[-1][1] == fg and segs[-1][2] == bg:
                segs[-1][0] += ch
            else:
                segs.append([ch, fg, bg])
        while segs and segs[-1][1] is None and segs[-1][2] is None:
            segs.pop()
        rows.append(segs)
    return rows


def main() -> None:
    im = Image.open(SRC).convert("RGB")

    def extract(row_idx, col_indices, flip=False, eye_color=ICY_BLUE_EYE, detect_eye=True):
        y0, y1 = ROW_BANDS[row_idx]
        frames = []
        for ci in col_indices:
            x0, x1 = COL_BANDS[row_idx][ci]
            crop = clean_cell(im, x0, y0, x1, y1)
            grid = downsample_to_canvas(crop, flip=flip, eye_color=eye_color, detect_eye=detect_eye)
            frames.append(grid_to_rle_rows(grid))
        return frames

    animations = {
        "walkRight": extract(0, list(range(8)), flip=False, eye_color=ICY_BLUE_EYE, detect_eye=True),
        "walkLeft": extract(0, list(range(8)), flip=True, eye_color=WARM_BROWN_EYE, detect_eye=True),
        "sit": extract(1, [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0], flip=False, eye_color=ICY_BLUE_EYE, detect_eye=True),
        "drink": extract(2, list(range(10)), flip=False, detect_eye=False),
        "alert": extract(3, [0, 1, 1, 2, 3, 3, 2, 1], flip=False, detect_eye=False),
        "sleep": extract(3, [5, 6, 7, 8, 9, 8, 7, 6], flip=False, detect_eye=False),
        "belly": extract(4, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5], flip=False, detect_eye=False),
        "eat": extract(5, list(range(7)), flip=False, detect_eye=False),
    }

    palette = []
    pal_idx = {}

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
// Canvas: {CANVAS_W}x{CANVAS_H} pixels ({CANVAS_W} cols x {CANVAS_H // 2} terminal rows via Unicode half-blocks)

export const CANVAS_WIDTH = {CANVAS_W};
export const CANVAS_ROWS = {CANVAS_H // 2};

export type ZeldaAction =
  | "walkRight"
  | "walkLeft"
  | "sit"
  | "drink"
  | "alert"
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
