import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { Schema } from "effect";
import { Command, MenuItem, Panel, Plugin, Store, type PanelTab } from "@opencode/plugin/gui";
import sheetUrl from "../assets/zelda-sheet-clean.webp?inline";

// Clean uniform 10x6 spritesheet (700x348 -> 70x58 native cells, rendered at 2x = 140x116 pixelated!)
const CELL_W = 70;
const CELL_H = 58;
const SCALE = 2;
const VIEW_W = CELL_W * SCALE;
const VIEW_H = CELL_H * SCALE;
const SHEET_W = CELL_W * 10 * SCALE;
const SHEET_H = CELL_H * 6 * SCALE;

type GuiAction = "sit" | "walk" | "drink" | "eat" | "belly" | "sleep" | "play" | "ball" | "frisbee" | "flowers";

interface FrameCoord {
  row: number;
  col: number;
}

const GUI_FRAMES: Record<Exclude<GuiAction, "ball" | "frisbee" | "flowers">, readonly FrameCoord[]> = {
  sit: [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0].map((col) => ({ row: 1, col })),
  walk: [2, 3, 4, 5, 6, 5, 4, 3].map((col) => ({ row: 0, col })),
  drink: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((col) => ({ row: 2, col })),
  play: [0, 1, 1, 2, 3, 3, 2, 1].map((col) => ({ row: 3, col })),
  sleep: [6, 7, 8, 8, 7, 6].map((col) => ({ row: 3, col })),
  belly: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5].map((col) => ({ row: 4, col })),
  eat: [0, 1, 2, 3, 4, 5, 6].map((col) => ({ row: 5, col })),
};

const GUI_FRAME_MS: Record<Exclude<GuiAction, "ball" | "frisbee" | "flowers">, number> = {
  sit: 240,
  walk: 140,
  drink: 160,
  play: 160,
  sleep: 850,
  belly: 140,
  eat: 160,
};

const definition = Plugin.define({
  stores: {
    stats: Store.global(
      Schema.Struct({
        pets: Schema.Number,
        treats: Schema.Number,
        fetches: Schema.Number,
      }),
      { pets: 0, treats: 0, fetches: 0 },
    ),
  },
  i18n: {
    en: {
      title: "Zelda",
      "command.open": "Open Zelda Pet Panel",
    },
  },
});

