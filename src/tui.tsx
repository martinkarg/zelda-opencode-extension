/** @jsxImportSource @opentui/solid */
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { Plugin } from "@opencode/plugin/tui";
import type { Context } from "@opencode/plugin/tui/context";
import { RGBA, TextAttributes } from "@opentui/core";
import { ANIMATIONS, BANDANA_MAIN_IDX, BANDANA_SHADE_IDX, CANVAS_ROWS, CANVAS_WIDTH, PALETTE } from "./sprites-data";
import type { EncodedFrame, ZeldaAction } from "./sprites-data";
import { SCENE_TICK_MS, composeRow, evaluateScene } from "./scenes";
import type { PropCell, SceneColors, SceneFrame, ZeldaSceneKind } from "./scenes";

const SIDEBAR_WIDTH = 37;
const MAX_WALK_SUB_X = Math.max(0, (SIDEBAR_WIDTH - CANVAS_WIDTH) * 2);
const CENTER_SUB_X = Math.floor(MAX_WALK_SUB_X / 2) & ~1;

const PALETTE_RGBA: readonly RGBA[] = PALETTE.map((hex) => {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return RGBA.fromValues(r, g, b, 1);
});

const colorCache = new Map<string, RGBA>();
function hexToRgba(hex: string): RGBA {
  let cached = colorCache.get(hex);
  if (!cached) {
    const clean = hex.startsWith("#") ? hex.slice(1) : hex;
    cached = RGBA.fromValues(
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
      1,
    );
    colorCache.set(hex, cached);
  }
  return cached;
}

const SCENE_COLORS: SceneColors = {
  tennisBall: hexToRgba("#c8ff2e"),
  trail: hexToRgba("#94a3b8"),
  frisbeeA: hexToRgba("#ff5e7e"),
  frisbeeB: hexToRgba("#68e8ff"),
  sparkle: hexToRgba("#ffd644"),
  stem: hexToRgba("#34d399"),
  grass: hexToRgba("#16a34a"),
  pink: hexToRgba("#ff7eb6"),
  yellow: hexToRgba("#ffd644"),
  lavender: hexToRgba("#c084fc"),
  sky: hexToRgba("#68e8ff"),
};

export type BandanaColorName =
  | "red"
  | "emerald"
  | "gold"
  | "blue"
  | "purple"
  | "pink"
  | "orange"
  | "teal";

export type BandanaMode = "auto" | "off" | BandanaColorName;

interface BandanaPalette {
  name: BandanaColorName;
  main: RGBA;
  shade: RGBA;
}

const BANDANA_COLORS: readonly BandanaPalette[] = [
  { name: "red", main: hexToRgba("#e63946"), shade: hexToRgba("#a41d2a") },
  { name: "emerald", main: hexToRgba("#22b573"), shade: hexToRgba("#14754a") },
  { name: "gold", main: hexToRgba("#f5c542"), shade: hexToRgba("#b88912") },
  { name: "blue", main: hexToRgba("#3b82f6"), shade: hexToRgba("#1e4fb8") },
  { name: "purple", main: hexToRgba("#a855f7"), shade: hexToRgba("#6b21a8") },
  { name: "pink", main: hexToRgba("#f472b6"), shade: hexToRgba("#be347c") },
  { name: "orange", main: hexToRgba("#f97316"), shade: hexToRgba("#b84508") },
  { name: "teal", main: hexToRgba("#14b8a6"), shade: hexToRgba("#0d7a6e") },
];

const BANDANA_OFF = {
  main: hexToRgba("#edf2f8"),
  shade: hexToRgba("#c8d2e0"),
};

function isBandanaColorName(value: string): value is BandanaColorName {
  return BANDANA_COLORS.some((c) => c.name === value);
}

const FRAME_MS: Record<ZeldaAction, number> = {
  walkRight: 180,
  walkLeft: 180,
  sit: 280,
  drink: 170,
  alert: 170,
  jump: 140,
  sniff: 210,
  sleep: 950,
  belly: 160,
  eat: 170,
};

const BELLY_LINES = [
  "Belly rub mode activated! ♥",
  "Zelda rolls over & wiggles paws ♥",
  "Maximum Aussie scritches! ♥",
  "Good girl, Zelda! ♥",
];

