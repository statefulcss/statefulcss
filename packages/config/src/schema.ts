import * as z from "zod";

import {
	attributeNamePattern,
	attributeNameProblem,
	attributeOf,
	selectorProblem,
	stateSelectorPattern,
	type EntryProblem,
} from "./state-entries.js";

const attributeSettings = ["themeAttribute", "componentAttribute", "partAttribute", "slotAttribute"] as const;

function attributeName(defaultName: string, description: string) {
	return z
		.string()
		.regex(attributeNamePattern)
		.default(defaultName)
		.meta({
			description,
			expected: "an attribute name",
			examples: [defaultName],
		});
}

/** The CLI's checks, by id, each turned on as an error or a warning, or off. */
export const checkIds = ["component-names", "component-variable-owners", "query-variable-owners"] as const;

const checkSeverity = z.enum(["error", "warning", "off"]).default("error");

/** The light and dark switch. No setting can use it, or one selector would be the switch and something else. */
const colorSchemeAttribute = "data-color-scheme";

/**
 * One entry of a state list, in the list's form. What's wrong with any other entry goes with its issue. `pattern`
 * is the form's outline, for the JSON Schema: an editor checks that much, and the loader checks the rest.
 */
function stateEntry(problemOf: (entry: string) => EntryProblem | undefined, pattern: RegExp) {
	return z
		.string()
		.min(1)
		.superRefine((entry, context) => {
			const problem = entry === "" ? undefined : problemOf(entry);
			if (problem) context.addIssue({ code: "custom", message: problem.is, params: { problem } });
		})
		.meta({ pattern: pattern.source });
}

/**
 * Every setting a `statefulcss.config` file can have: its key, type, default and a one-line description.
 *
 * The single source for the runtime check, the types, `defaults` and `schema.json`. Each setting's `expected` and
 * `examples` say what a valid value is, for the error a wrong value gets; editors get the examples too.
 */
