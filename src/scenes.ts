import type { RGBA } from "@opentui/core";
import type { EncodedSegment, ZeldaAction } from "./sprites-data";

export type ZeldaSceneKind = "ball" | "frisbee" | "flowers";

export interface PropCell {
  x: number;
  row: number;
  ch: string;
  fg: RGBA;
  bg?: RGBA;
}

export interface SceneFrame {
  action: ZeldaAction;
  x: number;
  caption: string;
  badge: string;
  props: PropCell[];
  done: boolean;
}

export interface SceneColors {
  tennisBall: RGBA;
  trail: RGBA;
  frisbeeA: RGBA;
  frisbeeB: RGBA;
  sparkle: RGBA;
  stem: RGBA;
  grass: RGBA;
  pink: RGBA;
  yellow: RGBA;
  lavender: RGBA;
  sky: RGBA;
}

export interface ComposedSegment {
  text: string;
  fg?: RGBA;
  bg?: RGBA;
}

/**
 * Merge Zelda's encoded sprite row (placed at offsetX) with any foreground scene props
 * into a single flat RLE row of exactly `width` terminal columns.
 */
export function composeRow(
  rowIdx: number,
  spriteRow: readonly EncodedSegment[] | undefined,
  offsetX: number,
  props: readonly PropCell[],
  width: number,
  resolveColor: (idx: number) => RGBA | undefined,
): ComposedSegment[] {
  const chars: string[] = Array.from({ length: width }, () => " ");
  const fgs: (RGBA | undefined)[] = Array.from({ length: width }, () => undefined);
  const bgs: (RGBA | undefined)[] = Array.from({ length: width }, () => undefined);

  // Paint Zelda's sprite segments starting at offsetX
  if (spriteRow) {
    let cursor = offsetX;
    for (const [text, fgIdx, bgIdx] of spriteRow) {
      const fg = resolveColor(fgIdx);
      const bg = resolveColor(bgIdx);
      for (const ch of text) {
        if (cursor >= 0 && cursor < width) {
          if (ch !== " " || bg !== undefined) {
            chars[cursor] = ch;
            fgs[cursor] = fg;
            bgs[cursor] = bg;
          }
        }
        cursor++;
      }
    }
  }

  // Paint scene props on top (tennis ball, frisbee, flowers, sparkles)
  for (const p of props) {
    if (p.row === rowIdx && p.x >= 0 && p.x < width) {
      chars[p.x] = p.ch;
      fgs[p.x] = p.fg;
      if (p.bg !== undefined) {
        bgs[p.x] = p.bg;
      }
    }
  }

  // Run-length encode adjacent cells with identical (fg, bg)
  const segments: ComposedSegment[] = [];
  for (let i = 0; i < width; i++) {
    const ch = chars[i]!;
    const fg = fgs[i];
    const bg = bgs[i];
    const prev = segments[segments.length - 1];
    if (prev && prev.fg === fg && prev.bg === bg) {
      prev.text += ch;
    } else {
      segments.push({ text: ch, fg, bg });
    }
  }
  return segments;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerpInt(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * clamp(t, 0, 1));
}

export const SCENE_TICK_MS = 110;

export function evaluateScene(kind: ZeldaSceneKind, tick: number, colors: SceneColors): SceneFrame {
  if (kind === "ball") return evalBallScene(tick, colors);
  if (kind === "frisbee") return evalFrisbeeScene(tick, colors);
  return evalFlowersScene(tick, colors);
}

// -----------------------------------------------------------------------------
// 1. Tennis Ball Fetch (/zelda ball | /zelda fetch)
// -----------------------------------------------------------------------------
const BALL_ARC_ROWS = [2, 1, 1, 2, 3, 5, 6, 4, 3, 4, 6, 5, 6, 6];