const EAT_LINES = [
  "Cronch cronch! Treat time ♥",
  "Zelda loves her kibble!",
  "Happy snack zoomies incoming!",
];

const DRINK_LINES = [
  "Slurp slurp... staying hydrated!",
  "Zelda takes a water break",
];

const PLAY_LINES = [
  "Arf! Zelda does a play bow!",
  "Zelda wants to play fetch!",
];

const WORK_LINES = [
  "Zelda is patrolling the repo...",
  "Zelda is herding tokens...",
  "Zelda is sniffing out bugs...",
];

const IDLE_ROAM: readonly ZeldaAction[] = ["sit", "sit", "drink", "walkRight", "walkLeft", "sit"];

function centerLine(text: string, width = SIDEBAR_WIDTH): string {
  if (text.length >= width) return text.slice(0, width);
  const left = Math.floor((width - text.length) / 2);
  return " ".repeat(left) + text;
}

function pick<T>(arr: readonly T[], index: number): T {
  return arr[Math.abs(index) % arr.length]!;
}

interface ActiveScene {
  kind: ZeldaSceneKind;
  tick: number;
}

interface ZeldaController {
  actionOverride: () => ZeldaAction | undefined;
  captionOverride: () => string | undefined;
  activeScene: () => ActiveScene | undefined;
  napping: () => boolean;
  pets: () => number;
  treats: () => number;
  fetches: () => number;
  bandana: () => { main: RGBA; shade: RGBA; label: string };
  setBandanaMode: (mode: BandanaMode) => void;
  cycleBandana: () => string;
  startScene: (kind: ZeldaSceneKind) => void;
  bellyRub: () => void;
  eat: () => void;
  drink: () => void;
  play: () => void;
  toggleNap: (force?: boolean) => void;
  wake: () => void;
  celebrate: (caption?: string) => void;
}

interface ZeldaWidgetProps {
  context: Context;
  sessionID: string;
  controller: ZeldaController;
  sleepAfterMs: number;
}