export const configSchema = z
	.strictObject({
		$schema: z.string().optional().meta({
			description: "The JSON Schema this file follows, so editors can check and complete it.",
		}),
		themeAttribute: attributeName(
			"data-theme",
			'The attribute that selects a theme, such as data-theme in [data-theme="espresso"].',
		),
		componentAttribute: attributeName(
			"data-component",
			`The attribute every component's root carries, such as data-component in [data-component="button"]. A component's @scope stops at it.`,
		),
		componentRoot: z
			.enum(["attribute", "class"])
			.default("attribute")
			.meta({
				description:
					'How a component\'s root block and @scope name it: "attribute" for [data-component="button"], or "class" for .button, as CSS Modules needs. The root carries the component attribute either way.',
				expected: '"attribute" or "class"',
				examples: ["class"],
			}),
		partAttribute: attributeName(
			"data-part",
			`The attribute that marks a component's parts, such as data-part in [data-part="icon"].`,
		),
		slotAttribute: attributeName(
			"data-slot",
			'The attribute that marks where another component is placed, such as data-slot in [data-slot="action"].',
		),
		themeFiles: z
			.array(z.string().min(1))
			.default(() => ["**/styles/themes/**"])
			.meta({
				description:
					"Globs for the files that declare themes. Theme scopes and tokens are written only there.",
				expected: "a list of globs",
				examples: [["src/styles/themes/**"]],
			}),
		baseTheme: z
			.string()
			.min(1)
			.default("base")
			.meta({
				description: "The folder name of the base theme, whose files declare the unnamed [data-theme] scope.",
				expected: "a folder name",
				examples: ["default"],
			}),
		files: z
			.array(z.string().min(1))
			.default(() => ["**/*.{css,scss,astro,vue,svelte}"])
			.meta({
				description:
					"Globs for the files that make up the project, from the config's folder. The CLI reads them all to check names across files.",
				expected: "a list of globs",
				examples: [["src/**/*.{css,vue}"]],
			}),
		ignoreFiles: z
			.array(z.string().min(1))
			.default(() => ["**/dist/**", "**/build/**", "**/out/**", "**/coverage/**"])
			.meta({
				description:
					"Globs for files the project leaves out, from the config's folder. node_modules and folders whose name starts with a dot are always left out.",
				expected: "a list of globs",
				examples: [["**/dist/**", "src/legacy/**"]],
			}),
		checks: z
			.strictObject(
				Object.fromEntries(checkIds.map((id) => [id, checkSeverity])) as Record<
					(typeof checkIds)[number],
					typeof checkSeverity
				>,
			)
			// The whole default, so editors show it; a config that names some checks gets the rest filled in.
			.prefault(() => Object.fromEntries(checkIds.map((id) => [id, "error" as const])))
			.meta({
				description: `How the CLI reports each of its checks across files. "error", the default, keeps the check's own errors and warnings; "warning" makes them all warnings; "off" turns the check off.`,
				expected: 'an object of check ids, each "error", "warning" or "off"',
				examples: [{ "component-names": "warning" }],
			}),
		blockingStates: z
			.array(stateEntry(selectorProblem, stateSelectorPattern))
			.default(() => [":disabled", '[aria-disabled="true"]', "[data-loading]", "[inert]"])
			.meta({
				description:
					"Selectors for states that block interaction. They come last and set only their own look; a guard keeps interaction states off blocked elements.",
				expected: "a list of pseudo-classes and attribute selectors",
				examples: [[":disabled", '[aria-disabled="true"]']],
			}),
		interactionStates: z
			.array(stateEntry(selectorProblem, stateSelectorPattern))
			.default(() => [":hover", ":focus", ":focus-visible", ":focus-within", ":active"])
			.meta({
				description:
					"Selectors for states the user causes by pointing or focusing. They come before the other states.",
				expected: "a list of pseudo-classes and attribute selectors",
				examples: [[":hover", ":focus-visible", ":active"]],
			}),
		stateAttributes: z
			.array(stateEntry(attributeNameProblem, attributeNamePattern))
			.default(() => [])
			.meta({
				description: "Attributes that have a value but are states, such as Radix's data-state.",
				expected: "a list of attribute names",
				examples: [["data-state"]],
			}),
		layers: z
			.array(z.string().min(1))
			.default(() => ["base", "themes", "components", "utilities"])
			.meta({
				description: "The cascade layers, in the order of the project's @layer statement.",
				expected: "a list of layer names",
				examples: [["reset", "base", "themes", "components", "utilities"]],
			}),
		strict: z
			.boolean()
			.default(false)
			.meta({
				description:
					"bind-once's strict mode: anything that varies a property changes a variable, even a single hover.",
				expected: "true or false",
				examples: [true],
			}),
		ignoreLayers: z
			.array(z.string().min(1))
			.default(() => [])
			.meta({
				description: "Layers that strict mode leaves alone, such as a third-party reset in base.",
				expected: "a list of layer names",
				examples: [["base"]],
			}),
	})
	.superRefine((settings, context) => {
		const seen = new Map<string, (typeof attributeSettings)[number]>();
		for (const key of attributeSettings) {
			const name = settings[key];
			const previous = seen.get(name);
			if (name === colorSchemeAttribute) {
				context.addIssue({
					code: "custom",
					path: [key],
					message: `can't be "${name}". That attribute is the methodology's light and dark switch. Give this setting another attribute name.`,
				});
			} else if (previous) {
				context.addIssue({
					code: "custom",
					path: [key],
					message: `must differ from "${previous}". Both use "${name}". Give each setting its own attribute name.`,
				});
			} else {
				seen.set(name, key);
			}
		}

		// An attribute that says what an element is can't also say what state it's in, and the light and dark switch
		// is no state either.
		for (const list of ["blockingStates", "interactionStates", "stateAttributes"] as const) {
			for (const [index, entry] of settings[list].entries()) {
				const name = list === "stateAttributes" ? entry : attributeOf(entry);
				if (!name) continue;
				const setting = attributeSettings.find((key) => settings[key] === name);
				const problem: EntryProblem | undefined =
					name === colorSchemeAttribute
						? { is: "color-scheme-attribute", name }
						: setting
							? { is: "identity-attribute", name, setting }
							: undefined;
				if (problem)
					context.addIssue({ code: "custom", path: [list, index], message: problem.is, params: { problem } });
			}
		}
	})
	.meta({
		title: "Stateful CSS config",
		description: "The settings the Stateful CSS tools share. Every key is optional.",
	});

type Output = Omit<z.output<typeof configSchema>, "$schema">;

/** What a `statefulcss.config` file can set. Every key is optional. */
export type StatefulCSSConfig = z.input<typeof configSchema>;

/** Every setting, with the defaults filled in. */
export type Settings = {
	readonly [Key in keyof Output]: Output[Key] extends (infer Item)[] ? readonly Item[] : Output[Key];
};

/** Turns a checked config into settings: drops `$schema` and freezes the rest, so files that share settings can't change them. */
export function toSettings(config: z.output<typeof configSchema>): Settings {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars -- $schema is for editors, not a setting
	const { $schema, ...settings } = config;
	for (const value of Object.values(settings)) {
		if (typeof value === "object") Object.freeze(value);
	}
	return Object.freeze(settings);
}

/** The default value of every setting. */
export const defaults: Settings = toSettings(configSchema.parse({}));
