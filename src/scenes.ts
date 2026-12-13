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
  /** Horizontal position in half-column sub-pixels (0..38 for 18-col sprite in 37-col sidebar). */
  xSub: number;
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

  for (const p of props) {
    if (p.row === rowIdx && p.x >= 0 && p.x < width) {
      chars[p.x] = p.ch;
      fgs[p.x] = p.fg;
      if (p.bg !== undefined) {
        bgs[p.x] = p.bg;
      }
    }
  }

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

export const SCENE_TICK_MS = 100;

export function evaluateScene(kind: ZeldaSceneKind, tick: number, colors: SceneColors): SceneFrame {
  if (kind === "ball") return evalBallScene(tick, colors);
  if (kind === "frisbee") return evalFrisbeeScene(tick, colors);
  return evalFlowersScene(tick, colors);
}

// Canvas has 6 terminal rows (0..5), ground = row 5, xSub = 0..38 (col 0..19)
const BALL_ARC_ROWS = [2, 1, 0, 1, 2, 4, 5, 3, 2, 3, 5, 4, 5, 5];

function evalBallScene(tick: number, c: SceneColors): SceneFrame {
  const props: PropCell[] = [];

  if (tick <= 13) {
    const bx = lerpInt(4, 34, tick / 13);
    const by = BALL_ARC_ROWS[tick] ?? 5;
    props.push({ x: bx, row: by, ch: "●", fg: c.tennisBall });
    if (tick >= 1 && tick <= 10) {
      const prevX = lerpInt(4, 34, (tick - 1) / 13);
      const prevY = BALL_ARC_ROWS[tick - 1] ?? 5;
      if (prevX !== bx || prevY !== by) {
        props.push({ x: prevX, row: prevY, ch: "·", fg: c.trail });
      }
    }
    return {
      action: tick < 8 ? "jump" : "walkRight",
      xSub: 2,
      caption: "Here comes the tennis ball!",
      badge: "● fetch",
      props,
      done: false,
    };
  }

  if (tick <= 31) {
    const xSub = lerpInt(2, 34, (tick - 14) / 17);
    const jiggleRow = tick === 14 ? 4 : 5;
    props.push({ x: 34, row: jiggleRow, ch: "●", fg: c.tennisBall });
    return {
      action: "walkRight",
      xSub,
      caption: "Zelda sprints after the ball!",
      badge: "● chase",
      props,
      done: false,
    };
  }

  if (tick <= 36) {
    props.push({ x: 34, row: 4, ch: "●", fg: c.tennisBall });
    if (tick % 2 === 0) {
      props.push({ x: 32, row: 1, ch: "✦", fg: c.sparkle });
      props.push({ x: 35, row: 2, ch: "·", fg: c.sparkle });
    }
    return {
      action: "sniff",
      xSub: 34,
      caption: "Got it!! Good girl Zelda!",
      badge: "● catch!",
      props,
      done: false,
    };
  }

  if (tick <= 54) {
    const xSub = lerpInt(34, 8, (tick - 37) / 17);
    const col = Math.floor(xSub / 2);
    props.push({ x: col, row: 2, ch: "●", fg: c.tennisBall });
    return {
      action: "walkLeft",
      xSub,
      caption: "Bringing the ball back to you!",
      badge: "● return",
      props,
      done: false,
    };
  }

  props.push({ x: 6, row: 5, ch: "●", fg: c.tennisBall });
  if (tick <= 78) {
    const p = (tick - 55) % 8;
    if (p < 5) props.push({ x: 20, row: p < 3 ? 1 : 0, ch: "♥", fg: c.pink });
    if (p >= 3) props.push({ x: 14, row: p < 6 ? 1 : 0, ch: "♡", fg: c.pink });
    return {
      action: "belly",
      xSub: 18,
      caption: "Dropped it! Good girl Zelda ♥",
      badge: "● good!",
      props,
      done: false,
    };
  }

  if (tick % 6 < 3) {
    props.push({ x: 21, row: 0, ch: "♥", fg: c.pink });
  }
  return {
    action: "sit",
    xSub: 18,
    caption: "Waiting for another throw! ●",
    badge: "● again?",
    props,
    done: tick >= 102,
  };
}

