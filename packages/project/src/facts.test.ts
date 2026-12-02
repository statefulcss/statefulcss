import { defaults } from "@statefulcss/config";
import { describe, expect, it } from "vitest";

import type { Location } from "./facts.js";
import { factsFromText } from "./project.js";

const read = (file: string, text: string, settings = defaults) =>
	factsFromText("/project", `/project/${file}`, text, settings);

/** The text a place covers, on one line. */
function textAt(text: string, at: Location): string {
	const line = text.split("\n")[at.line - 1] ?? "";
	return at.line === at.endLine
		? line.slice(at.column - 1, at.endColumn - 1)
		: `${line.slice(at.column - 1)}…`;
}

describe("factsOf", () => {
	it.each([
		["css", "card.css", (css: string) => css, 0],
		["scss", "card.scss", (css: string) => `// The card\n${css}`, 1],
		[
			"astro",
			"Card.astro",
			(css: string) => `---\nconst title = "Card";\n---\n<div></div>\n<style>\n${css}</style>\n`,
			5,
		],
		[
			"vue",
			"Card.vue",
			(css: string) => `<template><div></div></template>\n<style scoped>\n${css}</style>\n`,
			2,
		],
		["svelte", "Card.svelte", (css: string) => `<div></div>\n<style>\n${css}</style>\n`, 2],
	])("places a root block and a scope in the file (%s)", async (_syntax, file, wrap, linesBefore) => {
		const css = `[data-component="card"] /* the card */ {\n\tpadding: 1rem;\n}\n@scope ([data-component="card"]) to ([data-component]) {\n\t[data-part="title"] { margin: 0; }\n}\n`;
		const text = wrap(css);
		const facts = await read(file, text);
		const [card] = facts.components;
		expect(card?.rootBlocks).toHaveLength(1);
		expect(card?.rootBlocks[0]?.at).toMatchObject({ file, line: linesBefore + 1, column: 1 });
		expect(textAt(text, card!.rootBlocks[0]!.at)).toBe('[data-component="card"]');
		expect(card?.scopes[0]?.at.line).toBe(linesBefore + 4);
		expect(textAt(text, card!.scopes[0]!.at)).toBe('([data-component="card"]) to ([data-component])');
	});

	it("says how the build isolates a root", async () => {
		const attribute = '[data-component="card"] { padding: 0; }';
		const isolation = async (file: string, text: string, settings = defaults) =>
			(await read(file, text, settings)).components[0]?.isolation;
		expect(await isolation("card.css", attribute)).toBe("none");
		expect(await isolation("card.module.css", attribute)).toBe("none");
		expect(
			await isolation("card.module.css", ".card { padding: 0; }", { ...defaults, componentRoot: "class" }),
		).toBe("hashed");
		expect(await isolation("Card.astro", `<style>${attribute}</style>`)).toBe("scoped");
		expect(await isolation("Card.astro", `<style is:global>${attribute}</style>`)).toBe("none");
		expect(await isolation("Card.vue", `<style scoped>${attribute}</style>`)).toBe("scoped");
		expect(await isolation("Card.vue", `<style>${attribute}</style>`)).toBe("none");
		expect(await isolation("Card.svelte", `<style>${attribute}</style>`)).toBe("scoped");
		// Svelte ships its global CSS without the file's class.
		expect(await isolation("Card.svelte", `<style>:global { ${attribute} }</style>`)).toBe("none");
		expect(
			await isolation("Card.svelte", `<style>:global([data-component="card"]) { padding: 0; }</style>`),
		).toBe("none");
		expect(
			await isolation("Card.svelte", `<style>:global [data-component="card"] { padding: 0; }</style>`),
		).toBe("none");
	});

	it("reads two blocks of one file with the same name as one component, as isolated as its least isolated block", async () => {
		const facts = await read(
			"Card.vue",
			`<template><div></div></template>\n<style scoped>\n[data-component="card"] { padding: 0; }\n</style>\n<style>\n[data-component="card"]:hover { opacity: 1; }\n</style>\n`,
		);
		expect(facts.components).toHaveLength(1);
		expect(facts.components[0]?.isolation).toBe("none");
		expect(facts.components[0]?.rootBlocks.map((block) => [block.at.line, block.isolation])).toEqual([
			[3, "scoped"],
			[6, "none"],
		]);
	});

	it("keeps no object from core, so the facts are JSON", async () => {
		const facts = await read("card.css", '[data-component="card"] { padding: 0; }');
		expect(JSON.parse(JSON.stringify(facts))).toEqual(facts);
	});

	it("lists a file it can't parse, with the parser's place", async () => {
		const facts = await read("card.css", '[data-component="card"] {\n\tpadding: 0;\n');
		expect(facts.notRead).toMatchObject({
			reason: "syntax-error",
			at: { file: "card.css", line: 1, column: 1 },
		});
		expect(facts.components).toEqual([]);
	});

	it("lists a file with no parser for its extension", async () => {
		const facts = await read("card.less", ".card { }");
		expect(facts.notRead).toMatchObject({ reason: "no-parser" });
	});

	it("counts places after a byte order mark as editors do", async () => {
		const bom = "\uFEFF";
		const css = '[data-component="card"] { padding: 0; }';
		const inCss = await read("card.css", `${bom}${css}`);
		expect(inCss.components[0]?.rootBlocks[0]?.at).toMatchObject({ line: 1, column: 1, endColumn: 24 });
		const inVue = await read("Card.vue", `${bom}<style scoped>\r\n  ${css}\r\n</style>\r\n`);
		expect(inVue.components[0]?.rootBlocks[0]?.at).toMatchObject({ line: 2, column: 3, endColumn: 26 });
	});

	it("counts a lone carriage return as a line end, as editors do", async () => {
		const facts = await read("card.css", '/* card */\r  [data-component="card"] { padding: 0; }');
		expect(facts.components[0]?.rootBlocks[0]?.at).toMatchObject({ line: 2, column: 3 });
	});

	it.each([
		"@media (width >= 40rem) { display: grid; }",
		"@container (inline-size >= 40rem) { display: grid; }",
		"@supports (display: grid) { display: grid; }",
		"@layer components { display: grid; }",
		'&[data-size="large"] { padding: 2rem; }',
		"&:hover { opacity: 0.8; }",
		'[dir="rtl"] & { padding: 0; }',
		'& > [data-slot="action"] { margin: 0; }',
	])("counts a root rule that holds only %s as a root block", async (inside) => {
		const facts = await read("card.css", `[data-component="card"] {\n\t${inside}\n}\n`);
		expect(facts.components[0]?.rootBlocks.map((block) => block.at.line)).toEqual([1]);
	});

	it.each([
		[':is([data-component="card"]) { color: red; }', 1],
		[':where([data-component="card"]):hover { color: red; }', 1],
		[':is([data-component="card"]) [data-part="title"] { color: red; }', 0],
		[
			'[data-component="card"] > [data-slot="action"], [data-component="card"][data-compact] { margin: 0; }',
			1,
		],
	])("reads %s as %i root block", async (css, count) => {
		const facts = await read("card.css", css);
		expect(facts.components[0]?.rootBlocks ?? []).toHaveLength(count);
	});

	it("counts only rules that style the root as root blocks", async () => {
		const facts = await read(
			"card.css",
			'[data-component="card"] [data-part="title"] { color: red; }\n[data-component="card"]::before { content: ""; }\n',
		);
		expect(facts.components[0]?.rootBlocks).toEqual([]);
	});

	it("keeps each root block's own form and isolation", async () => {
		const facts = await read(
			"card.module.css",
			'.card { padding: 0; }\n[data-component="card"] { margin: 0; }\n',
			{ ...defaults, componentRoot: "class" },
		);
		expect(facts.components[0]?.rootBlocks.map((block) => [block.identity, block.isolation])).toEqual([
			[{ kind: "class", className: "card" }, "hashed"],
			[{ kind: "attribute", value: "card" }, "none"],
		]);
	});
});

