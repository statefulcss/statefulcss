import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import stylelint from "stylelint";
import { describe, expect, it } from "vitest";

import { dedent, temporaryProject } from "../testing/test-rule.js";
import compatible from "./compatible.js";
import recommended from "./recommended.js";

/** The cases write class roots, so their project chooses them. */
const classRoots = { componentRoot: "class" } as const;

/** The setup the package README gives for Sass and Vue: `recommended`, and a parser for each by file name. */
const setup: stylelint.Config = {
	extends: [recommended],
	overrides: [
		{ files: ["**/*.scss"], customSyntax: "postcss-scss" },
		{ files: ["**/*.vue"], customSyntax: "postcss-html" },
	],
};

/** Writes each file and lints them all as the `stylelint` command does, giving each file's warnings by rule. */
async function lintFiles(
	project: string,
	files: Readonly<Record<string, string>>,
	config: stylelint.Config = setup,
): Promise<Record<string, string[]>> {
	const paths = Object.entries(files).map(([file, code]) => {
		const full = path.join(project, file);
		mkdirSync(path.dirname(full), { recursive: true });
		writeFileSync(full, `${dedent(code)}\n`);
		return full;
	});
	const { results } = await stylelint.lint({ files: paths, config, cwd: project, configBasedir: project });
	return Object.fromEntries(
		results.map((result) => {
			expect(result.invalidOptionWarnings).toEqual([]);
			expect(result.parseErrors).toEqual([]);
			const said = result.warnings.map((warning) => `${warning.line}: ${warning.rule}`);
			return [path.relative(project, result.source ?? ""), said];
		}),
	);
}

const sass = `
	@use "sass:math";
	@use "./tokens" as *;
	@forward "./mixins";
	@import "legacy";

	$gap: 4px !default;
	$breakpoint: 40rem;

	@mixin focus-ring($width: 2px) {
		outline: $width solid;
	}

	@function double($value) {
		@return $value * 2;
	}

	.button {
		--s-gap: #{$gap};
		--s-padding: #{double(2px)};
		--_radius: #{math.div(8px, 2)};
		--_shadow: #{rgba(black, 0.5)};

		gap: var(--s-gap);
		padding: var(--s-padding);
		border-radius: var(--_radius);
		box-shadow: 0 1px var(--_shadow);

		@media (min-width: $breakpoint) {
			--s-gap: #{$gap * 2};
		}

		@each $size in small, large {
			&[data-size="#{$size}"] {
				--s-padding: #{$gap};
			}
		}

		&:focus-visible {
			@include focus-ring;
		}
	}

	@if $gap == 4px {
		@debug "default gap";
	}
`;

const vue = `
	<template>
		<div class="card"><slot /></div>
	</template>

	<style scoped>
	.card {
		--_gap: 1rem;

		gap: var(--_gap);
	}

	.card :deep(a) {
		color: inherit;
	}

	:slotted(p) {
		margin: 0;
	}

	:global(.dark) .card {
		--_gap: 2rem;
	}
	</style>

	<style lang="scss">
	@mixin quiet {
		opacity: 0.5;
	}

	.notice {
		@include quiet;
	}
	</style>

	<style module>
	.panel {
		composes: surface from "./surface.module.css";
	}
	</style>
`;

const cssModule = `
	@value small from "./sizes.module.css";

	.button {
		composes: base from "./base.module.css";
		--_gap: 1rem;

		gap: var(--_gap);
	}

	:global(.dark) .button {
		--_gap: 2rem;
	}

	:local(.icon) {
		inline-size: 1em;
	}
`;

const sassModule = `
	@use "./tokens";

	@mixin quiet {
		opacity: 0.5;
	}

	.button {
		composes: base from "./base.module.scss";

		@include quiet;
	}

	:global(.dark) .button {
		opacity: 1;
	}
`;