function ZeldaWidget(props: ZeldaWidgetProps): JSX.Element {
  // eslint-disable-next-line solid/reactivity
  const context = props.context;
  // eslint-disable-next-line solid/reactivity
  const sessionID = props.sessionID;
  // eslint-disable-next-line solid/reactivity
  const controller = props.controller;
  // eslint-disable-next-line solid/reactivity
  const sleepAfterMs = props.sleepAfterMs;

  const { data } = context;

  const [hovered, setHovered] = createSignal(false);
  const [hoveredBtn, setHoveredBtn] = createSignal<string | undefined>(undefined);
  const [frameIndex, setFrameIndex] = createSignal(0);
  const [walkDir, setWalkDir] = createSignal<"walkRight" | "walkLeft">("walkRight");
  const [walkSubX, setWalkSubX] = createSignal(CENTER_SUB_X);
  const [idleIdx, setIdleIdx] = createSignal(0);
  const [workLineIdx, setWorkLineIdx] = createSignal(0);
  const [lastActiveAt, setLastActiveAt] = createSignal(Date.now());
  const [now, setNow] = createSignal(Date.now());
  const [permTick, setPermTick] = createSignal(0);
  const [ambientStep, setAmbientStep] = createSignal(0);
  const [heartBurst, setHeartBurst] = createSignal<{ step: number; xOff: number; char: string } | undefined>(
    undefined,
  );

  const touchActivity = () => setLastActiveAt(Date.now());

  const isRunning = createMemo(() => data.session.status(sessionID) === "running");
  const hasPermission = createMemo(() => {
    permTick();
    return (data.session.permission.list(sessionID)?.length ?? 0) > 0;
  });

  // Celebrate when an agent turn completes
  let wasRunning = isRunning();
  createEffect(() => {
    const running = isRunning();
    if (running) {
      touchActivity();
      if (!wasRunning) {
        setWorkLineIdx((i) => i + 1);
      }
    } else if (wasRunning) {
      touchActivity();
      controller.celebrate("Done! Belly rubs earned ♥");
    }
    wasRunning = running;
  });

  const offPermAsked = data.on("permission.asked", (event) => {
    if (event.data.sessionID === sessionID) {
      touchActivity();
      setPermTick((t) => t + 1);
    }
  });
  const offIdle = data.on("session.idle", (event) => {
    if (event.data.sessionID === sessionID) {
      touchActivity();
      setPermTick((t) => t + 1);
    }
  });
  const offStep = data.on("session.step.ended", (event) => {
    if (event.data.sessionID === sessionID) {
      touchActivity();
      setPermTick((t) => t + 1);
    }
  });

  const roamTimer = setInterval(() => {
    setIdleIdx((i) => (i + 1) % IDLE_ROAM.length);
  }, 14_000);

  const sleepCheck = setInterval(() => setNow(Date.now()), 10_000);

  // Ambient floating hearts (randomly every ~10-20s when awake) and sleepy zzz drifts
  const ambientTimer = setInterval(() => {
    setAmbientStep((s) => s + 1);
    setHeartBurst((prev) => {
      if (prev) {
        return prev.step >= 4 ? undefined : { ...prev, step: prev.step + 1 };
      }
      // ~4% chance per 380ms tick (~once every 10s on average) to pop up a cute random heart!
      if (Math.random() < 0.04) {
        return {
          step: 0,
          xOff: 6 + Math.floor(Math.random() * 8),
          char: Math.random() < 0.7 ? "♥" : "♡",
        };
      }
      return undefined;
    });
  }, 380);

  onCleanup(() => {
    offPermAsked();
    offIdle();
    offStep();
    clearInterval(roamTimer);
    clearInterval(sleepCheck);
    clearInterval(ambientTimer);
  });

  const sceneFrame = createMemo<SceneFrame | undefined>(() => {
    if (hasPermission()) return undefined;
    const sc = controller.activeScene();
    if (!sc) return undefined;
    return evaluateScene(sc.kind, sc.tick, SCENE_COLORS);
  });

  const action = createMemo<ZeldaAction>(() => {
    if (hasPermission()) return "alert";
    const sf = sceneFrame();
    if (sf) return sf.action;
    const override = controller.actionOverride();
    if (override) return override;
    if (isRunning()) return walkDir();
    if (controller.napping()) return "sleep";
    if (sleepAfterMs > 0 && now() - lastActiveAt() >= sleepAfterMs) return "sleep";
    return IDLE_ROAM[idleIdx()] ?? "sit";
  });

  createEffect(() => {
    const current = action();
    const inScene = sceneFrame() !== undefined;
    setFrameIndex(0);
    const frames = ANIMATIONS[current];
    const timer = setInterval(
      () => {
        setFrameIndex((f) => (f + 1) % frames.length);
        // Move cleanly 1 whole column (2 sub-pixels) per stride beat so body quadrant glyphs never shimmer!
        if (!inScene && (current === "walkRight" || current === "walkLeft") && MAX_WALK_SUB_X > 0) {
          setWalkSubX((x) => {
            if (current === "walkRight") {
              if (x >= MAX_WALK_SUB_X) {
                setWalkDir("walkLeft");
                return Math.max(0, MAX_WALK_SUB_X - 2);
              }
              return Math.min(MAX_WALK_SUB_X, x + 2);
            }
            if (x <= 0) {
              setWalkDir("walkRight");
              return Math.min(MAX_WALK_SUB_X, 2);
            }
            return Math.max(0, x - 2);
          });
        }
      },
      inScene && (current === "walkRight" || current === "walkLeft") ? 130 : FRAME_MS[current],
    );
    onCleanup(() => clearInterval(timer));
  });

  const zeldaSubX = createMemo(() => {
    const sf = sceneFrame();
    if (sf) return Math.max(0, Math.min(MAX_WALK_SUB_X, sf.xSub));
    const current = action();
    return current === "walkRight" || current === "walkLeft" ? walkSubX() : CENTER_SUB_X;
  });

  const zeldaOffsetX = createMemo(() => Math.floor(zeldaSubX() / 2));

  const currentFrame = createMemo<EncodedFrame>(() => {
    const frames = ANIMATIONS[action()];
    return frames[frameIndex() % frames.length] ?? frames[0]!;
  });

  const headerRight = createMemo(() => {
    if (hasPermission()) return "! arf";
    const sf = sceneFrame();
    if (sf) return sf.badge;
    const act = action();
    const pets = controller.pets();
    if (act === "sleep") return "zzz";
    if (act === "walkRight" || act === "walkLeft") return isRunning() ? "patrol" : "trotting";
    if (act === "eat") return "cronch";
    if (act === "drink") return "slurp";
    if (act === "belly") return `♥ ${pets || 1}`;
    return pets > 0 ? `♥ ${pets}` : "aussie";
  });

  const headerGap = createMemo(() => {
    const left = "Zelda";
    const right = headerRight();
    return " ".repeat(Math.max(1, SIDEBAR_WIDTH - left.length - right.length));
  });

  const handleClick = () => {
    touchActivity();
    if (controller.napping()) controller.wake();
    controller.bellyRub();
  };

  const btnHoverBg = hexToRgba("#334155");
  const btnBaseBg = hexToRgba("#1e2430");

  interface MiniBtn {
    id: string;
    label: string;
    hint: string;
    color: () => RGBA;
    onClick: () => void;
  }

  const miniButtons: readonly MiniBtn[] = [
    { id: "pet", label: " ♥ ", hint: "Belly rubs ♥", color: () => SCENE_COLORS.pink, onClick: handleClick },
    {
      id: "ball",
      label: " ● ",
      hint: "Throw tennis ball ●",
      color: () => SCENE_COLORS.tennisBall,
      onClick: () => {
        touchActivity();
        controller.startScene("ball");
      },
    },
    {
      id: "frisbee",
      label: " ═ ",
      hint: "Throw frisbee ═",
      color: () => SCENE_COLORS.frisbeeA,
      onClick: () => {
        touchActivity();
        controller.startScene("frisbee");
      },
    },
    {
      id: "flowers",
      label: " ✿ ",
      hint: "Smell wildflowers ✿",
      color: () => SCENE_COLORS.yellow,
      onClick: () => {
        touchActivity();
        controller.startScene("flowers");
      },
    },
    {
      id: "eat",
      label: " eat ",
      hint: "Feed kibble treat",
      color: () => hexToRgba("#e08e4c"),
      onClick: () => {
        touchActivity();
        controller.eat();
      },
    },
    {
      id: "sip",
      label: " sip ",
      hint: "Water bowl break",
      color: () => SCENE_COLORS.sky,
      onClick: () => {
        touchActivity();
        controller.drink();
      },
    },
    {
      id: "nap",
      label: " zzz ",
      hint: "Toggle nap mode",
      color: () => SCENE_COLORS.lavender,
      onClick: () => {
        touchActivity();
        controller.toggleNap();
      },
    },
    {
      id: "bandana",
      label: " ◈ ",
      hint: "Change bandana color",
      color: () => controller.bandana().main,
      onClick: () => {
        touchActivity();
        controller.cycleBandana();
      },
    },
  ];

  const caption = createMemo(() => {
    const btnId = hoveredBtn();
    if (btnId) {
      const btn = miniButtons.find((b) => b.id === btnId);
      if (btn) return btn.hint;
    }
    if (hasPermission()) return "Arf! Zelda wants your attention!";
    const sf = sceneFrame();
    if (sf) return sf.caption;
    const custom = controller.captionOverride();
    if (custom) return custom;
    const act = action();
    if (act === "walkRight" || act === "walkLeft") {
      return isRunning() ? pick(WORK_LINES, workLineIdx()) : "Zelda is trotting around";
    }
    if (act === "sleep") return hovered() ? "Click to wake for belly rubs ♥" : "Zelda is napping... zzz";
    if (act === "drink") return "Zelda takes a water break";
    if (act === "eat") return "Cronch cronch! Treat time ♥";
    if (act === "belly") return "Belly rub mode! ♥";
    if (act === "alert") return "Arf! Play bow!";
    return hovered() ? "Click for belly rubs ♥" : "Blue Merle · /zelda";
  });

  const accentColor = () => {
    if (hasPermission()) return hexToRgba("#ffd644");
    const sc = controller.activeScene();
    if (sc?.kind === "ball") return SCENE_COLORS.tennisBall;
    if (sc?.kind === "frisbee") return SCENE_COLORS.frisbeeA;
    if (sc?.kind === "flowers") return SCENE_COLORS.pink;
    const act = action();
    if (act === "belly") return hexToRgba("#ff789e");
    if (act === "walkRight" || act === "walkLeft") return hexToRgba("#68e8ff");
    if (act === "eat") return hexToRgba("#e08e4c");
    if (act === "drink") return hexToRgba("#68c4ff");
    if (act === "sleep") return hexToRgba("#94b8ff");
    return context.theme.text.muted;
  };

  const resolveColor = (idx: number): RGBA | undefined => {
    if (idx < 0) return undefined;
    if (idx === BANDANA_MAIN_IDX) return controller.bandana().main;
    if (idx === BANDANA_SHADE_IDX) return controller.bandana().shade;
    return PALETTE_RGBA[idx];
  };

  const rowIndices = Array.from({ length: CANVAS_ROWS }, (_, i) => i);

  const ambientProps = createMemo<PropCell[]>(() => {
    const sf = sceneFrame();
    if (sf) return sf.props;
    const act = action();
    const ox = zeldaOffsetX();
    const out: PropCell[] = [];

    if (act === "sleep") {
      // Gentle rising dreamy z / Z bubbles above Zelda's snoozing head
      const phase = ambientStep() % 8;
      if (phase < 6) {
        const row = phase < 2 ? 2 : phase < 4 ? 1 : 0;
        const ch = phase < 3 ? "z" : "Z";
        out.push({ x: ox + 13 + Math.floor(phase / 2), row, ch, fg: SCENE_COLORS.sky });
      }
      return out;
    }

    if (act === "belly") {
      // Happy floating hearts during belly rubs!
      const p = ambientStep() % 6;
      out.push({ x: ox + 11, row: p < 3 ? 1 : 0, ch: "♥", fg: SCENE_COLORS.pink });
      if (p >= 2) {
        out.push({ x: ox + 5, row: p < 4 ? 1 : 0, ch: "♡", fg: SCENE_COLORS.pink });
      }
      return out;
    }

    const burst = heartBurst();
    if (burst && !hasPermission()) {
      const row = burst.step < 2 ? 1 : 0;
      out.push({ x: ox + burst.xOff, row, ch: burst.char, fg: SCENE_COLORS.pink });
    }
    return out;
  });

  const composedRows = createMemo(() => {
    const frame = currentFrame();
    const ox = zeldaOffsetX();
    const props = ambientProps();
    return rowIndices.map((rowIdx) => composeRow(rowIdx, frame[rowIdx], ox, props, SIDEBAR_WIDTH, resolveColor));
  });

  return (
    <box flexDirection="column" gap={0} backgroundColor={context.theme.background.raised.base}>
      <box flexDirection="row" gap={0}>
        <text fg={context.theme.text.base} attributes={TextAttributes.BOLD} wrapMode="none">
          Zelda
        </text>
        <text fg={context.theme.text.muted} wrapMode="none">
          {headerGap()}
        </text>
        <text fg={accentColor()} wrapMode="none">
          {headerRight()}
        </text>
      </box>

      <box
        flexDirection="column"
        gap={0}
        onMouseUp={handleClick}
        onMouseOver={() => setHovered(true)}
        onMouseOut={() => setHovered(false)}
      >
        <For each={composedRows()}>
          {(row) => (
            <box flexDirection="row" gap={0}>
              <For each={row}>
                {(seg) => (
                  <text fg={seg.fg} bg={seg.bg} wrapMode="none">
                    {seg.text}
                  </text>
                )}
              </For>
            </box>
          )}
        </For>
      </box>

      <box flexDirection="row" gap={1}>
        <For each={miniButtons}>
          {(btn) => (
            <text
              fg={btn.color()}
              bg={hoveredBtn() === btn.id ? btnHoverBg : btnBaseBg}
              attributes={hoveredBtn() === btn.id ? TextAttributes.BOLD : 0}
              wrapMode="none"
              onMouseUp={btn.onClick}
              onMouseOver={() => setHoveredBtn(btn.id)}
              onMouseOut={() => setHoveredBtn((cur) => (cur === btn.id ? undefined : cur))}
            >
              {btn.label}
            </text>
          )}
        </For>
      </box>

      <text fg={hovered() || hoveredBtn() ? hexToRgba("#ff789e") : context.theme.text.muted} wrapMode="none">
        {centerLine(caption())}
      </text>
    </box>
  );
}