describe("factsOf, doc comments", () => {
	it("gives a component its doc comment: title, description and tags", async () => {
		const text = [
			"/**",
			" * Card",
			" * @component card",
			" * @description A box for one topic,",
			" *   with a title.",
			" * @sets --library-gap",
			" * @reads --script-width",
			" * @queries --q-page-columns-outline",
			" * @since 1.0",
			" */",
			".card { padding: 0; }",
		].join("\n");
		const [card] = (await read("card.css", text)).components;
		expect(card?.doc).toEqual({
			title: "Card",
			description: "A box for one topic, with a title.",
			queries: ["--q-page-columns-outline"],
			sets: ["--library-gap"],
			reads: ["--script-width"],
			tags: [
				{ name: "component", value: "card" },
				{ name: "description", value: "A box for one topic, with a title." },
				{ name: "sets", value: "--library-gap" },
				{ name: "reads", value: "--script-width" },
				{ name: "queries", value: "--q-page-columns-outline" },
				{ name: "since", value: "1.0" },
			],
			at: { file: "card.css", line: 1, column: 1, endLine: 10, endColumn: 4 },
		});
	});

	it("has no doc for a component without a comment, and marks an untagged class's", async () => {
		expect((await read("card.css", '[data-component="card"] { padding: 0; }')).components[0]?.doc).toBe(
			undefined,
		);
		const [note] = (await read("note.css", "/** Note */\n.note { padding: 0; }")).components;
		expect(note?.doc?.untaggedClass).toBe(true);
	});
});