function evalBallScene(tick: number, c: SceneColors): SceneFrame {
  const props: PropCell[] = [];

  if (tick <= 13) {
    const bx = lerpInt(4, 34, tick / 13);
    const by = BALL_ARC_ROWS[tick] ?? 6;
    props.push({ x: bx, row: by, ch: "●", fg: c.tennisBall });
    if (tick >= 1 && tick <= 10) {
      const prevX = lerpInt(4, 34, (tick - 1) / 13);
      const prevY = BALL_ARC_ROWS[tick - 1] ?? 6;
      if (prevX !== bx || prevY !== by) {
        props.push({ x: prevX, row: prevY, ch: "·", fg: c.trail });
      }
    }
    return {
      action: tick < 8 ? "jump" : "walkRight",
      x: 1,
      caption: "Here comes the tennis ball!",
      badge: "● fetch",
      props,
      done: false,
    };
  }

  if (tick <= 27) {
    const t = (tick - 14) / 13;
    const zx = lerpInt(1, 14, t);
    const jiggleRow = tick === 14 ? 5 : 6;
    props.push({ x: 34, row: jiggleRow, ch: "●", fg: c.tennisBall });
    return {
      action: "walkRight",
      x: zx,
      caption: "Zelda sprints after the ball!",
      badge: "● chase",
      props,
      done: false,
    };
  }

  if (tick <= 32) {
    props.push({ x: 34, row: 5, ch: "●", fg: c.tennisBall });
    if (tick % 2 === 0) {
      props.push({ x: 32, row: 2, ch: "✦", fg: c.sparkle });
      props.push({ x: 35, row: 3, ch: "·", fg: c.sparkle });
    }
    return {
      action: "sniff",
      x: 14,
      caption: "Got it!! Good girl Zelda!",
      badge: "● catch!",
      props,
      done: false,
    };
  }

  if (tick <= 47) {
    const t = (tick - 33) / 14;
    const zx = lerpInt(14, 3, t);
    // Carry tennis ball in her mouth on the left snout!
    props.push({ x: zx + 1, row: 3, ch: "●", fg: c.tennisBall });
    return {
      action: "walkLeft",
      x: zx,
      caption: "Bringing the ball back to you!",
      badge: "● return",
      props,
      done: false,
    };
  }

  // Victory belly rub with the ball resting beside her
  props.push({ x: 3, row: 6, ch: "●", fg: c.tennisBall });
  if (tick % 2 === 0) {
    props.push({ x: 18, row: 1, ch: "♥", fg: c.pink });
  }
  return {
    action: "belly",
    x: 7,
    caption: "Dropped it! Ready to throw again ♥",
    badge: "● good!",
    props,
    done: tick >= 58,
  };
}

// -----------------------------------------------------------------------------
// 2. Frisbee Catch (/zelda frisbee)
// -----------------------------------------------------------------------------
function evalFrisbeeScene(tick: number, c: SceneColors): SceneFrame {
  const props: PropCell[] = [];
  const spinColor = tick % 2 === 0 ? c.frisbeeA : c.frisbeeB;
  const discChar = tick % 2 === 0 ? "═" : "━";

  if (tick <= 21) {
    const t = tick / 21;
    const fx = lerpInt(1, 29, t);
    const fy = tick < 6 ? 1 : tick < 15 ? 1 + (tick % 3 === 0 ? 1 : 0) : 2;
    props.push({ x: fx, row: fy, ch: discChar, fg: spinColor });
    props.push({ x: fx + 1, row: fy, ch: discChar, fg: c.frisbeeA });
    props.push({ x: fx + 2, row: fy, ch: discChar, fg: spinColor });
    if (fx > 2) {
      props.push({ x: fx - 2, row: fy, ch: "·", fg: c.trail });
    }
    const zx = lerpInt(0, 12, t);
    return {
      action: "walkRight",
      x: zx,
      caption: "Zelda tracks the frisbee!",
      badge: "═ zoom!",
      props,
      done: false,
    };
  }

  if (tick <= 32) {
    // Mid-air leap catch!
    const fx = 30;
    const fy = tick < 27 ? 2 : 3;
    props.push({ x: fx, row: fy, ch: "═", fg: c.frisbeeA });
    props.push({ x: fx + 1, row: fy, ch: "═", fg: c.frisbeeB });
    if (tick % 2 === 0) {
      props.push({ x: 28, row: 1, ch: "✦", fg: c.sparkle });
      props.push({ x: 33, row: 1, ch: "★", fg: c.sparkle });
    } else {
      props.push({ x: 29, row: 0, ch: "·", fg: c.sparkle });
      props.push({ x: 34, row: 2, ch: "✦", fg: c.sparkle });
    }
    return {
      action: "jump",
      x: 13,
      caption: "MID-AIR FRISBEE CATCH!! ★",
      badge: "★ catch!",
      props,
      done: false,
    };
  }

  if (tick <= 47) {
    const t = (tick - 33) / 14;
    const zx = lerpInt(13, 4, t);
    props.push({ x: zx, row: 3, ch: "═", fg: c.frisbeeA });
    props.push({ x: zx + 1, row: 3, ch: "═", fg: c.frisbeeB });
    return {
      action: "walkLeft",
      x: zx,
      caption: "Zelda prances back with it!",
      badge: "═ proud",
      props,
      done: false,
    };
  }

  props.push({ x: 2, row: 6, ch: "═", fg: c.frisbeeA });
  props.push({ x: 3, row: 6, ch: "═", fg: c.frisbeeB });
  props.push({ x: 4, row: 6, ch: "═", fg: c.frisbeeA });
  if (tick % 2 === 0) {
    props.push({ x: 21, row: 1, ch: "♥", fg: c.pink });
  }
  return {
    action: "belly",
    x: 7,
    caption: "10/10 Aussie frisbee catch ♥",
    badge: "★ 10/10",
    props,
    done: tick >= 58,
  };
}