describe("recommended in Sass, Vue and CSS Modules", () => {
	const project = temporaryProject(classRoots);

	it("passes correct files, with the parsers the README gives", async () => {
		expect(
			await lintFiles(project(), {
				"src/button.scss": sass,
				"src/card.vue": vue,
				"src/button.module.css": cssModule,
				"src/notice.module.scss": sassModule,
			}),
		).toEqual({
			[path.join("src", "button.scss")]: [],
			[path.join("src", "card.vue")]: [],
			[path.join("src", "button.module.css")]: [],
			[path.join("src", "notice.module.scss")]: [],
		});
	});

	it("still reports names no syntax has, and the Stateful CSS rules", async () => {
		const said = await lintFiles(project(), {
			"src/typo.scss": "@inclde focus-ring;\n.button { --gap: 1px; }",
			"src/typo.vue":
				"<template><div /></template>\n<style>\n.card :dep(a) { colr: red; }\n.card { --gap: 1px; }\n</style>",
			"src/typo.module.css": "@valeu small: 1px;\n.button { compose: base; }",
		});
		expect(said).toEqual({
			[path.join("src", "typo.scss")]: ["1: at-rule-no-unknown", "2: statefulcss/variable-role-prefix"],
			[path.join("src", "typo.vue")]: [
				"3: property-no-unknown",
				"3: selector-pseudo-class-no-unknown",
				"4: statefulcss/variable-role-prefix",
			],
			[path.join("src", "typo.module.css")]: ["1: at-rule-no-unknown", "2: property-no-unknown"],
		});
	});

	it("keeps CSS's value checks in a plain CSS file and a .vue file", async () => {
		const said = await lintFiles(project(), {
			"src/value.css": ".button { padding: double(2px); }",
			"src/value.vue": "<template><div /></template>\n<style>\n.card { padding: double(2px); }\n</style>",
		});
		expect(said).toEqual({
			[path.join("src", "value.css")]: ["1: declaration-property-value-no-unknown"],
			[path.join("src", "value.vue")]: ["3: declaration-property-value-no-unknown"],
		});
	});

	it("passes Sass values and v-bind() in a .vue file with the README's rules for them switched off", async () => {
		const vueValues: stylelint.Config = {
			extends: [recommended],
			overrides: [
				{ files: ["**/*.scss"], customSyntax: "postcss-scss" },
				{
					files: ["**/*.vue"],
					customSyntax: "postcss-html",
					rules: {
						"declaration-property-value-no-unknown": null,
						"value-no-invalid": null,
						"media-query-no-invalid": null,
					},
				},
			],
		};
		const code = `
			<template><div class="card" /></template>

			<style lang="scss">
			$gap: 4px;

			.card {
				--_shadow: #{rgba(black, 0.5)};
				--_ink: v-bind(color);

				box-shadow: 0 1px var(--_shadow);
				color: var(--_ink);

				@media (min-width: $gap * 100) {
					padding: $gap;
				}
			}
			</style>
		`;
		expect(await lintFiles(project(), { "src/values.vue": code }, setup)).not.toEqual({
			[path.join("src", "values.vue")]: [],
		});
		expect(await lintFiles(project(), { "src/values.vue": code }, vueValues)).toEqual({
			[path.join("src", "values.vue")]: [],
		});
	});

	it("accepts a parent selector in a Sass mixin, and still reports one with no rule around it", async () => {
		const mixin = `
			@mixin focused {
				&:focus-visible {
					outline: 2px solid red;
				}
			}

			.button {
				@include focused;
			}
		`;
		const said = await lintFiles(project(), {
			"src/mixin.scss": mixin,
			"src/mixin.vue": `<template><div class="button" /></template>\n<style lang="scss">\n${dedent(mixin)}\n</style>`,
			"src/parent.css": "& .button { color: red; }",
			"src/parent.scss": "& .button { color: red; }",
		});
		expect(said).toEqual({
			[path.join("src", "mixin.scss")]: [],
			[path.join("src", "mixin.vue")]: [],
			[path.join("src", "parent.css")]: ["1: nesting-selector-no-missing-scoping-root"],
			[path.join("src", "parent.scss")]: ["1: nesting-selector-no-missing-scoping-root"],
		});
	});

	/** CSS Modules' values, exports and imports, with nothing reading the names they declare. */
	const moduleNames = `
		@value ink: red;

		:export {
			brand: red;
		}

		:import("./base.css") {
			other: source;
		}

		.card {
			color: red;
		}
	`;
	/** The same, with the names read. */
	const moduleValues = `
		@value ink: red;

		:import("./base.css") {
			other: source;
		}

		.card {
			color: ink;
			background-color: other;
		}
	`;
	const inVueModule = (code: string): string =>
		`<template><div /></template>\n<style module>\n${dedent(code)}\n</style>`;

	it("accepts CSS Modules' @value, :export and :import(), and still reports a misspelled block", async () => {
		const typo = ":exprt {\n\tbrand: red;\n}";
		const said = await lintFiles(project(), {
			"src/names.module.css": moduleNames,
			"src/names.module.scss": moduleNames,
			"src/names.vue": inVueModule(moduleNames),
			"src/typo.module.css": typo,
			"src/typo.module.scss": typo,
			"src/typo.vue": inVueModule(typo),
		});
		const reported = (line: number) => [
			`${line + 1}: property-no-unknown`,
			`${line}: selector-pseudo-class-no-unknown`,
		];
		expect(said).toEqual({
			[path.join("src", "names.module.css")]: [],
			[path.join("src", "names.module.scss")]: [],
			[path.join("src", "names.vue")]: [],
			[path.join("src", "typo.module.css")]: reported(1),
			[path.join("src", "typo.module.scss")]: reported(1),
			[path.join("src", "typo.vue")]: reported(3),
		});
	});

	it("passes values CSS Modules name with the README's rule for them switched off", async () => {
		const files = {
			"src/values.module.css": moduleValues,
			"src/values.module.scss": moduleValues,
			"src/values.vue": inVueModule(moduleValues),
		};
		expect(await lintFiles(project(), files)).toEqual({
			[path.join("src", "values.module.css")]: [
				"8: declaration-property-value-no-unknown",
				"9: declaration-property-value-no-unknown",
			],
			[path.join("src", "values.module.scss")]: [],
			[path.join("src", "values.vue")]: [
				"10: declaration-property-value-no-unknown",
				"11: declaration-property-value-no-unknown",
			],
		});
		const moduleValuesSetup: stylelint.Config = {
			extends: [recommended],
			overrides: [
				{ files: ["**/*.scss"], customSyntax: "postcss-scss" },
				{ files: ["**/*.vue"], customSyntax: "postcss-html" },
				{
					files: ["**/*.module.css", "**/*.vue"],
					rules: { "declaration-property-value-no-unknown": null },
				},
			],
		};
		expect(await lintFiles(project(), files, moduleValuesSetup)).toEqual({
			[path.join("src", "values.module.css")]: [],
			[path.join("src", "values.module.scss")]: [],
			[path.join("src", "values.vue")]: [],
		});
	});

	it("adds nothing to compatible, which leaves syntaxes to the project's own config", () => {
		expect(compatible.overrides).toHaveLength(1);
		expect(recommended.overrides?.length).toBeGreaterThan(1);
	});
});