describe("factsOf, attributes and pseudo-states", () => {
	const short = (at: readonly Location[]) => at.map((one) => `${one.line}:${one.column}`);
	const text = [
		'[data-component="tabs"] {',
		'\t&[data-size="small"], &[data-size="large"] { gap: 0; }',
		'\t&:not([data-size="medium"]) { gap: 1px; }',
		'\t&[data-orientation^="vert"] { gap: 2px; }',
		"\t&[data-loading] { opacity: 0.5; }",
		"\t&:hover, &:focus-visible { color: red; }",
		'\t&:has(> [data-part="input"]:checked) { color: blue; }',
		'\t[data-dir="rtl"] & { margin: 0; }',
		'\t&:not(:disabled) [data-part="tab"]:hover::after { opacity: 1; }',
		'\t& [data-part="tab"][aria-selected="true"] { color: green; }',
		"\t&:is(:hover, [data-open]) { color: pink; }",
		"}",
	].join("\n");

	it("lists each attribute on each element, with its values, and leaves out what comes before the root", async () => {
		const [tabs] = (await read("tabs.css", text)).components;
		expect(
			tabs?.attributes.map((one) => [
				one.on,
				one.name,
				one.kind,
				one.presence,
				one.values,
				one.open,
				short(one.at),
			]),
		).toEqual([
			[
				{ kind: "root" },
				"data-size",
				"variant",
				false,
				["small", "large", "medium"],
				false,
				["2:3", "2:25", "3:8"],
			],
			[{ kind: "root" }, "data-orientation", "variant", false, [], true, ["4:3"]],
			[{ kind: "root" }, "data-loading", "state", true, [], false, ["5:3"]],
			[{ kind: "part", name: "tab" }, "aria-selected", "state", false, ["true"], false, ["10:21"]],
			[{ kind: "root" }, "data-open", "state", true, [], false, ["11:15"]],
		]);
	});

	it("lists each pseudo-class state on the element it's written on, a :has() whole", async () => {
		const [tabs] = (await read("tabs.css", text)).components;
		expect(tabs?.pseudoStates.map((one) => [one.on, one.text, one.group, short(one.at)])).toEqual([
			[{ kind: "root" }, ":hover", "interaction", ["6:3", "11:7"]],
			[{ kind: "root" }, ":focus-visible", "interaction", ["6:12"]],
			[{ kind: "root" }, ':has(> [data-part="input"]:checked)', "semantic", ["7:3"]],
			[{ kind: "root" }, ":disabled", "blocking", ["9:8"]],
			[{ kind: "part", name: "tab" }, ":hover", "interaction", ["9:36"]],
		]);
	});

	it("reads a :has() with a list as one state", async () => {
		const [card] = (
			await read("card.css", '[data-component="card"]:has(> :checked, > :disabled) { gap: 0; }')
		).components;
		expect(card?.pseudoStates.map((one) => [one.text, one.at[0]?.column])).toEqual([
			[":has(> :checked, > :disabled)", 24],
		]);
	});

	it("keys content on the way as it's keyed when it's the subject", async () => {
		const R = '[data-component="card"]';
		const [card] = (
			await read(
				"card.css",
				`${R} p[data-x]:hover { gap: 0; }\n${R} p[data-x]:hover > [data-part="b"] { gap: 0; }`,
			)
		).components;
		expect(card?.attributes.map((one) => [one.on, one.at.length])).toEqual([
			[{ kind: "other", key: `${R} p` }, 2],
		]);
		expect(card?.pseudoStates.map((one) => [one.on, one.at.length])).toEqual([
			[{ kind: "other", key: `${R} p` }, 2],
		]);
	});

	it("gives an attribute one kind, whatever order its uses come in", async () => {
		const R = '[data-component="card"]';
		for (const text of [`${R}[data-x=a] {}\n${R}[data-x] {}`, `${R}[data-x] {}\n${R}[data-x=a] {}`]) {
			const [card] = (await read("card.css", text)).components;
			expect(card?.attributes.map((one) => one.kind)).toEqual(["state"]);
		}
	});

	it("keeps what a selector asks on the way to :global()", async () => {
		const text = [
			"<style>",
			'[data-component="card"] { &[data-ready]:hover > [data-part="item"] > :global(p) { color: red; } }',
			"</style>",
		].join("\n");
		const [card] = (await read("Card.astro", text)).components;
		expect(card?.attributes.map((one) => [one.on, one.name])).toEqual([[{ kind: "root" }, "data-ready"]]);
		expect(card?.pseudoStates.map((one) => [one.on, one.text])).toEqual([[{ kind: "root" }, ":hover"]]);
	});

	it("leaves out what an untagged class asks about under attribute roots", async () => {
		const [card] = (
			await read(
				"card.css",
				'[data-component="card"]:hover { opacity: 1; }\n.card[data-open] { opacity: 0; }',
			)
		).components;
		expect(card?.attributes).toEqual([]);
		expect(card?.pseudoStates.map((one) => one.text)).toEqual([":hover"]);
	});

	it("leaves out an untagged class's selector in a list, and in a scope", async () => {
		const [listed] = (
			await read("card.css", '.card[data-bad]:checked, [data-component="card"][data-good]:hover { gap: 0; }')
		).components;
		expect(listed?.attributes.map((one) => one.name)).toEqual(["data-good"]);
		expect(listed?.pseudoStates.map((one) => one.text)).toEqual([":hover"]);
		const [scoped] = (await read("card.css", "@scope (.card) { :scope[data-x]:hover { gap: 0; } }"))
			.components;
		expect([scoped?.attributes, scoped?.pseudoStates]).toEqual([[], []]);
	});
});

describe("factsOf, parts and slots", () => {
	const short = (at: readonly Location[]) => at.map((one) => `${one.line}:${one.column}-${one.endColumn}`);

	it("lists every part and slot a component names, and says which parts are only named in :has()", async () => {
		const text = [
			'[data-component="field"] {',
			'\t[data-part="label"] { color: red; }',
			'\t&:has([data-part="input"]:disabled) { opacity: 0.5; }',
			'\t> [data-part="footer"] > [data-slot="action"] { margin: 0; }',
			'\t[data-part="label"]:hover { color: blue; }',
			"}",
			'@scope ([data-component="field"]) to ([data-component]) { [data-slot="hint"] { color: gray; } }',
		].join("\n");
		const [field] = (await read("field.css", text)).components;
		expect(field?.parts.map((one) => [one.name, one.styled, short(one.at)])).toEqual([
			["label", true, ["2:2-21", "5:2-21"]],
			["input", false, ["3:8-27"]],
			["footer", true, ["4:4-24"]],
		]);
		expect(field?.slots.map((one) => [one.name, short(one.at)])).toEqual([
			["action", ["4:27-47"]],
			["hint", ["7:59-77"]],
		]);
	});

	it("keeps the parts and slots on the way to what :global() selects", async () => {
		const text = [
			"<style>",
			"[data-component=card] {",
			"  [data-part=body] > [data-slot=action] {",
			"    :global(.icon) { color: red }",
			"  }",
			"}",
			"</style>",
		].join("\n");
		const [card] = (await read("Card.svelte", text)).components;
		expect(card?.parts.map((one) => [one.name, one.styled, short(one.at)])).toEqual([
			["body", true, ["3:3-19"]],
		]);
		expect(card?.slots.map((one) => [one.name, short(one.at)])).toEqual([["action", ["3:22-40"]]]);
	});

	it("reads a slot reached through a framework's escape", async () => {
		const astro =
			'<style>\n[data-component="page-columns"] { & > :global([data-slot="sidebar"]) { grid-column: 1; } }\n</style>';
		const [columns] = (await read("PageColumns.astro", astro)).components;
		expect(columns?.slots.map((one) => one.name)).toEqual(["sidebar"]);
		const vue =
			'<template><div></div></template>\n<style scoped>\n[data-component="card"] { & > :deep([data-slot="header"]) { margin: 0; } & > :slotted([data-slot="footer"]) { margin: 0; } }\n</style>';
		const [card] = (await read("Card.vue", vue)).components;
		expect(card?.slots.map((one) => one.name)).toEqual(["header", "footer"]);
		const listed =
			'<style>\n[data-component="card"] { :global([data-slot="x"], .y) { color: red; } }\n</style>';
		expect((await read("Card.astro", listed)).components[0]?.slots).toEqual([]);
	});

	it("leaves out the parts an untagged class names under attribute roots", async () => {
		const [card] = (
			await read(
				"card.css",
				'.card [data-part="x"] { gap: 0; }\n[data-component="card"] [data-part="y"] { gap: 0; }',
			)
		).components;
		expect(card?.parts.map((one) => one.name)).toEqual(["y"]);
	});
});