// -----------------------------------------------------------------------------
// 3. Smelling Wildflowers (/zelda flowers | /zelda sniff)
// -----------------------------------------------------------------------------
function flowerPatchProps(tick: number, c: SceneColors, sway = true): PropCell[] {
  const shift = sway && tick % 8 >= 4 ? 1 : 0;
  return [
    // Green grass base & stems (cols 29..35, rows 5..6)
    { x: 29, row: 6, ch: "╽", fg: c.stem },
    { x: 30, row: 6, ch: "‚", fg: c.grass },
    { x: 31, row: 6, ch: "┃", fg: c.stem },
    { x: 32, row: 6, ch: "‚", fg: c.grass },
    { x: 33, row: 6, ch: "╽", fg: c.stem },
    { x: 34, row: 6, ch: "‚", fg: c.grass },
    { x: 35, row: 6, ch: "┃", fg: c.stem },
    { x: 31, row: 5, ch: "╿", fg: c.stem },
    { x: 35, row: 5, ch: "╿", fg: c.stem },
    // Colorful blossoms!
    { x: 29, row: 5, ch: "✿", fg: c.pink },
    { x: 31 + (shift ? 0 : 0), row: 4, ch: shift ? "❀" : "✿", fg: c.yellow },
    { x: 33, row: 5, ch: "❀", fg: c.lavender },
    { x: 35, row: 4, ch: shift ? "✿" : "❀", fg: c.sky },
  ];
}

function evalFlowersScene(tick: number, c: SceneColors): SceneFrame {
  const props = flowerPatchProps(tick, c, true);

  if (tick <= 14) {
    const zx = lerpInt(1, 9, tick / 14);
    return {
      action: "walkRight",
      x: zx,
      caption: "Zelda spots some wildflowers ✿",
      badge: "✿ stroll",
      props,
      done: false,
    };
  }

  if (tick <= 44) {
    // Floating scent wisps rising gently from the blossoms
    const phase = (tick - 15) % 6;
    if (phase < 4) {
      props.push({ x: 30, row: 3 - Math.floor(phase / 2), ch: "~", fg: c.pink });
    }
    if (phase >= 2) {
      props.push({ x: 33, row: 3 - Math.floor((phase - 2) / 2), ch: "·", fg: c.yellow });
    }
    return {
      action: "sniff",
      x: 9,
      caption: "*sniff sniff* smells like spring ✿",
      badge: "✿ sniff",
      props,
      done: false,
    };
  }

  if (tick <= 51) {
    // Cute sneeze hop with fluttering petals!
    const rise = tick - 45;
    props.push({ x: 28 - (rise % 3), row: clamp(3 - Math.floor(rise / 2), 0, 3), ch: "✿", fg: c.pink });
    props.push({ x: 32, row: clamp(2 - Math.floor(rise / 3), 0, 2), ch: "❀", fg: c.yellow });
    props.push({ x: 34, row: clamp(3 - Math.floor(rise / 2), 1, 3), ch: "·", fg: c.lavender });
    return {
      action: "jump",
      x: 8,
      caption: "*achoo!* Petals everywhere! ✿",
      badge: "✿ achoo!",
      props,
      done: false,
    };
  }

  if (tick % 4 < 2) {
    props.push({ x: 30, row: 2, ch: "♥", fg: c.pink });
  }
  return {
    action: "sit",
    x: 8,
    caption: "Zelda loves the wildflowers ♥",
    badge: "✿ happy",
    props,
    done: tick >= 64,
  };
}