function evalFrisbeeScene(tick: number, c: SceneColors): SceneFrame {
  const props: PropCell[] = [];
  const spinColor = tick % 2 === 0 ? c.frisbeeA : c.frisbeeB;
  const discChar = tick % 2 === 0 ? "═" : "━";

  if (tick <= 23) {
    const t = tick / 23;
    const fx = lerpInt(1, 30, t);
    const fy = tick < 7 ? 0 : tick < 17 ? (tick % 4 === 0 ? 1 : 0) : 1;
    props.push({ x: fx, row: fy, ch: discChar, fg: spinColor });
    props.push({ x: fx + 1, row: fy, ch: discChar, fg: c.frisbeeA });
    props.push({ x: fx + 2, row: fy, ch: discChar, fg: spinColor });
    if (fx > 2) {
      props.push({ x: fx - 2, row: fy, ch: "·", fg: c.trail });
    }
    const xSub = lerpInt(0, 30, t);
    return {
      action: "walkRight",
      xSub,
      caption: "Zelda tracks the frisbee!",
      badge: "═ zoom!",
      props,
      done: false,
    };
  }

  if (tick <= 34) {
    const fx = 31;
    const fy = tick < 29 ? 1 : 2;
    props.push({ x: fx, row: fy, ch: "═", fg: c.frisbeeA });
    props.push({ x: fx + 1, row: fy, ch: "═", fg: c.frisbeeB });
    if (tick % 2 === 0) {
      props.push({ x: 29, row: 0, ch: "✦", fg: c.sparkle });
      props.push({ x: 34, row: 0, ch: "★", fg: c.sparkle });
    } else {
      props.push({ x: 30, row: 0, ch: "·", fg: c.sparkle });
      props.push({ x: 35, row: 1, ch: "✦", fg: c.sparkle });
    }
    return {
      action: "jump",
      xSub: 32,
      caption: "MID-AIR FRISBEE CATCH!! ★",
      badge: "★ catch!",
      props,
      done: false,
    };
  }

  if (tick <= 52) {
    const xSub = lerpInt(32, 10, (tick - 35) / 17);
    const col = Math.floor(xSub / 2);
    props.push({ x: Math.max(0, col - 1), row: 2, ch: "═", fg: c.frisbeeA });
    props.push({ x: col, row: 2, ch: "═", fg: c.frisbeeB });
    return {
      action: "walkLeft",
      xSub,
      caption: "Zelda prances back with it!",
      badge: "═ proud",
      props,
      done: false,
    };
  }

  props.push({ x: 4, row: 5, ch: "═", fg: c.frisbeeA });
  props.push({ x: 5, row: 5, ch: "═", fg: c.frisbeeB });
  props.push({ x: 6, row: 5, ch: "═", fg: c.frisbeeA });
  if (tick <= 76) {
    const p = (tick - 53) % 8;
    if (p < 5) props.push({ x: 22, row: p < 3 ? 1 : 0, ch: "♥", fg: c.pink });
    if (p >= 3) props.push({ x: 15, row: p < 6 ? 1 : 0, ch: "★", fg: c.sparkle });
    return {
      action: "belly",
      xSub: 18,
      caption: "10/10 Aussie frisbee catch ♥",
      badge: "★ 10/10",
      props,
      done: false,
    };
  }

  if (tick % 6 < 3) {
    props.push({ x: 22, row: 0, ch: "♥", fg: c.pink });
  }
  return {
    action: "sit",
    xSub: 18,
    caption: "Throw the frisbee again? ═",
    badge: "═ again?",
    props,
    done: tick >= 100,
  };
}

function flowerPatchProps(tick: number, c: SceneColors): PropCell[] {
  const shift = tick % 8 >= 4;
  return [
    { x: 29, row: 5, ch: "╽", fg: c.stem },
    { x: 30, row: 5, ch: "‚", fg: c.grass },
    { x: 31, row: 5, ch: "┃", fg: c.stem },
    { x: 32, row: 5, ch: "‚", fg: c.grass },
    { x: 33, row: 5, ch: "╽", fg: c.stem },
    { x: 34, row: 5, ch: "‚", fg: c.grass },
    { x: 35, row: 5, ch: "┃", fg: c.stem },
    { x: 31, row: 4, ch: "╿", fg: c.stem },
    { x: 35, row: 4, ch: "╿", fg: c.stem },
    { x: 29, row: 4, ch: "✿", fg: c.pink },
    { x: 31, row: 3, ch: shift ? "❀" : "✿", fg: c.yellow },
    { x: 33, row: 4, ch: "❀", fg: c.lavender },
    { x: 35, row: 3, ch: shift ? "✿" : "❀", fg: c.sky },
  ];
}

function evalFlowersScene(tick: number, c: SceneColors): SceneFrame {
  const props = flowerPatchProps(tick, c);

  if (tick <= 18) {
    const xSub = lerpInt(2, 24, tick / 18);
    return {
      action: "walkRight",
      xSub,
      caption: "Zelda spots some wildflowers ✿",
      badge: "✿ stroll",
      props,
      done: false,
    };
  }

  if (tick <= 46) {
    const phase = (tick - 19) % 6;
    if (phase < 4) {
      props.push({ x: 30, row: clamp(2 - Math.floor(phase / 2), 0, 2), ch: "~", fg: c.pink });
    }
    if (phase >= 2) {
      props.push({ x: 33, row: clamp(2 - Math.floor((phase - 2) / 2), 0, 2), ch: "·", fg: c.yellow });
    }
    return {
      action: "sniff",
      xSub: 24,
      caption: "*sniff sniff* smells like spring ✿",
      badge: "✿ sniff",
      props,
      done: false,
    };
  }

  if (tick <= 53) {
    const rise = tick - 47;
    props.push({ x: 28 - (rise % 3), row: clamp(2 - Math.floor(rise / 2), 0, 2), ch: "✿", fg: c.pink });
    props.push({ x: 32, row: clamp(1 - Math.floor(rise / 3), 0, 1), ch: "❀", fg: c.yellow });
    props.push({ x: 34, row: clamp(2 - Math.floor(rise / 2), 0, 2), ch: "·", fg: c.lavender });
    return {
      action: "jump",
      xSub: 22,
      caption: "*achoo!* Petals everywhere! ✿",
      badge: "✿ achoo!",
      props,
      done: false,
    };
  }

  const p = (tick - 54) % 8;
  if (p < 5) {
    props.push({ x: 28, row: p < 3 ? 1 : 0, ch: "♥", fg: c.pink });
  }
  return {
    action: "sit",
    xSub: 22,
    caption: "Zelda loves the wildflowers ♥",
    badge: "✿ happy",
    props,
    done: tick >= 92,
  };
}
