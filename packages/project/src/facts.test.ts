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