export default Plugin.define({
  ...definition,
  setup(ctx) {
    const [mode, setMode] = createSignal<GuiAction>("sit");
    const [facingLeft, setFacingLeft] = createSignal(false);
    const [offsetX, setOffsetX] = createSignal(0);
    const [caption, setCaption] = createSignal("Blue Merle Australian Shepherd ♥");
    const [propEmoji, setPropEmoji] = createSignal<string | undefined>(undefined);
    const [heartKey, setHeartKey] = createSignal(0);

    let resetTimer: ReturnType<typeof setTimeout> | undefined;

    const triggerTemp = (nextMode: GuiAction, text: string, ms = 4800, emoji?: string) => {
      if (resetTimer) clearTimeout(resetTimer);
      setMode(nextMode);
      setCaption(text);
      setPropEmoji(emoji);
      if (nextMode === "belly" || nextMode === "ball" || nextMode === "frisbee" || nextMode === "flowers") {
        setHeartKey((k) => k + 1);
      }
      if (nextMode !== "sleep") {
        resetTimer = setTimeout(() => {
          setMode("sit");
          setFacingLeft(false);
          setOffsetX(0);
          setPropEmoji(undefined);
          setCaption("Click Zelda for belly rubs ♥");
        }, ms);
      }
    };

    const doPet = () => {
      const next = ctx.stores.stats.value.pets + 1;
      ctx.stores.stats.set({ ...ctx.stores.stats.value, pets: next });
      triggerTemp("belly", `Belly rubs! (${next} total pets) ♥`, 4500, "♥");
    };

    const doTreat = () => {
      const next = ctx.stores.stats.value.treats + 1;
      ctx.stores.stats.set({ ...ctx.stores.stats.value, treats: next });
      triggerTemp("eat", `Cronch cronch! (${next} treats given) ♥`, 4800);
    };

    const doBall = () => {
      const next = ctx.stores.stats.value.fetches + 1;
      ctx.stores.stats.set({ ...ctx.stores.stats.value, fetches: next });
      triggerTemp("ball", "Chasing the tennis ball! 🎾", 6500, "🎾");
    };

    const doFrisbee = () => {
      const next = ctx.stores.stats.value.fetches + 1;
      ctx.stores.stats.set({ ...ctx.stores.stats.value, fetches: next });
      triggerTemp("frisbee", "Mid-air frisbee catch! 🥏", 6500, "🥏");
    };

    const doFlowers = () => {
      triggerTemp("flowers", "*sniff sniff* smells like spring! ✿", 6500, "🌸🌼🌷");
    };

    function ZeldaPanelView() {
      const [frameIdx, setFrameIdx] = createSignal(0);
      const [sceneTick, setSceneTick] = createSignal(0);

      const spriteAction = createMemo<Exclude<GuiAction, "ball" | "frisbee" | "flowers">>(() => {
        const m = mode();
        if (m === "ball" || m === "frisbee") {
          const t = sceneTick();
          if (t < 16) return "walk";
          if (t < 24) return "play";
          if (t < 38) return "walk";
          return "belly";
        }
        if (m === "flowers") {
          const t = sceneTick();
          if (t < 12) return "walk";
          if (t < 34) return "play";
          return "sit";
        }
        return m;
      });

      createEffect(() => {
        const m = mode();
        setSceneTick(0);
        if (m !== "ball" && m !== "frisbee" && m !== "flowers") return;
        const timer = setInterval(() => {
          setSceneTick((t) => {
            const next = t + 1;
            if (m === "ball" || m === "frisbee") {
              if (next < 16) {
                setFacingLeft(false);
                setOffsetX(Math.min(48, next * 3));
              } else if (next < 24) {
                setFacingLeft(false);
                setOffsetX(48);
              } else if (next < 38) {
                setFacingLeft(true);
                setOffsetX(Math.max(-24, 48 - (next - 24) * 5));
              } else {
                setFacingLeft(false);
                setOffsetX(0);
              }
            } else if (m === "flowers") {
              setFacingLeft(false);
              setOffsetX(next < 12 ? Math.min(24, next * 2) : 24);
            }
            return next;
          });
        }, 120);
        onCleanup(() => clearInterval(timer));
      });

      createEffect(() => {
        const act = spriteAction();
        setFrameIdx(0);
        const list = GUI_FRAMES[act];
        const timer = setInterval(() => {
          setFrameIdx((i) => (i + 1) % list.length);
        }, GUI_FRAME_MS[act]);
        onCleanup(() => clearInterval(timer));
      });

      const currentFrame = createMemo(() => {
        const list = GUI_FRAMES[spriteAction()];
        return list[frameIdx() % list.length] ?? list[0]!;
      });

      const buttons = [
        { label: "♥ Pet", onClick: doPet },
        { label: "🎾 Ball", onClick: doBall },
        { label: "🥏 Frisbee", onClick: doFrisbee },
        { label: "🌸 Flowers", onClick: doFlowers },
        { label: "🦴 Treat", onClick: doTreat },
        { label: "💧 Water", onClick: () => triggerTemp("drink", "Slurp slurp... staying hydrated!", 4500) },
        {
          label: "💤 Nap",
          onClick: () =>
            mode() === "sleep"
              ? triggerTemp("belly", "Zelda stretches & wakes up! ♥", 3200, "♥")
              : triggerTemp("sleep", "Zelda is napping... zzz", 0, "💤"),
        },
      ];

      return (
        <div
          style={{
            display: "flex",
            "flex-direction": "column",
            "align-items": "center",
            gap: "12px",
            padding: "16px 12px",
            height: "100%",
            "user-select": "none",
          }}
        >
          <div style={{ display: "flex", "justify-content": "space-between", width: "100%", "font-size": "13px" }}>
            <strong>Zelda</strong>
            <span style={{ opacity: 0.7 }}>
              ♥ {ctx.stores.stats.value.pets} · 🎾 {ctx.stores.stats.value.fetches}
            </span>
          </div>

          <div
            onClick={doPet}
            title="Click for belly rubs!"
            style={{
              position: "relative",
              width: "100%",
              height: `${VIEW_H + 28}px`,
              display: "flex",
              "align-items": "flex-end",
              "justify-content": "center",
              cursor: "pointer",
              overflow: "hidden",
              "border-radius": "10px",
              background: "rgba(128, 128, 128, 0.08)",
              "padding-bottom": "8px",
            }}
          >
            <Show when={propEmoji()}>
              {(emoji) => (
                <div
                  data-heart={heartKey()}
                  style={{
                    position: "absolute",
                    top: "10px",
                    right: "18px",
                    "font-size": "20px",
                    "pointer-events": "none",
                  }}
                >
                  {emoji()}
                </div>
              )}
            </Show>

            <div
              style={{
                width: `${VIEW_W}px`,
                height: `${VIEW_H}px`,
                "background-image": `url(${sheetUrl})`,
                "background-size": `${SHEET_W}px ${SHEET_H}px`,
                "background-position": `-${currentFrame().col * VIEW_W}px -${currentFrame().row * VIEW_H}px`,
                "background-repeat": "no-repeat",
                "image-rendering": "pixelated",
                transform: `translateX(${offsetX()}px) scaleX(${facingLeft() ? -1 : 1})`,
                transition: "transform 110ms linear",
              }}
            />
          </div>

          <div style={{ "font-size": "12px", opacity: 0.8, "text-align": "center" }}>{caption()}</div>

          <div
            style={{
              display: "flex",
              "flex-wrap": "wrap",
              gap: "6px",
              "justify-content": "center",
              width: "100%",
            }}
          >
            <For each={buttons}>
              {(btn) => (
                <button
                  type="button"
                  onClick={btn.onClick}
                  style={{
                    padding: "4px 9px",
                    "font-size": "12px",
                    "border-radius": "6px",
                    border: "1px solid rgba(128, 128, 128, 0.28)",
                    background: "rgba(128, 128, 128, 0.12)",
                    color: "inherit",
                    cursor: "pointer",
                  }}
                >
                  {btn.label}
                </button>
              )}
            </For>
          </div>
        </div>
      );
    }

    const zeldaTab: PanelTab = {
      id: "zelda",
      get title() {
        return ctx.t("title");
      },
      closable: "compact",
    };

    ctx.add(Panel, {
      id: "zelda",
      region: "side",
      width: "narrow",
      list: (input) => (input.open.includes("zelda") ? [zeldaTab] : []),
      render: () => <ZeldaPanelView />,
    });

    ctx.add(MenuItem, (): MenuItem => {
      const session = ctx.sessions.current();
      return {
        menu: "session.panel",
        id: "zelda",
        title: ctx.t("title"),
        icon: "sparkles",
        opened: !!session && ctx.layout.state(`${ctx.id}:zelda`, session) !== "closed",
        run: () => {
          if (session) ctx.layout.open(`${ctx.id}:zelda`, session);
        },
      };
    });

    ctx.add(
      Command,
      (): Command => ({
        id: "open",
        title: ctx.t("command.open"),
        slash: { name: "zelda" },
        enabled: !!ctx.sessions.current(),
        run: () => {
          const session = ctx.sessions.current();
          if (session) ctx.layout.toggle(`${ctx.id}:zelda`, session);
        },
      }),
    );

    return () => {
      if (resetTimer) clearTimeout(resetTimer);
    };
  },
});