describe("factsOf, containers and tokens", () => {
	const text = [
		":root { --t-space-1: 4px; --t-color-ink: black; }",
		'[data-theme="espresso"] { --t-color-ink: brown; }',
		'[data-component="page-columns"] { container: page-columns / inline-size; }',
		'[data-component="layout"] { container-type: size; container-name: main side; }',
		'[data-component="layout"] [data-part="aside"] { container-name: var(--x); }',
		".utility { container-name: none; }",
	].join("\n");

	it("lists each container name with its type and who declares it", async () => {
		const facts = await read("x.css", text);
		expect(
			facts.containers.map((one) => [one.name, one.type, one.component, one.on, textAt(text, one.at)]),
		).toEqual([
			[
				"page-columns",
				"inline-size",
				"page-columns",
				{ kind: "root" },
				"container: page-columns / inline-size",
			],
			["main", "size", "layout", { kind: "root" }, "container-name: main side"],
			["side", "size", "layout", { kind: "root" }, "container-name: main side"],
		]);
	});

	it("reads a container's name without its type, and its type only from the first container-type", async () => {
		const containers = async (css: string) =>
			(await read("x.css", css)).containers.map((one) => [one.name, one.type]);
		expect(await containers("main { container: literal / var(--kind); }")).toEqual([["literal", undefined]]);
		expect(
			await containers("aside { container-type: var(--kind); container-type: size; container-name: first; }"),
		).toEqual([["first", undefined]]);
		expect(await containers("main { container-name: my\\ box; }")).toEqual([["my\\ box", undefined]]);
	});

	it("keeps an escaped slash and a no-break space inside a name, and leaves an inherited type unknown", async () => {
		const containers = async (css: string) =>
			(await read("x.css", css)).containers.map((one) => [one.name, one.type]);
		expect(await containers("main { container-name: my\\/box; container-type: size; }")).toEqual([
			["my\\/box", "size"],
		]);
		expect(await containers("main { container-name: foo\u00a0bar; }")).toEqual([["foo\u00a0bar", undefined]]);
		expect(await containers("main { container-name: layout; container-type: inherit; }")).toEqual([
			["layout", undefined],
		]);
	});

	it("names no container with a CSS-wide keyword", async () => {
		const facts = await read(
			"x.css",
			"section { container-name: inherit; container: initial; container-name: unset; container: revert; container: revert-layer; }",
		);
		expect(facts.containers).toEqual([]);
	});

	it("gives each element of a selector list its own type", async () => {
		const facts = await read(
			"x.css",
			"main { container-type: size; } aside { container-type: inline-size; } main, aside { container-name: panel; }",
		);
		expect(facts.containers.map((one) => [one.name, one.type])).toEqual([
			["panel", "size"],
			["panel", "inline-size"],
		]);
	});

	it("doesn't give an untagged class the type its component declares", async () => {
		const facts = await read(
			"x.css",
			'[data-component="card"] { container-type: size; }\n.card { container-name: box; }',
		);
		expect(facts.containers.map((one) => [one.name, one.type, one.component])).toEqual([
			["box", undefined, undefined],
		]);
	});

	it("lists a token once for each theme a selector list names", async () => {
		const facts = await read("x.css", '[data-theme="day"], [data-theme="night"] { --t-list: 1; }');
		expect(facts.tokens.map((one) => [one.name, one.theme])).toEqual([
			["--t-list", "day"],
			["--t-list", "night"],
		]);
	});

	it("lists each token a global element declares, with its theme", async () => {
		const facts = await read("x.css", text);
		expect(facts.tokens.map((one) => [one.name, one.theme, textAt(text, one.at)])).toEqual([
			["--t-space-1", undefined, "--t-space-1: 4px"],
			["--t-color-ink", undefined, "--t-color-ink: black"],
			["--t-color-ink", "espresso", "--t-color-ink: brown"],
		]);
	});
});