/** The setup the package README gives for Astro and Svelte: `postcss-html` reads their `<style>` blocks. */
const components: stylelint.Config = {
	...setup,
	overrides: [{ files: ["**/*.astro", "**/*.svelte", "**/*.vue"], customSyntax: "postcss-html" }],
};

/** A component whose parts, content and slot are written in the `<style>` given. */
const card = (style: string, limit: string, content: string, slot: string) => `
	<div class="card" data-component><h2 data-part="title">Card</h2><slot /></div>
	${style}
		@layer components {
			.card {
				padding: 1rem;
				& > ${slot} { margin: 0; }
			}
			@scope (.card) to (${limit}) {
				[data-part="title"] { font-weight: 600; }
				${content} { margin: 0; }
			}
		}
	</style>
`;

describe("recommended in Astro and Svelte components", () => {
	const project = temporaryProject(classRoots);

	it("passes the @scope limit each kind of <style> ships as the component attribute", async () => {
		const global = ":global([data-component])";
		expect(
			await lintFiles(
				project(),
				{
					"src/scoped.astro": card("<style>", global, ":global(p)", ':global([data-slot="action"])'),
					"src/global.astro": card("<style is:global>", "[data-component]", "p", '[data-slot="action"]'),
					"src/card.svelte": card(
						"<style>",
						"[data-component]",
						":global(p)",
						':global([data-slot="action"])',
					),
				},
				components,
			),
		).toEqual({
			[path.join("src", "scoped.astro")]: [],
			[path.join("src", "global.astro")]: [],
			[path.join("src", "card.svelte")]: [],
		});
	});

	it("reports a limit that doesn't ship as the component attribute", async () => {
		const global = ":global([data-component])";
		expect(
			await lintFiles(
				project(),
				{
					"src/scoped.astro": card("<style>", "[data-component]", "p", ':global([data-slot="action"])'),
					"src/global.astro": card("<style is:global>", global, "p", '[data-slot="action"]'),
					"src/card.svelte": card("<style>", global, "p", '[data-slot="action"]'),
					"src/card.vue": `<template><div></div></template>\n${card("<style scoped>", global, ":deep(p)", '[data-slot="action"]')}`,
				},
				components,
			),
		).toEqual({
			[path.join("src", "scoped.astro")]: ["8: statefulcss/parts-in-scope"],
			[path.join("src", "global.astro")]: ["8: statefulcss/parts-in-scope"],
			[path.join("src", "card.svelte")]: ["8: statefulcss/parts-in-scope"],
			[path.join("src", "card.vue")]: ["10: statefulcss/parts-in-scope"],
		});
	});
	it("counts a slot placed through :global() or :slotted() as reading the part variable the root feeds it", async () => {
		const code = `
			<div data-component="card"></div>
			<style>
				.card {
					--p-action-justify-self: start;
					& > :global([data-slot="action"]) { justify-self: var(--p-action-justify-self); }
					&[data-align="end"] { --p-action-justify-self: end; }
				}
				@scope (.card) to (:global([data-component])) {
					[data-part="footer"] { display: grid; }
				}
			</style>
		`;
		// Svelte leaves the limit as written, so it's the plain one there.
		const svelte = code.replace(":global([data-component])", "[data-component]");
		const vue = `<template><div></div></template>\n${svelte
			.replace("<style>", "<style scoped>")
			.replace(':global([data-slot="action"])', ':slotted([data-slot="action"])')}`;
		expect(
			await lintFiles(
				project(),
				{ "src/card.astro": code, "src/card.svelte": svelte, "src/card.vue": vue },
				components,
			),
		).toEqual({
			[path.join("src", "card.astro")]: [],
			[path.join("src", "card.svelte")]: [],
			[path.join("src", "card.vue")]: [],
		});
	});

	it("still warns when only a rule inside the scope reads the slot's variable", async () => {
		const code = `
			<div data-component="card"></div>
			<style>
				.card {
					--p-action-justify-self: start;
					&[data-align="end"] { --p-action-justify-self: end; }
				}
				@scope (.card) to (:global([data-component])) {
					[data-part="footer"] { display: grid; }
					:scope > :global([data-slot="action"]) { justify-self: var(--p-action-justify-self); }
				}
			</style>
		`;
		expect(await lintFiles(project(), { "src/card.astro": code }, components)).toEqual({
			[path.join("src", "card.astro")]: ["4: statefulcss/no-undeclared-state-variables"],
		});
	});

	it("warns about a slot placed without :global() in an Astro scoped <style> only", async () => {
		const global = ":global([data-component])";
		expect(
			await lintFiles(
				project(),
				{
					"src/scoped.astro": card("<style>", global, ":global(p)", '[data-slot="action"]'),
					"src/valueless.astro": card("<style>", global, ":global(p)", "[data-slot]"),
					"src/global.astro": card("<style is:global>", "[data-component]", "p", '[data-slot="action"]'),
				},
				components,
			),
		).toEqual({
			[path.join("src", "scoped.astro")]: ["6: statefulcss/parts-in-scope"],
			[path.join("src", "valueless.astro")]: ["6: statefulcss/parts-in-scope"],
			[path.join("src", "global.astro")]: [],
		});
	});

	it("reads a file's scoped and global CSS: one component lives in one of them", async () => {
		const split = `
			<template><div class="tabs" data-component></div></template>
			<style>
			.tabs {
				--p-list-gap: 0;
				&[data-size="large"] { --p-list-gap: 1rem; }
			}
			</style>
			<style scoped>
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: var(--p-list-gap); }
			}
			</style>
		`;
		// The scoped block names the root only for its pseudo-element: still the component, in the other kind of CSS.
		const pseudo = `
			<template><div class="tabs" data-component></div></template>
			<style>
			.tabs {
				--p-list-gap: 0;
				--_ink: navy;
				&[data-size="large"] { --p-list-gap: 1rem; }
			}
			</style>
			<style scoped>
			.tabs::before { content: ""; }
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: var(--p-list-gap); --_ink: inherit; color: var(--_ink); }
			}
			</style>
		`;
		// The scoped block styles the root's pseudo-element, with no scope.
		const readOnRoot = `
			<template><div class="tabs" data-component></div></template>
			<style>
			.tabs {
				--p-after-opacity: 0;
				&[data-mode="alt"] { --p-after-opacity: 1; }
			}
			</style>
			<style scoped>
			.tabs { &::after { content: ""; opacity: var(--p-after-opacity); } }
			</style>
		`;
		// A root block for another component, tagged with this one's name, doesn't hold this one's root.
		const otherRoot = `
			<template><div class="tabs" data-component></div></template>
			<style>
			/** @component tabs */
			.toolbar { color: red; }
			</style>
			<style scoped>
			/** @component panel */
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: 0; }
			}
			</style>
		`;
		// Two scoped blocks are one kind of CSS: the root block in one, the scope in the other.
		const twoScoped = `
			<template><div class="tabs" data-component></div></template>
			<style scoped>
			.tabs {
				--p-list-gap: 0;
				&[data-size="large"] { --p-list-gap: 1rem; }
			}
			</style>
			<style scoped>
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: var(--p-list-gap); }
			}
			</style>
		`;
		// A CSS Module's class is its own: the plain block's .tabs is another root.
		const module = `
			<template><div class="tabs" data-component></div></template>
			<style module>
			.tabs { color: red; }
			</style>
			<style>
			.tabs { display: grid; }
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: 0; }
			}
			</style>
		`;
		// An Astro file: the scope moved to the global block to write its limit without :global().
		const astro = `
			<div class="tabs" data-component></div>
			<style>
			.tabs { display: grid; }
			</style>
			<style is:global>
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: 0; }
			}
			</style>
		`;
		const alone = (style: string, limit: string) => `
			<div class="tabs" data-component></div>
			${style}
			@scope (.tabs) to (${limit}) {
				[data-part="list"] { gap: 0; }
			}
			</style>
		`;
		expect(
			await lintFiles(
				project(),
				{
					"src/split.vue": split,
					"src/alone.vue": `<template><div></div></template>\n${alone("<style scoped>", "[data-component]")}`,
					"src/alone.astro": alone("<style>", ":global([data-component])"),
					"src/alone.svelte": alone("<style>", "[data-component]"),
					"src/pseudo.vue": pseudo,
					"src/read-on-root.vue": readOnRoot,
					"src/other-root.vue": otherRoot,
					"src/two-scoped.vue": twoScoped,
					"src/module.vue": module,
					"src/split.astro": astro,
				},
				components,
			),
		).toEqual({
			[path.join("src", "split.vue")]: [
				"4: statefulcss/no-undeclared-state-variables",
				"10: statefulcss/no-undeclared-state-variables",
				"9: statefulcss/parts-in-scope",
			],
			[path.join("src", "alone.vue")]: ["5: statefulcss/parts-in-scope"],
			[path.join("src", "alone.astro")]: ["3: statefulcss/parts-in-scope"],
			[path.join("src", "alone.svelte")]: ["3: statefulcss/parts-in-scope"],
			[path.join("src", "pseudo.vue")]: [
				"4: statefulcss/no-undeclared-state-variables",
				"12: statefulcss/no-undeclared-state-variables",
				"12: statefulcss/no-undeclared-state-variables",
				"10: statefulcss/parts-in-scope",
			],
			[path.join("src", "read-on-root.vue")]: [
				"4: statefulcss/no-undeclared-state-variables",
				"9: statefulcss/no-undeclared-state-variables",
				"9: statefulcss/parts-in-scope",
			],
			[path.join("src", "two-scoped.vue")]: [],
			[path.join("src", "module.vue")]: [],
			[path.join("src", "split.astro")]: ["6: statefulcss/parts-in-scope"],
			[path.join("src", "other-root.vue")]: ["8: statefulcss/parts-in-scope"],
		});
	});

	it("reports a Svelte component split between its scoped and its global CSS", async () => {
		const svelte = (css: string) => `
			<div class="tabs" data-component></div>
			<style>
			${css}
			</style>
		`;
		expect(
			await lintFiles(
				project(),
				{
					// The scope moved into a :global { } block to keep its limit off the file's class.
					"src/split-block.svelte": svelte(`.tabs { display: grid; }
			:global {
				@scope (.tabs) to ([data-component]) {
					[data-part="list"] { gap: 0; }
				}
			}`),
					// The root block written global, its scope scoped.
					"src/split-root.svelte": svelte(`@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: 0; }
			}
			:global(.tabs) { display: grid; }`),
					"src/split-start.svelte": svelte(`.tabs { display: grid; }
			:global .tabs:hover { color: red; }`),
					// Wholly global, or wholly scoped with the escapes: one kind each.
					"src/global.svelte": svelte(`:global {
				.tabs { display: grid; }
				@scope (.tabs) to ([data-component]) {
					[data-part="list"] { gap: 0; }
				}
			}`),
					"src/escapes.svelte": svelte(`.tabs { display: grid; }
			.tabs :global([data-part="content"]) { margin: 0; }
			.tabs { :global { p { margin: 0; } } }
			@scope (.tabs) to ([data-component]) {
				[data-part="list"] { gap: 0; }
				:global(p) { margin: 0; }
			}`),
				},
				components,
			),
		).toEqual({
			[path.join("src", "split-block.svelte")]: ["5: statefulcss/parts-in-scope"],
			[path.join("src", "split-root.svelte")]: ["6: statefulcss/parts-in-scope"],
			[path.join("src", "split-start.svelte")]: ["4: statefulcss/parts-in-scope"],
			[path.join("src", "global.svelte")]: [],
			[path.join("src", "escapes.svelte")]: [],
		});
	});

	it("places a Svelte split at the root as written, and leaves a scoped root under a :global() ancestor alone", async () => {
		const svelte = (css: string) => `<div data-component="tabs"></div>\n<style>\n${css}\n</style>\n`;
		const splits = async (css: string) => {
			const file = path.join(project(), "src", "Tabs.svelte");
			writeFileSync(file, svelte(css));
			const { results } = await stylelint.lint({
				files: [file],
				config: components,
				cwd: project(),
				configBasedir: project(),
			});
			return (results[0]?.warnings ?? [])
				.filter((warning) => warning.text.includes("styled in both"))
				.map(({ text, line, column }) => `${line}:${column} ${/first at line (\d+)/.exec(text)?.[1] ?? ""}`);
		};
		// A multiline scope: the root's own line, first half or second.
		expect(
			await splits(`@scope (
  [data-component="tabs"]
) to ([data-component]) { [data-part="tab"] { margin: 0; } }
:global([data-component="tabs"]) { display: grid; }`),
		).toEqual(["6:9 4"]);
		expect(
			await splits(`:global([data-component="tabs"]) { display: grid; }
@scope (
  [data-component="tabs"]
) to ([data-component]) { [data-part="tab"] { margin: 0; } }`),
		).toEqual(["5:3 3"]);
		// A comment in the selector: the line where the root is written.
		expect(
			await splits(`:global( /*one
two*/ [data-component="tabs"]) { display: grid; }
[data-component="tabs"] { display: grid; }`),
		).toEqual(["5:1 4"]);
		// Svelte adds the file's class to a root after a :global() ancestor, so it's scoped.
		expect(
			await splits(`[data-component="tabs"] { display: grid; }
:global(body) [data-component="tabs"] { display: grid; }
:global(body) { [data-component="tabs"] { color: red; } }`),
		).toEqual([]);
	});

	it("names where the component's other kind of CSS starts", async () => {
		const file = path.join(project(), "src", "named.vue");
		const code = `
			<template><div class="tabs" data-component></div></template>
			<style scoped>
			@scope (.tabs) to ([data-component]) { [data-part="list"] { gap: 0; } }
			</style>
			<style>
			.tabs { display: grid; }
			</style>
		`;
		writeFileSync(file, `${dedent(code)}\n`);
		const { results } = await stylelint.lint({
			files: [file],
			config: components,
			cwd: project(),
			configBasedir: project(),
		});
		const split = results[0]?.warnings.filter((warning) => warning.rule === "statefulcss/parts-in-scope");
		expect(split?.map(({ text, line, column }) => ({ text, line, column }))).toEqual([
			{
				text: `The "tabs" component is styled in both the scoped and the global CSS of this file, first at line 3. Keep it in one. (statefulcss/parts-in-scope)`,
				line: 6,
				column: 1,
			},
		]);
	});

	it("names the line of the root in a selector list, and reads two scoped blocks as one", async () => {
		const files = {
			"list.vue": `
				<template><div class="tabs" data-component></div></template>
				<style scoped>
				.card,
				.tabs { display: grid; }
				</style>
				<style>
				.tabs { display: grid; }
				</style>
			`,
			"two-scoped-typo.vue": `
				<template><div class="tabs" data-component></div></template>
				<style scoped>
				.tabs { display: grid; }
				</style>
				<style scoped>
				@scope (.tabs) to ([data-component]) { [data-part="list"] { gap: var(--p-list-gpa); } }
				</style>
			`,
		};
		const paths = Object.entries(files).map(([name, code]) => {
			const file = path.join(project(), "src", name);
			writeFileSync(file, `${dedent(code)}\n`);
			return file;
		});
		const { results } = await stylelint.lint({
			files: paths,
			config: components,
			cwd: project(),
			configBasedir: project(),
		});
		const said = results.map((result) =>
			result.warnings.map(({ rule, line, column }) => ({ rule, line, column })),
		);
		expect(said).toEqual([
			[{ rule: "statefulcss/parts-in-scope", line: 7, column: 1 }],
			[{ rule: "statefulcss/no-undeclared-state-variables", line: 6, column: 66 }],
		]);
		expect(results[0]?.warnings[0]?.text).toContain("first at line 4.");
	});
});

describe("recommended under attribute roots", () => {
	const project = temporaryProject();

	it("doesn't call a plain class styled in both kinds of CSS a split component", async () => {
		// A wrapper styled in the scoped CSS and its rendered content in the global CSS is ordinary CSS.
		const prose = `
			<div class="prose"></div>
			<style>
			.prose { max-inline-size: 65ch; }
			</style>
			<style is:global>
			.prose pre { overflow-x: auto; }
			</style>
		`;
		expect(await lintFiles(project(), { "src/prose.astro": prose }, components)).toEqual({
			[path.join("src", "prose.astro")]: [],
		});
	});
});