export default Plugin.define({
  id: "opencode-zelda-pet",
  setup(context) {
    const initialBandana: BandanaMode =
      typeof context.options.bandana === "string" &&
      (context.options.bandana === "auto" ||
        context.options.bandana === "off" ||
        isBandanaColorName(context.options.bandana))
        ? context.options.bandana
        : "auto";

    const [stats, updateStats] = context.storage.store("zelda-stats", {
      initial: { pets: 0, treats: 0, fetches: 0, napping: false, bandana: initialBandana as BandanaMode },
    });

    const [autoBandanaIdx, setAutoBandanaIdx] = createSignal(0);
    const [actionOverride, setActionOverride] = createSignal<ZeldaAction | undefined>(undefined);
    const [captionOverride, setCaptionOverride] = createSignal<string | undefined>(undefined);
    const [activeScene, setActiveScene] = createSignal<ActiveScene | undefined>(undefined);
    let overrideTimer: ReturnType<typeof setTimeout> | undefined;
    let sceneTimer: ReturnType<typeof setInterval> | undefined;

    const stopScene = () => {
      if (sceneTimer) {
        clearInterval(sceneTimer);
        sceneTimer = undefined;
      }
      setActiveScene(undefined);
    };

    const bandanaTimer = setInterval(() => {
      if ((stats.bandana ?? "auto") === "auto") {
        setAutoBandanaIdx((i) => (i + 1) % BANDANA_COLORS.length);
      }
    }, 16_000);

    const bandana = createMemo(() => {
      const mode: BandanaMode = stats.bandana ?? "auto";
      if (mode === "off") return { ...BANDANA_OFF, label: "off" };
      if (mode === "auto") {
        const c = BANDANA_COLORS[autoBandanaIdx() % BANDANA_COLORS.length]!;
        return { main: c.main, shade: c.shade, label: c.name };
      }
      const found = BANDANA_COLORS.find((c) => c.name === mode) ?? BANDANA_COLORS[0]!;
      return { main: found.main, shade: found.shade, label: found.name };
    });

    const triggerAction = (act: ZeldaAction, caption: string, durationMs = 4500) => {
      stopScene();
      if (overrideTimer) clearTimeout(overrideTimer);
      setActionOverride(act);
      setCaptionOverride(caption);
      overrideTimer = setTimeout(() => {
        setActionOverride(undefined);
        setCaptionOverride(undefined);
      }, durationMs);
    };

    const controller: ZeldaController = {
      actionOverride,
      captionOverride,
      activeScene,
      napping: () => stats.napping,
      pets: () => stats.pets,
      treats: () => stats.treats,
      fetches: () => stats.fetches ?? 0,
      bandana,
      setBandanaMode(mode: BandanaMode) {
        void updateStats((draft) => {
          draft.bandana = mode;
        });
      },
      cycleBandana() {
        const current = bandana().label;
        const idx = BANDANA_COLORS.findIndex((c) => c.name === current);
        const next = BANDANA_COLORS[(idx + 1) % BANDANA_COLORS.length]!;
        setAutoBandanaIdx((idx + 1) % BANDANA_COLORS.length);
        void updateStats((draft) => {
          draft.bandana = next.name;
        });
        return next.name;
      },
      startScene(kind: ZeldaSceneKind) {
        if (overrideTimer) clearTimeout(overrideTimer);
        setActionOverride(undefined);
        setCaptionOverride(undefined);
        stopScene();
        if ((stats.bandana ?? "auto") === "auto") {
          setAutoBandanaIdx((i) => (i + 1) % BANDANA_COLORS.length);
        }
        if (kind === "ball" || kind === "frisbee") {
          const nextFetches = (stats.fetches ?? 0) + 1;
          void updateStats((draft) => {
            draft.fetches = nextFetches;
            draft.napping = false;
          });
        } else {
          void updateStats((draft) => {
            draft.napping = false;
          });
        }
        setActiveScene({ kind, tick: 0 });
        sceneTimer = setInterval(() => {
          setActiveScene((prev) => {
            if (!prev) return undefined;
            const nextTick = prev.tick + 1;
            const evaluated = evaluateScene(prev.kind, nextTick, SCENE_COLORS);
            if (evaluated.done) {
              if (sceneTimer) {
                clearInterval(sceneTimer);
                sceneTimer = undefined;
              }
              return undefined;
            }
            return { kind: prev.kind, tick: nextTick };
          });
        }, SCENE_TICK_MS);
      },
      bellyRub() {
        const nextPets = stats.pets + 1;
        if ((stats.bandana ?? "auto") === "auto") {
          setAutoBandanaIdx((i) => (i + 1) % BANDANA_COLORS.length);
        }
        void updateStats((draft) => {
          draft.pets = nextPets;
          draft.napping = false;
        });
        triggerAction("belly", pick(BELLY_LINES, nextPets), 4500);
      },
      eat() {
        const nextTreats = stats.treats + 1;
        if ((stats.bandana ?? "auto") === "auto") {
          setAutoBandanaIdx((i) => (i + 1) % BANDANA_COLORS.length);
        }
        void updateStats((draft) => {
          draft.treats = nextTreats;
          draft.napping = false;
        });
        triggerAction("eat", pick(EAT_LINES, nextTreats), 5000);
      },
      drink() {
        void updateStats((draft) => {
          draft.napping = false;
        });
        triggerAction("drink", pick(DRINK_LINES, stats.pets), 4500);
      },
      play() {
        void updateStats((draft) => {
          draft.napping = false;
        });
        triggerAction("alert", pick(PLAY_LINES, stats.pets), 4000);
      },
      toggleNap(force?: boolean) {
        const next = force ?? !stats.napping;
        void updateStats((draft) => {
          draft.napping = next;
        });
        if (next) {
          stopScene();
          if (overrideTimer) clearTimeout(overrideTimer);
          setActionOverride(undefined);
          setCaptionOverride(undefined);
        } else {
          triggerAction("belly", "Zelda stretches & wakes up! ♥", 3200);
        }
      },
      wake() {
        void updateStats((draft) => {
          draft.napping = false;
        });
      },
      celebrate(caption = "Done! Belly rubs earned ♥") {
        if (!stats.napping && !activeScene()) {
          if ((stats.bandana ?? "auto") === "auto") {
            setAutoBandanaIdx((i) => (i + 1) % BANDANA_COLORS.length);
          }
          triggerAction("belly", caption, 4200);
        }
      },
    };

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "zelda.interact",
          title: "Interact with Zelda (/zelda [pet|ball|frisbee|flowers|treat|water|play|nap|bandana])",
          group: "Zelda",
          palette: true,
          slash: { name: "zelda", arguments: true },
          run: (input) => {
            const parts = (input ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
            const arg = parts[0] ?? "";
            if (arg === "ball" || arg === "fetch" || arg === "tennis") {
              controller.startScene("ball");
              context.ui.toast.show({
                title: "Zelda ●",
                message: "Tossed a tennis ball!",
                variant: "success",
                duration: 2200,
              });
            } else if (arg === "frisbee" || arg === "disc") {
              controller.startScene("frisbee");
              context.ui.toast.show({
                title: "Zelda ═",
                message: "Threw the frisbee!",
                variant: "success",
                duration: 2200,
              });
            } else if (arg === "flowers" || arg === "flower" || arg === "sniff") {
              controller.startScene("flowers");
              context.ui.toast.show({
                title: "Zelda ✿",
                message: "Planted wildflowers for Zelda to sniff!",
                variant: "info",
                duration: 2200,
              });
            } else if (arg === "bandana" || arg === "collar") {
              const colorArg = parts[1];
              if (!colorArg) {
                const next = controller.cycleBandana();
                context.ui.toast.show({
                  title: "Zelda",
                  message: `Switched bandana to ${next}!`,
                  variant: "info",
                  duration: 2200,
                });
              } else if (colorArg === "auto" || colorArg === "rainbow") {
                controller.setBandanaMode("auto");
                context.ui.toast.show({
                  title: "Zelda",
                  message: "Bandana set to auto-cycling colors!",
                  variant: "success",
                  duration: 2200,
                });
              } else if (colorArg === "off" || colorArg === "none") {
                controller.setBandanaMode("off");
                context.ui.toast.show({
                  title: "Zelda",
                  message: "Took off Zelda's bandana",
                  variant: "info",
                  duration: 2200,
                });
              } else if (isBandanaColorName(colorArg)) {
                controller.setBandanaMode(colorArg);
                context.ui.toast.show({
                  title: "Zelda",
                  message: `Put on Zelda's ${colorArg} bandana!`,
                  variant: "success",
                  duration: 2200,
                });
              } else {
                context.ui.toast.show({
                  title: "Zelda bandana colors",
                  message: "auto, off, red, emerald, gold, blue, purple, pink, orange, teal",
                  variant: "info",
                  duration: 3500,
                });
              }
            } else if (arg === "treat" || arg === "eat" || arg === "food" || arg === "snack") {
              controller.eat();
              context.ui.toast.show({
                title: "Zelda ♥",
                message: `Filled Zelda's kibble bowl! (${stats.treats + 1} treats)`,
                variant: "success",
                duration: 2400,
              });
            } else if (arg === "water" || arg === "drink") {
              controller.drink();
              context.ui.toast.show({
                title: "Zelda",
                message: "Refilled Zelda's water bowl!",
                variant: "info",
                duration: 2200,
              });
            } else if (arg === "play" || arg === "bark") {
              controller.play();
              context.ui.toast.show({
                title: "Zelda",
                message: "Arf! Zelda does a play bow!",
                variant: "info",
                duration: 2200,
              });
            } else if (arg === "nap" || arg === "sleep") {
              controller.toggleNap(true);
              context.ui.toast.show({
                title: "Zelda",
                message: "Zelda curled up for a nap... zzz",
                variant: "info",
                duration: 2200,
              });
            } else if (arg === "wake") {
              controller.toggleNap(false);
            } else {
              controller.bellyRub();
              context.ui.toast.show({
                title: "Zelda ♥",
                message: `Belly rubs! (${stats.pets + 1} total pets)`,
                variant: "success",
                duration: 2200,
              });
            }
          },
        },
        {
          id: "zelda.ball",
          title: "Throw Zelda a tennis ball",
          group: "Zelda",
          palette: true,
          run: () => controller.startScene("ball"),
        },
        {
          id: "zelda.frisbee",
          title: "Throw Zelda a frisbee",
          group: "Zelda",
          palette: true,
          run: () => controller.startScene("frisbee"),
        },
        {
          id: "zelda.flowers",
          title: "Let Zelda smell wildflowers",
          group: "Zelda",
          palette: true,
          run: () => controller.startScene("flowers"),
        },
        {
          id: "zelda.bandana",
          title: "Change Zelda's bandana color",
          group: "Zelda",
          palette: true,
          run: () => {
            const next = controller.cycleBandana();
            context.ui.toast.show({
              title: "Zelda",
              message: `Switched bandana to ${next}!`,
              variant: "info",
              duration: 2200,
            });
          },
        },
        {
          id: "zelda.treat",
          title: "Feed Zelda a treat",
          group: "Zelda",
          palette: true,
          run: () => controller.eat(),
        },
        {
          id: "zelda.water",
          title: "Give Zelda water",
          group: "Zelda",
          palette: true,
          run: () => controller.drink(),
        },
        {
          id: "zelda.play",
          title: "Play with Zelda",
          group: "Zelda",
          palette: true,
          run: () => controller.play(),
        },
        {
          id: "zelda.nap",
          title: "Toggle Zelda nap mode",
          group: "Zelda",
          palette: true,
          run: () => controller.toggleNap(),
        },
      ],
    }));

    const sleepSeconds =
      typeof context.options.sleepAfterSeconds === "number" ? context.options.sleepAfterSeconds : 180;
    const sleepAfterMs = Math.max(0, sleepSeconds * 1000);

    const stopSlot = context.ui.slot({
      prepend: "sidebar.content",
      render: (input) => (
        <Show when={input.sessionID} keyed>
          {(sessionID) => (
            <ZeldaWidget
              context={context}
              sessionID={sessionID}
              controller={controller}
              sleepAfterMs={sleepAfterMs}
            />
          )}
        </Show>
      ),
    });

    return () => {
      stopScene();
      if (overrideTimer) clearTimeout(overrideTimer);
      clearInterval(bandanaTimer);
      stopSlot();
    };
  },
});
