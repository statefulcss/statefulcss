import type { StatefulCSSConfig } from "./schema.js";

export { ConfigError, type ConfigErrorDetails, type ConfigErrorKind } from "./config-error.js";
export { configFileNames, findConfig, loadConfig, type FoundConfig } from "./load-config.js";
export { packageJsonKey } from "./messages.js";
export { checkIds, defaults, type Settings, type StatefulCSSConfig } from "./schema.js";
export { nonStatePseudoClasses } from "./state-entries.js";

/** Types a `.js` or `.ts` config. */
export function defineConfig(config: StatefulCSSConfig): StatefulCSSConfig {
	return config;
}
