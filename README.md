# Zelda — OpenCode V2 Pixel-Art Pet

An animated pixel-art companion for the [OpenCode](https://opencode.ai) V2 TUI sidebar: **Zelda**, a blue merle Australian Shepherd with heterochromia (one icy blue eye, one warm amber-brown eye) and heart-shaped merle spots.

Rendered directly in your terminal using truecolor **2×3 Unicode sextant blocks** (`🬀`–`🬻`, 36×18 sub-pixels inside an 18×6 sidebar box) with zero external runtime dependencies — plus a native full-resolution **`./gui-experimental` panel for OpenCode Desktop**!

## Install

Requires OpenCode **2.0.24 or later**.

```sh
opencode plugin add github:martinkarg/zelda-opencode-extension
```

OpenCode reloads configuration automatically. If your sidebar is collapsed on a narrow terminal, toggle it from `Ctrl+P` → **Toggle sidebar**.

### Optional configuration

Turn the string entry in `~/.config/opencode/opencode.json` into an object to customize the idle nap timer:

```jsonc
{
  "plugins": [
    {
      "package": "github:martinkarg/zelda-opencode-extension",
      "options": {
        "sleepAfterSeconds": 180,
        "bandana": "auto"
      }
    }
  ]
}
```

Set `sleepAfterSeconds` to `0` to disable auto-napping.

## What Zelda does

- **Working** (when the agent is running): patrols left and right across the sidebar, showing her icy blue eye facing right and her warm amber-brown eye facing left
- **Idle**: sits, scratches her ear, wanders over to her blue water bowl for a drink, and takes short trots; curls up for a nap after `sleepAfterSeconds`
- **Permission prompt**: jumps, barks, and does a play bow to get your attention
- **Turn finished**: rolls onto her back for celebratory belly rubs
- **Click Zelda**: gives her belly rubs and increments your persistent pet counter

## Commands

Run `/zelda` in the prompt (or use the command palette):

| Command | Action |
|---|---|
| `/zelda` or `/zelda pet` | Belly rubs (rolls onto her back wiggling paws) |
| `/zelda ball` or `/zelda fetch` | Tosses a bouncing tennis ball for Zelda to chase and bring back |
| `/zelda frisbee` | Throws a spinning frisbee for a mid-air Aussie leap catch |
| `/zelda flowers` or `/zelda sniff` | Blooms wildflowers for Zelda to sniff (with a cute petal sneeze!) |
| `/zelda treat` or `/zelda eat` | Munches kibble from her food bowl |
| `/zelda water` or `/zelda drink` | Drinks from her blue water bowl |
| `/zelda play` or `/zelda bark` | Jumps and does a play bow |
| `/zelda nap` / `/zelda wake` | Toggles nap mode |
| `/zelda bandana [color]` | Cycles or sets Zelda's bandana (`auto`, `off`, `red`, `emerald`, `gold`, `blue`, `purple`, `pink`, `orange`, `teal`) |

## Regenerating sprites

To rebuild `src/sprites-data.ts` from `assets/zelda-sprite.webp` (requires Python 3 + Pillow):

```sh
python3 scripts/extract-sprites.py
```

## License

MIT
