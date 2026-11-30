import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { defaults } from "@statefulcss/config";
import { afterEach, describe, expect, it } from "vitest";

import { stylesheetText, unreadStyleBlocks } from "./markup.js";
import { factsFromText, openProject } from "./project.js";

const card = '[data-component="card"] { color: red; }';
const folders: string[] = [];

/** A temporary project with these files, and a plain `[data-component="card"]` in `b.css` to clash with. */
async function withCard(files: Record<string, string>): Promise<string> {
	const folder = await mkdtemp(path.join(tmpdir(), "statefulcss-parse-"));
	folders.push(folder);
	for (const [file, text] of Object.entries({ "statefulcss.config.json": "{}", "b.css": card, ...files })) {
		await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
		await writeFile(path.join(folder, file), text);
	}
	return folder;
}

/** The places of a project's findings, short. */
const clashes = async (folder: string) =>
	(await openProject({ folder }))
		.findings()
		.map((finding) =>
			[finding.at, ...finding.related.map((other) => other.at)].map((at) => `${at.file}:${at.line}`),
		);

const read = (file: string, text: string) => factsFromText("/project", `/project/${file}`, text, defaults);

afterEach(async () => {
	for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

describe("<style> blocks in Astro and Svelte markup", () => {
	it("reads a top-level <style> after quotes in an expression's text", async () => {
		const page = `{true && <p>Music of the '90s</p>}\n<style is:global>\n${card}\n</style>\n{true && <p>Art of the '80s</p>}\n`;
		await expect(clashes(await withCard({ "Page.astro": page }))).resolves.toEqual([
			["Page.astro:3", "b.css:1"],
		]);
	});

	it.each(["Page.astro", "Page.svelte"])(
		"leaves out a <style> inside a nested template literal (%s)",
		async (file) => {
			const page = `{\`outer \${\`inner } <style>${card}</style>\`}\`}\n`;
			await expect(clashes(await withCard({ [file]: page }))).resolves.toEqual([]);
		},
	);

	it("reads the stylesheet when a <style> in a string holds text that isn't CSS", async () => {
		const page = `{'<style>just a demo</style>'}\n<style is:global>\n${card}\n</style>\n`;
		await expect(clashes(await withCard({ "Page.astro": page }))).resolves.toEqual([
			["Page.astro:3", "b.css:1"],
		]);
	});

	it("doesn't list a <style lang> written in a string or in CSS as a block it couldn't read", async () => {
		expect((await read("Page.astro", `{'<style lang="scss">.example {}</style>'}\n`)).unknowns).toEqual([]);
		expect((await read("Page.svelte", `<p>{"<style lang='scss'>"}</p>\n`)).unknowns).toEqual([]);
		const vue = `<style>\np::before { content: '<style lang="scss">'; }\n</style>\n`;
		expect((await read("Card.vue", vue)).unknowns).toEqual([]);
	});
});

describe("inline styles", () => {
	it("are blanked past a quoted `>` in another attribute", async () => {
		const vue = `<template><div v-if="n > 1" style="this is invalid"></div></template>\n<style>\n${card}\n</style>\n`;
		await expect(clashes(await withCard({ "Card.vue": vue }))).resolves.toEqual([["Card.vue:3", "b.css:1"]]);
	});
});

describe("<style lang> blocks with no parser", () => {
	it("get a blank lang, so the parser never looks for one elsewhere", () => {
		const text = `<style lang="scss">a {}</style>`;
		expect(stylesheetText(text, false, new Set(["css"]))).toBe(`<style lang="____">a {}</style>`);
		expect(stylesheetText(text, false, new Set(["css", "scss"]))).toBe(text);
	});

	it.each(['<style lang="scss" data-src="demo">', '<style lang="scss" title="src=demo">'])(
		"are listed even with an attribute that only looks like src: %s",
		(tag) => {
			const text = `${tag}a {}</style>`;
			const seen = stylesheetText(text, false, new Set(["css"]));
			expect(unreadStyleBlocks(text, seen, false, new Set())).toEqual([{ lang: "scss", offset: 0 }]);
		},
	);

	it("aren't listed when the block is read from its own file", () => {
		const text = `<style src="./card.scss" lang="scss"></style>`;
		expect(unreadStyleBlocks(text, text, false, new Set())).toEqual([]);
	});
});

describe("root blocks", () => {
	it.each([
		['[data-component="card"]/*,*/:hover > [data-part="title"] { color: red; }', 0],
		['[data-component="card"]/* the root */:hover { color: red; }', 1],
		['[data-component="card"]:h\\6f ver { color: red; }', 1],
	])("reads %s as %i root block, past comments and escapes", async (css, count) => {
		expect((await read("a.css", css)).components[0]?.rootBlocks ?? []).toHaveLength(count);
	});
});

describe("tags", () => {
	it("count only as an @component tag that names the component", async () => {
		const utility = "/* See @component documentation. */\n.card {\n\tcolor: red;\n}\n";
		const example = "/** @component-example card */\n.card {\n\tcolor: red;\n}\n";
		await expect(clashes(await withCard({ "a.css": utility, "c.css": utility }))).resolves.toEqual([]);
		await expect(clashes(await withCard({ "a.css": example, "c.css": example }))).resolves.toEqual([]);
	});
});

describe("globs", () => {
	it("read absolute and ../ globs that lead into the project from its folder", async () => {
		const folder = await withCard({ "src/a.css": card, "src/legacy/c.css": card });
		const name = path.basename(folder);
		await writeFile(
			path.join(folder, "statefulcss.config.json"),
			JSON.stringify({
				files: [path.join(folder, "src/**/*.css"), `../${name}/b.css`],
				ignoreFiles: [path.join(folder, "src/legacy/**")],
			}),
		);
		await expect(clashes(folder)).resolves.toEqual([["b.css:1", "src/a.css:1"]]);
	});
});

describe("markup that only looks like a block", () => {
	it.each([
		["Card.vue", `<template><CodeSample code='<style lang="scss">.example {}</style>' /></template>\n`],
		["Page.astro", `<CodeSample code='<style lang="scss">.example {}</style>' />\n`],
		["Page.svelte", `<CodeSample code='<style lang="scss">.example {}</style>' />\n`],
		["Page.astro", `---\n// Example: <style lang="scss">\n---\n<p>Hello</p>\n`],
		["Card.vue", `<template><textarea><style lang="scss">.x {}</style></textarea></template>\n`],
	])("isn't listed as an unread block (%s: %s)", async (file, text) => {
		expect((await read(file, text)).unknowns).toEqual([]);
	});

	it("doesn't stop inline styles from being blanked", async () => {
		const vue = `<template>\n\t<CodeSample code="<style>" />\n\t<div style="this is invalid"></div>\n</template>\n<style>\n${card}\n</style>\n`;
		await expect(clashes(await withCard({ "Card.vue": vue }))).resolves.toEqual([["Card.vue:6", "b.css:1"]]);
	});
});

describe("expressions in Astro and Svelte markup", () => {
	it.each([
		`{true && <>Music of the '90s</>} <style is:global>${card}</style>\n`,
		`{true ? <>It's on</> : \`a ' b\`}\n<style is:global>\n${card}\n</style>\n{true ? \`c\` : \`d\`}\n`,
		`<h1>{title.replace(/\`/g, "")}</h1>\n<style is:global>\n${card}\n</style>\n<p>Run \`statefulcss check\` in CI.</p>\n`,
		`<p>{title.replace(/'/g, "")}</p> <style is:global>${card}</style>\n`,
		`<p>Comments start with {'<!--'} in HTML.</p>\n<style is:global>\n${card}\n</style>\n`,
		`<p>Scripts start with {'<script>'} in HTML.</p>\n<style is:global>\n${card}\n</style>\n`,
	])("don't hide the stylesheet after %s", async (page) => {
		const [clash] = await clashes(await withCard({ "Page.astro": page }));
		expect(clash?.[1]).toBe("b.css:1");
	});

	it.each([
		`{/}/.test(x) ? '<style>${card}</style>' : ''}\n`,
		`{items.map(<T>(x: T) => x)}\n{'<style>${card}</style>'}\n`,
		`{show && <br>}\n{'<style>${card}</style>'}\n`,
	])("hide a <style> in a string after %s", async (page) => {
		await expect(clashes(await withCard({ "Page.astro": page }))).resolves.toEqual([]);
	});
});

describe("<style type> blocks", () => {
	it("are treated as <style lang>", () => {
		const text = `<style type="text/scss">a {}</style>`;
		const seen = stylesheetText(text, false, new Set(["css"]));
		expect(seen).toBe(`<style type="text/____">a {}</style>`);
		expect(unreadStyleBlocks(text, seen, false, new Set())).toEqual([{ lang: "scss", offset: 0 }]);
	});
});

describe("SCSS", () => {
	it("reads a root written by suffix, `&-title` inside `.card`, as a root block", async () => {
		const folder = await withCard({
			"statefulcss.config.json": '{ "componentRoot": "class" }',
			"a.scss": ".card {\n  &-title {\n    color: red;\n  }\n}\n",
			"c.css": ".card-title { color: blue; }\n",
		});
		// The `.card` beside the project's `[data-component="card"]` is a warning: same name, other selector.
		await expect(clashes(folder)).resolves.toEqual([
			["a.scss:1", "b.css:1"],
			["a.scss:2", "c.css:1"],
		]);
	});
});