describe("factsOf, what writes a query variable", () => {
	const writesOf = async (css: string, file = "x.css") => {
		const facts = await read(file, css);
		return (facts.components[0]?.queryVariables ?? facts.globalQueryVariables).flatMap((variable) =>
			variable.writes.map((write) => ({
				value: write.value,
				when: write.when,
				line: write.at.line,
				untaggedClass: write.untaggedClass,
			})),
		);
	};
	const root = { kind: "root" } as const;

	it("reads the design's example: a private's values and each write's container", async () => {
		const css = [
			'[data-component="page-columns"] {',
			"  --_medium-outline: visible;",
			"  &[data-sidebar] { --_medium-outline: hidden; }",
			"  @container page-columns (inline-size >= 54rem) { --q-page-columns-outline: var(--_medium-outline); }",
			"  @container page-columns (inline-size >= 72rem) { --q-page-columns-outline: visible; }",
			"}",
		].join("\n");
		expect(await writesOf(css)).toEqual([
			{
				value: {
					kind: "private",
					name: "--_medium-outline",
					values: [
						{ kind: "literal", text: "visible", when: [] },
						{
							kind: "literal",
							text: "hidden",
							when: [
								{
									kind: "selector",
									on: root,
									text: "[data-sidebar]",
									attributes: ["data-sidebar"],
									pseudoClasses: [],
									has: false,
								},
							],
						},
					],
				},
				when: [{ kind: "container", name: "page-columns", params: "(inline-size >= 54rem)" }],
				line: 4,
			},
			{
				value: { kind: "literal", text: "visible" },
				when: [{ kind: "container", name: "page-columns", params: "(inline-size >= 72rem)" }],
				line: 5,
			},
		]);
	});

	it("lists the at-rules around a write, outermost first, then its selector's conditions", async () => {
		const css = [
			'[data-component="tabs"] {',
			"  @media (width >= 40rem) { @supports (display: grid) { &:hover:not(:disabled) { --q-tabs-x: a; } } }",
			'  [data-dir="rtl"] &:has([data-part="input"]:checked) { --q-tabs-x: b; }',
			"  @starting-style { --q-tabs-x: c; }",
			"}",
		].join("\n");
		const [first, second, third] = await writesOf(css);
		expect(
			first?.when.map((cause) => [
				cause.kind,
				"params" in cause ? cause.params : "text" in cause ? cause.text : "",
			]),
		).toEqual([
			["media", "(width >= 40rem)"],
			["supports", "(display: grid)"],
			["selector", ":hover"],
			["selector", ":not(:disabled)"],
		]);
		expect(second?.when).toEqual([
			{
				kind: "selector",
				on: "context",
				text: '[data-dir="rtl"]',
				attributes: ["data-dir"],
				pseudoClasses: [],
				has: false,
			},
			{
				kind: "selector",
				on: root,
				text: ':has([data-part="input"]:checked)',
				attributes: ["data-part"],
				pseudoClasses: [":checked"],
				has: true,
			},
		]);
		expect(third?.when).toEqual([{ kind: "starting-style" }]);
	});

	it("reads style queries, and makes a query with `or` one unknown cause", async () => {
		const css = [
			'[data-component="tab"] {',
			"  @container not style(--q-tabs-blocked: true) { --q-tab-x: a; }",
			"  @container style(--q-tabs-blocked: true) or style(--q-y) { --q-tab-x: b; }",
			"  @container card (width > 1px) and style(--q-z) { --q-tab-x: c; }",
			"}",
		].join("\n");
		expect((await writesOf(css)).map((write) => write.when)).toEqual([
			[{ kind: "style-query", name: "--q-tabs-blocked", value: "true", negated: true, container: undefined }],
			[{ kind: "unknown", text: "@container style(--q-tabs-blocked: true) or style(--q-y)" }],
			[
				{ kind: "container", name: "card", params: "(width > 1px) and style(--q-z)" },
				{ kind: "style-query", name: "--q-z", value: undefined, negated: false, container: "card" },
			],
		]);
	});

	it("reads a value as a literal, a private followed through another, or unread", async () => {
		const css = [
			'[data-component="card"] {',
			"  --_b: wide;",
			"  &[data-compact] { --_b: narrow; }",
			"  --_a: var(--_b);",
			"  --q-card-a: var(--_a);",
			"  &:hover { --q-card-a: calc(1px + 2px); }",
			"  &:focus { --q-card-a: var(--_a, x); }",
			"}",
		].join("\n");
		const [a, b, c] = await writesOf(css);
		expect(a?.value).toEqual({
			kind: "private",
			name: "--_a",
			values: [
				{ kind: "literal", text: "wide", when: [] },
				{ kind: "literal", text: "narrow", when: [expect.objectContaining({ text: "[data-compact]" })] },
			],
		});
		expect(b?.value).toEqual({ kind: "unread", text: "calc(1px + 2px)" });
		expect(c?.value).toEqual({ kind: "unread", text: "var(--_a, x)" });
		expect((await writesOf('[data-component="card"] { --q-card-a: #{$x}; }', "card.scss"))[0]?.value).toEqual(
			{ kind: "unread", text: "#{$x}" },
		);
	});

	it("splits a container's name from its condition, and reads only what it understands", async () => {
		const causes = async (params: string) =>
			(await writesOf(`[data-component="card"] { @container ${params} { --q-card-x: a; } }`))[0]?.when;
		expect(await causes("style-wrapper (width > 1px)")).toEqual([
			{ kind: "container", name: "style-wrapper", params: "(width > 1px)" },
		]);
		expect(await causes("my\\ box (width > 1px)")).toEqual([
			{ kind: "container", name: "my\\ box", params: "(width > 1px)" },
		]);
		expect(await causes("NOT (width > 1px)")).toEqual([
			{ kind: "unknown", text: "@container NOT (width > 1px)" },
		]);
		for (const params of [
			"(width > 2px) or (height > 2px)",
			"not ((width > 1px) and (height > 1px))",
			"style(color: red)",
			"scroll-state(stuck: top)",
		])
			expect(await causes(params)).toEqual([{ kind: "unknown", text: `@container ${params}` }]);
		expect(await causes("(style(--q-x))")).toEqual([
			{ kind: "style-query", name: "--q-x", value: undefined, negated: false, container: undefined },
		]);
		expect(await causes("notes style(--q-x)")).toEqual([
			{ kind: "style-query", name: "--q-x", value: undefined, negated: false, container: "notes" },
		]);
	});

	it("makes a sibling before the element, and an extra class, unknown causes", async () => {
		const [sibling] = await writesOf(
			'[data-component="card"] { & [data-part="a"][data-x] + [data-part="b"] { --q-card-x: a; } }',
		);
		expect(sibling?.when).toEqual([{ kind: "unknown", text: '[data-part="a"][data-x] +' }]);
		const [extra] = await writesOf('[data-component="card"] { & [data-part="a"].extra { --q-card-x: a; } }');
		expect(extra?.when.map((cause) => cause.kind)).toEqual(["unknown"]);
	});

	it("makes a global element's own selector a cause when it reads an attribute", async () => {
		expect((await writesOf("@media print { html[data-theme] { --q-page-x: on; } }"))[0]?.when).toEqual([
			{ kind: "media", params: "print" },
			{
				kind: "selector",
				on: { kind: "other", key: "html[data-theme]" },
				text: "html[data-theme]",
				attributes: ["data-theme"],
				pseudoClasses: [],
				has: false,
			},
		]);
		expect((await writesOf(":root { --q-page-x: on; }"))[0]?.when).toEqual([]);
	});

	it("reads a private's causes on the element that writes it, and keeps what isn't a plain word unread", async () => {
		const [write] = await writesOf(
			'[data-component="card"] { &:hover { --_x: yes; } [data-part="item"] { --q-card-x: var(--_x); } }',
		);
		expect(write?.value).toEqual({
			kind: "private",
			name: "--_x",
			values: [
				{
					kind: "literal",
					text: "yes",
					when: [expect.objectContaining({ on: { kind: "root" }, text: ":hover" })],
				},
				// Nothing writes it when the root isn't hovered: what it holds then isn't known.
				{ kind: "unread", text: "var(--_x)", when: [] },
			],
		});
		const values = async (css: string) => {
			const [one] = await writesOf(`[data-component="card"] { ${css} }`);
			return one?.value.kind === "private"
				? one.value.values.map((value) => [value.kind, value.text])
				: one?.value;
		};
		expect(await values("--_x: var(--_y); --q-card-x: var(--_x);")).toEqual([["unread", "var(--_y)"]]);
		expect(await values("--_x: var(--t-size); --q-card-x: var(--_x);")).toEqual([
			["unread", "var(--t-size)"],
		]);
		expect(await values("--_café: yes; --q-card-x: var(--_café);")).toEqual([["literal", "yes"]]);
		expect(await values("--q-card-x: \u00a0ok\u00a0;")).toEqual({ kind: "unread", text: "\u00a0ok\u00a0" });
	});

	it("never gives a value the CSS doesn't settle", async () => {
		const values = async (css: string, file = "x.css") => {
			const [one] = await writesOf(css, file);
			return one?.value.kind === "private"
				? one.value.values.map((value) => [value.kind, value.text, value.when.length])
				: one?.value;
		};
		const R = '[data-component="card"]';
		const P = '[data-part="item"]';
		// A keyword every property takes says the value comes from elsewhere.
		expect(await values(`${R} { --q-card-x: inherit; }`)).toEqual({ kind: "unread", text: "inherit" });
		expect(await values(`${R} { --_v: wide; ${P} { --_v: inherit; --q-card-x: var(--_v); } }`)).toEqual([
			["unread", "inherit", 0],
		]);
		// A part's override in a state: otherwise the part inherits what the root has.
		expect(
			await values(`${R} { --_v: base; ${P} { &[data-special] { --_v: special; } --q-card-x: var(--_v); } }`),
		).toEqual([
			["literal", "special", 1],
			["unread", "var(--_v)", 0],
		]);
		// An untagged class's write is no component's under attribute roots.
		expect(await values(`.card { --_a: wide; } ${R} { --q-card-x: var(--_a); }`)).toEqual([
			["unread", "var(--_a)", 0],
		]);
		// An `@include` beside the private may write it.
		expect(
			await values(`${R} { --_v: narrow; @include wider; --q-card-x: var(--_v); }`, "card.scss"),
		).toEqual([
			["literal", "narrow", 0],
			["unread", "@include", 0],
		]);
	});

	it("reads a global private on every global element, a theme included", async () => {
		const [write] = await writesOf(
			':root { --_a: day; --q-page: var(--_a); } :root[data-theme="night"] { --_a: night; }',
		);
		expect(
			write?.value.kind === "private" &&
				write.value.values.map((value) => [
					value.text,
					value.when.map((cause) => ("text" in cause ? cause.text : "")),
				]),
		).toEqual([
			["day", []],
			["night", [':root[data-theme="night"]']],
		]);
	});

	it("makes what nothing can watch an unknown cause", async () => {
		const R = '[data-component="card"]';
		const kinds = async (css: string) =>
			(await writesOf(css))[0]?.when.map((cause) => [cause.kind, "text" in cause ? cause.text : ""]);
		expect(await kinds(`${R} { dialog & { --q-card-x: on; } }`)).toEqual([["unknown", "dialog"]]);
		expect(
			await kinds(`${R} {} @scope (${R}) to ([data-frozen]) { [data-part="item"] { --q-card-x: on; } }`),
		).toEqual([["unknown", "@scope (" + R + ") to ([data-frozen])"]]);
		expect(await kinds(`${R}:has(+ [aria-expanded=true]) { --q-card-x: on; }`)).toEqual([
			["unknown", ":has(+ [aria-expanded=true])"],
		]);
		expect(await kinds(`${R} { @container anchored(fallback: none) { --q-card-x: on; } }`)).toEqual([
			["unknown", "@container anchored(fallback: none)"],
		]);
		const [hasClass] = await writesOf(`${R}:has(.selected) { --q-card-x: on; }`);
		expect(hasClass?.when[0]).toMatchObject({ kind: "selector", attributes: ["class"], has: true });
	});

	it("counts every rule of a tagged class as the component's", async () => {
		const text = [
			"/**",
			" * Button",
			" * @component button",
			" */",
			".button { --_ready: false; --q-button-ready: var(--_ready); }",
			".button[data-active] { --_ready: true; }",
		].join("\n");
		const [button] = (await read("button.css", text)).components;
		expect(button?.attributes.map((one) => one.name)).toEqual(["data-active"]);
		const [write] = button?.queryVariables[0]?.writes ?? [];
		expect(write?.value.kind === "private" && write.value.values.map((one) => one.text)).toEqual([
			"false",
			"true",
		]);
	});

	it("finds what comes before the root however the root is written", async () => {
		const kinds = async (css: string) =>
			(await writesOf(css)).map((write) =>
				write.when.map((cause) => [cause.kind, "text" in cause ? cause.text : ""]),
			);
		expect(
			await kinds("[data-component='card'] { --q-card-x: false; dialog & { --q-card-x: true; } }"),
		).toEqual([[], [["unknown", "dialog"]]]);
		expect(await kinds(':where([data-component="card"]) { --q-card-x: false; }')).toEqual([[]]);
		// Core joins the plain class and the attribute root; the selector writes the attribute.
		expect(await kinds('.card { color: red; }\ndialog [data-component="card"] { --q-card-x: yes; }')).toEqual(
			[[["unknown", "dialog"]]],
		);
	});

	it("makes a type, an id or a class on the root, or content before a part, an unknown cause", async () => {
		const kinds = async (css: string) =>
			(await writesOf(css)).map((write) => write.when.map((cause) => cause.kind));
		expect(
			await kinds(
				'[data-component="button"] { --q-button-link: false; } a[data-component="button"] { --q-button-link: true; } #hero[data-component="button"] { --q-button-link: hero; }',
			),
		).toEqual([[], ["unknown"], ["unknown"]]);
		expect(
			await kinds(
				'[data-component="card"] { display: grid; } @scope ([data-component="card"]) to ([data-component]) { [data-part="body"] { --q-card-body: closed; } .is-expanded [data-part="body"] { --q-card-body: open; } }',
			),
		).toEqual([[], ["unknown"]]);
	});

	it("reads a write on `:global(…) &` as the root's, waiting for an unknown cause", async () => {
		const text = [
			"<style>",
			'[data-component="card"] {',
			"  --_tone: light;",
			'  :global([data-color-scheme="dark"]) & { --_tone: dark; --q-card-direct: dark; }',
			"  --q-card-tone: var(--_tone);",
			"  --q-card-direct: light;",
			"}",
			"</style>",
		].join("\n");
		const [card] = (await read("Card.astro", text)).components;
		const values = (name: string) =>
			card?.queryVariables
				.find((one) => one.name === name)
				?.writes.map((write) => [
					write.value.kind === "private" ? write.value.values.map((one) => one.text) : write.value.text,
					write.when.map((cause) => cause.kind),
				]);
		expect(values("--q-card-tone")).toEqual([[["light", "dark"], []]]);
		expect(values("--q-card-direct")).toEqual([
			["dark", ["unknown"]],
			["light", []],
		]);
	});

	it("reads a private written only through `:global(…) &`", async () => {
		const text = [
			"<style>",
			'[data-component="card"] { --q-card-x: var(--_x); :global(.dark) & { --_x: dark; } }',
			"</style>",
		].join("\n");
		const [card] = (await read("Card.astro", text)).components;
		const [write] = card?.queryVariables[0]?.writes ?? [];
		expect(
			write?.value.kind === "private" &&
				write.value.values.map((one) => [one.kind, one.text, one.when.map((cause) => cause.kind)]),
		).toEqual([
			["literal", "dark", ["unknown"]],
			["unread", "var(--_x)", []],
		]);
	});

	it("doesn't loop on a global private that reads itself in every theme", async () => {
		const themes = Array.from({ length: 12 }, (_, index) => `[data-theme="t${index}"] { --_a: var(--_a); }`);
		const started = performance.now();
		const [write] = await writesOf([":root { --_a: light; --q-mode: var(--_a); }", ...themes].join("\n"));
		expect(performance.now() - started).toBeLessThan(1000);
		expect(write?.value.kind === "private" && write.value.values.map((one) => one.text)).toContain("light");
	});

	it("marks only the untagged class's selector of a list", async () => {
		const writes = await writesOf('.card:hover, [data-component="card"]:focus { --q-card-x: on; }');
		expect(writes.map((write) => write.untaggedClass)).toEqual([true, undefined]);
	});

	it("gives each selector of a list its own write, at the same place", async () => {
		const writes = await writesOf(
			'[data-component="card"]:hover, [data-component="card"]:focus { --q-card-a: on; }',
		);
		expect(
			writes.map((write) => [write.line, write.when.map((cause) => ("text" in cause ? cause.text : ""))]),
		).toEqual([
			[1, [":hover"]],
			[1, [":focus"]],
		]);
	});

	it("reads a global element's writes the same way", async () => {
		const writes = await writesOf("@media (width >= 40rem) { :root { --q-page-wide: true; } }");
		expect(writes).toEqual([
			{
				value: { kind: "literal", text: "true" },
				when: [{ kind: "media", params: "(width >= 40rem)" }],
				line: 1,
			},
		]);
	});
});

