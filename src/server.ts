import { Plugin } from "@opencode/plugin";

export const PLUGIN_ID = "opencode-zelda-pet";

/**
 * Minimal no-op server half so OpenCode treats zelda-pet as a combined plugin
 * and automatically pushes the TUI sidebar widget live to every connected TUI.
 */
export default Plugin.define({
  id: PLUGIN_ID,
  setup: () => {},
});
