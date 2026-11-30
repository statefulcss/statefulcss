import { describe, expect, it } from "vitest";

import { jsonSchema } from "./json-schema.js";
import { configSchema, defaults } from "./schema.js";

const settingKeys = Object.keys(configSchema.shape).filter((key) => key !== "$schema");

describe("defaults", () => {
	it("has the default of every setting", () => {
		expect(defaults).toEqual({
			themeAttribute: "data-theme",
			componentAttribute: "data-component",
			componentRoot: "attribute",
			partAttribute: "data-part",
			slotAttribute: "data-slot",
			themeFiles: ["**/styles/themes/**"],
			baseTheme: "base",
			files: ["**/*.{css,scss,astro,vue,svelte}"],
			ignoreFiles: ["**/dist/**", "**/build/**", "**/out/**", "**/coverage/**"],
			checks: {
				"component-names": "error",
				"component-variable-owners": "error",
				"query-variable-owners": "error",
			},
			blockingStates: [":disabled", '[aria-disabled="true"]', "[data-loading]", "[inert]"],
			interactionStates: [":hover", ":focus", ":focus-visible", ":focus-within", ":active"],
			stateAttributes: [],
			layers: ["base", "themes", "components", "utilities"],
			strict: false,
			ignoreLayers: [],
		});
	});

	it("can't be changed", () => {
		expect(Object.isFrozen(defaults)).toBe(true);
		expect(Object.isFrozen(defaults.layers)).toBe(true);
		expect(Object.isFrozen(defaults.checks)).toBe(true);
	});
});

describe("configSchema", () => {
	it("fills in the defaults for an empty config", () => {
		expect(configSchema.parse({})).toEqual(defaults);
	});

	it("keeps the values a config sets", () => {
		expect(
			configSchema.parse({ $schema: "./schema.json", strict: true, stateAttributes: ["data-state"] }),
		).toEqual({
			...defaults,
			$schema: "./schema.json",
			strict: true,
			stateAttributes: ["data-state"],
		});
	});

	it("gives each parse its own lists", () => {
		const first = configSchema.parse({});
		first.layers.push("reset");
		expect(configSchema.parse({}).layers).toEqual(defaults.layers);
	});

	it("keeps distinct attribute names, including names without a data- prefix", () => {
		const attributes = {
			themeAttribute: "theme2",
			componentAttribute: "c",
			partAttribute: "part-1",
			slotAttribute: "slot2",
		};
		expect(configSchema.parse(attributes)).toEqual({ ...defaults, ...attributes });
	});

	it("rejects an unknown key", () => {
		expect(configSchema.safeParse({ blockingState: [":disabled"] }).success).toBe(false);
	});

	it("rejects a value of the wrong type", () => {
		expect(configSchema.safeParse({ blockingStates: ":disabled" }).success).toBe(false);
		expect(configSchema.safeParse({ themeFiles: [""] }).success).toBe(false);
		expect(configSchema.safeParse({ componentRoot: "classes" }).success).toBe(false);
	});

	it.each(settingKeys)("describes %s, with what it expects and a valid example", (key) => {
		const setting = configSchema.shape[key as keyof typeof configSchema.shape];
		const meta = setting.meta();
		expect(meta?.description).toMatch(/^[^\n]+\.$/);
		expect(meta?.expected).toMatch(/^(a |an |true |")/);
		expect(meta?.examples).toHaveLength(1);
		for (const example of meta?.examples as unknown[]) {
			expect(setting.safeParse(example).success).toBe(true);
		}
	});
});

describe("jsonSchema", () => {
	it("has every setting, with its default", () => {
		const properties = jsonSchema.properties as Record<string, { default?: unknown }>;
		expect(Object.keys(properties)).toEqual(["$schema", ...settingKeys]);
		for (const key of settingKeys) {
			expect(properties[key]?.default).toEqual(defaults[key as keyof typeof defaults]);
		}
	});

	it("leaves out what's only for error messages", () => {
		expect(JSON.stringify(jsonSchema)).not.toContain('"expected"');
	});

	it("gives editors the outline of each state list's entries", () => {
		const properties = jsonSchema.properties as Record<
			string,
			{ pattern?: string; items?: { pattern?: string } }
		>;
		for (const key of ["blockingStates", "interactionStates"] as const) {
			const pattern = new RegExp(properties[key]?.items?.pattern ?? "$^", "u");
			expect(pattern.source).toBe(String.raw`^[:\[]`);
			expect(defaults[key].filter((entry) => !pattern.test(entry))).toEqual([]);
			expect(["data-busy", ".busy", " :hover"].filter((entry) => pattern.test(entry))).toEqual([]);
		}
		const names = new RegExp(properties.stateAttributes?.items?.pattern ?? "$^", "u");
		expect(names.source).toBe(properties.themeAttribute?.pattern);
		expect(["data-state", "[data-state]", "Data-State"].filter((entry) => names.test(entry))).toEqual([
			"data-state",
		]);
	});

	it("allows no other keys and requires none", () => {
		expect(jsonSchema.additionalProperties).toBe(false);
		expect(jsonSchema.required).toBeUndefined();
	});

	it("matches the snapshot", () => {
		expect(jsonSchema).toMatchSnapshot();
	});
});

describe("checks", () => {
	it("turns every check on as an error by default", () => {
		expect(defaults.checks).toEqual({
			"component-names": "error",
			"component-variable-owners": "error",
			"query-variable-owners": "error",
		});
	});

	it("fills in the checks a config leaves out", () => {
		expect(configSchema.parse({ checks: { "component-names": "warning" } }).checks).toEqual({
			"component-names": "warning",
			"component-variable-owners": "error",
			"query-variable-owners": "error",
		});
	});
});