describe("factsOf, variables", () => {
	const short = (at: Location) => `${at.line}:${at.column}`;

	it("lists the --c-* a component reads, once for each declaration and element", async () => {
		const text = [
			'[data-component="card"] {',
			"\t--s-gap: var(--c-card-gap, 1rem);",
			"\tpadding: var(--c-card-padding) var(--c-card-padding);",
			"}",
			'[data-component="card"]:hover, [data-component="card"]:focus-within {',
			"\tcolor: var(--c-card-accent);",
			"}",
			'[data-component="card"] [data-part="title"] { margin: var(--c-card-title-gap); }',
		].join("\n");
		const [card] = (await read("card.css", text)).components;
		expect(
			card?.componentVariables.map((one) => [one.name, one.on, one.property, one.fallback, short(one.at)]),
		).toEqual([
			["--c-card-gap", { kind: "root" }, "--s-gap", "1rem", "2:2"],
			["--c-card-padding", { kind: "root" }, "padding", undefined, "3:2"],
			["--c-card-accent", { kind: "root" }, "color", undefined, "6:2"],
			["--c-card-title-gap", { kind: "part", name: "title" }, "margin", undefined, "8:47"],
		]);
	});

	it("lists a name read twice in one declaration once for each fallback", async () => {
		const text =
			'[data-component="card"] { margin: var(--c-card-gap) var(--c-card-gap, 2px) var(--c-card-gap); }';
		const [card] = (await read("card.css", text)).components;
		expect(card?.componentVariables.map((one) => [one.name, one.fallback])).toEqual([
			["--c-card-gap", undefined],
			["--c-card-gap", "2px"],
		]);
	});

	it("lists the --c-* a component writes for the components inside it", async () => {
		const text = '[data-component="dialog"] {\n\t--c-button-padding-inline: 2rem;\n}\n';
		const [dialog] = (await read("dialog.css", text)).components;
		expect(dialog?.componentVariableWrites).toEqual([
			{
				name: "--c-button-padding-inline",
				on: { kind: "root" },
				value: "2rem",
				at: { file: "dialog.css", line: 2, column: 2, endLine: 2, endColumn: 33 },
			},
		]);
		expect(dialog?.componentVariables).toEqual([]);
	});

	it("lists the --q-* a component writes, each with every declaration of it", async () => {
		const text = [
			'[data-component="page-columns"] {',
			"\t--_medium-outline: visible;",
			"\t&[data-sidebar] { --_medium-outline: hidden; }",
			"\t@container page-columns (inline-size >= 54rem) { --q-page-columns-outline: var(--_medium-outline); }",
			"\t@container page-columns (inline-size >= 72rem) { --q-page-columns-outline: visible; }",
			"}",
		].join("\n");
		const [columns] = (await read("page-columns.css", text)).components;
		expect(columns?.queryVariables).toHaveLength(1);
		expect(columns?.queryVariables[0]?.name).toBe("--q-page-columns-outline");
		expect(columns?.queryVariables[0]?.on).toEqual({ kind: "root" });
		expect(columns?.queryVariables[0]?.writes.map((write) => short(write.at))).toEqual(["4:51", "5:51"]);
	});

	it("lists the --q-* a global element writes apart from the components", async () => {
		const facts = await read(
			"page.css",
			":root { --q-theme-dark: false; }\nhtml { --q-theme-dark: true; }\n",
		);
		expect(facts.components).toEqual([]);
		expect(facts.globalQueryVariables.map((one) => [one.name, one.on, short(one.writes[0]!.at)])).toEqual([
			["--q-theme-dark", { kind: "other", key: ":root" }, "1:9"],
			["--q-theme-dark", { kind: "other", key: "html" }, "2:8"],
		]);
	});

	it("lists the --q-* a component asks about with a style query", async () => {
		const text = [
			'[data-component="tabs"] {',
			"\t@container style(--q-tabs-blocked: false) {",
			'\t\t[data-part="tab"]:hover, [data-part="tab"]:focus-visible { opacity: 0.8; }',
			"\t}",
			"}",
		].join("\n");
		const [tabs] = (await read("tabs.css", text)).components;
		expect(tabs?.styleQueries).toEqual([
			{
				name: "--q-tabs-blocked",
				value: "false",
				by: { kind: "part", name: "tab" },
				at: { file: "tabs.css", line: 2, column: 13, endLine: 2, endColumn: 43 },
			},
		]);
	});

	it("leaves out what :global() selects and utility classes", async () => {
		const text = [
			'<style>[data-component="card"] :global(.prose) { --q-card-x: 1; color: var(--c-card-x); }</style>',
		].join("\n");
		const [card] = (await read("Card.astro", text)).components;
		expect(card?.componentVariables ?? []).toEqual([]);
		expect(card?.queryVariables ?? []).toEqual([]);
	});

	it("lists the elements that hold syntax core can't read", async () => {
		const text = '[data-component="card"] {\n\t@include padded;\n\t[data-part="title"] { color: red; }\n}\n';
		const [card] = (await read("card.scss", text)).components;
		expect(card?.incomplete).toEqual([{ kind: "root" }]);
	});

	it("reads a name written whole before a preprocessor's fallback, and marks a built name's element", async () => {
		const text = [
			'[data-component="card"] {',
			"\tgap: var(--c-card-gap, #{$gap});",
			"\tpadding: var(--c-card-padding, $padding);",
			'\t[data-part="title"] { margin: var(--c-card-#{$size}-gap); }',
			"}",
		].join("\n");
		const facts = await read("card.scss", text);
		const [card] = facts.components;
		expect(card?.componentVariables.map((one) => [one.name, one.fallback, short(one.at)])).toEqual([
			["--c-card-gap", "#{$gap}", "2:2"],
			["--c-card-padding", "$padding", "3:2"],
		]);
		expect(card?.incomplete).toEqual([{ kind: "part", name: "title" }]);
		expect(facts.unknowns.map((unknown) => [unknown.reason, textAt(text, unknown.at)])).toEqual([
			["interpolation", "margin: var(--c-card-#{$size}-gap)"],
		]);
	});

	it("marks what an untagged class beside the root block reads and writes", async () => {
		const text = [
			'[data-component="card"], .card { gap: var(--c-card-gap); }',
			".card { --q-card-open: true; padding: var(--c-card-padding); }",
		].join("\n");
		const [card] = (await read("card.css", text)).components;
		expect(card?.componentVariables.map((one) => [one.name, one.untaggedClass])).toEqual([
			["--c-card-gap", undefined],
			["--c-card-padding", true],
		]);
		expect(card?.queryVariables[0]?.writes[0]?.untaggedClass).toBe(true);
	});

	it("places a declaration without its semicolon, and a statement at-rule without the brace after it", async () => {
		const text = [
			'[data-component="card"] {',
			"\tgap: var(--c-card-gap, // a comment",
			"\t\t1rem);",
			"\tcolor: red ;",
			'\t[data-part="title"] { @include padded;}',
			"}",
		].join("\n");
		const facts = await read("card.scss", text);
		const [gap] = facts.components[0]!.componentVariables;
		expect([gap?.at.endLine, gap?.at.endColumn]).toEqual([3, 8]);
		expect(textAt(text, facts.unknowns[0]!.at)).toBe("@include padded;");
	});

	it("keeps the variable facts JSON", async () => {
		const text = '[data-component="card"] { --q-card-open: true; padding: var(--c-card-gap); }';
		const facts = await read("card.css", text);
		expect(JSON.parse(JSON.stringify(facts))).toEqual(facts);
	});
});
