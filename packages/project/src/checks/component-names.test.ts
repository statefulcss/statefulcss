import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import type { Location } from "../facts.js";
import { openProject } from "../project.js";

// One folder for each case, each a project with its own config.
const fixtures = fileURLToPath(new URL("../../fixtures/component-names/", import.meta.url));

const place = (at: Location): string => `${at.file}:${at.line}:${at.column}`;

/** A project's findings, short: severity, place, and the other places. */
async function findingsIn(fixture: string): Promise<string[]> {
	const project = await openProject({ folder: path.join(fixtures, fixture) });
	return project
		.findings()
		.map((finding) =>
			[finding.severity, place(finding.at), ...finding.related.map((other) => place(other.at))].join(" "),
		);
}

beforeAll(async () => {
	// node_modules isn't kept in git, so the case writes its own.
	const folder = path.join(fixtures, "ignored-and-nested/node_modules/ui");
	await mkdir(folder, { recursive: true });
	await writeFile(path.join(folder, "card.css"), '[data-component="card"] {\n\tpadding: 1rem;\n}\n');
});

describe("component-names", () => {
	describe("reports root blocks whose styles meet", () => {
		it.each([
			["attribute-in-two-css-files", ["error a/card.css:1:1 b/card.css:1:1"]],
			["class-in-two-css-files", ["error a/card.css:1:1 b/card.css:1:1"]],
			// CSS Modules hash classes, not attributes.
			["attribute-in-two-css-modules", ["error a/card.module.css:1:1 b/card.module.css:1:1"]],
			// The global block matches the scoped component's elements too.
			["scoped-and-global", ["error src/Card.astro:3:2 src/styles/card.css:1:1"]],
			["svelte-and-global", ["error src/Card.svelte:4:1 src/styles/card.css:1:1"]],
			// Svelte ships a root written in `:global()` without the file's class.
			["svelte-global-root-and-global", ["error src/Card.svelte:4:9 src/styles/card.css:1:1"]],
			["vue-plain-and-global", ["error src/Card.vue:4:1 src/styles/card.css:1:1"]],
			// A <style> inside <svelte:head> ships as a plain tag.
			["svelte-head-and-global", ["error src/Card.svelte:3:1 src/styles/card.css:1:1"]],
			["scss-and-css", ["error a/card.scss:2:1 b/card.css:1:1"]],
			// The clash is the selector's: each file's block with that selector is placed, whatever else the file has.
			["mixed-root-forms", ["error a.css:1:1 b.css:5:1"]],
			// A CSS Module hashes the class, not the attribute beside it.
			["module-class-and-attribute", ["error a.module.css:5:1 b.css:1:1"]],
			// Different `@component` tags don't keep the same selector apart.
			["different-tags-same-selector", ["error a.css:2:1 b.css:2:1 c.css:2:1"]],
			// An inline style isn't read, so it can't hide the file's stylesheet.
			["inline-style-not-read", ["error a.html:3:2 b.css:1:1"]],
			// A tag names its own class, not an untagged class beside it with the same name.
			["tag-beside-utility-class", ["error a.css:6:1 b.css:2:1"]],
			// A rule that styles the root is a root block, even when it holds only nested rules.
			["root-block-with-only-nested-rules", ["error a.css:1:1 b.css:1:1"]],
			// In a selector list, only the selector whose subject is the root is a root block.
			["selector-list-path-and-root", ["error a.css:2:1 b.css:1:1"]],
			// An apostrophe in an Astro expression's markup doesn't hide the <style> after it.
			["astro-apostrophe-in-expression", ["error Card.astro:3:2 Page.astro:8:2"]],
			// A quote in a script's string doesn't reach into the stylesheet.
			["script-string-with-style-attribute", ["error Card.vue:10:1 card.css:1:1"]],
			// A tag on the attribute root doesn't make the untagged class beside it a component.
			["tag-on-attribute-beside-class", ["error a.css:6:1 b.css:6:1"]],
		])("%s", async (fixture, expected) => {
			expect(await findingsIn(fixture)).toEqual(expected);
		});
	});

	it("warns for a class an @component tag names, beside an attribute root of the same name", async () => {
		expect(await findingsIn("tagged-class-beside-attribute-root")).toEqual(["warning a.css:2:1 b.css:1:1"]);
	});

	it("leaves an untagged class out even when a tagged class of the file has its name", async () => {
		expect(await findingsIn("utility-class-beside-tagged-class")).toEqual(["warning a.css:2:1 b.css:2:1"]);
	});

	it("warns for scoped root blocks, even when a plain block of the file only holds a scope", async () => {
		expect(await findingsIn("vue-plain-scope-and-scoped-root")).toEqual(["warning A.vue:10:1 B.vue:2:1"]);
	});

	it("warns once for the same name in scoped blocks, whose styles stay apart", async () => {
		expect(await findingsIn("scoped-in-astro-vue-svelte")).toEqual([
			"warning src/Card.astro:3:2 src/Card.svelte:4:1 src/Card.vue:4:1",
		]);
	});

	describe("reports nothing", () => {
		it.each([
			// One file with two root blocks is one component.
			"two-root-blocks-in-one-file",
			// A class root in a CSS Module ships under another name in each file.
			"hashed-class-roots",
			"different-names",
			// A file that only styles another file's parts isn't a second definition.
			"scope-without-root-block",
			// ignoreFiles' defaults, node_modules, a dot folder, and a folder with its own config.
			"ignored-and-nested",
			// .html isn't in the default files.
			"html-off-by-default",
			// A rule that only names the root on its way to a part doesn't define the component.
			"part-only-mention",
			// A <style> inside an expression is text the page shows.
			"style-in-expression",
			// With attribute roots, a plain class is no component, whatever its name.
			"utility-class-beside-attribute-root",
			// A path through the root to a part isn't a root block, and a hashed class meets nothing.
			"selector-list-path-and-hashed-root",
			// A tag on a scope names no class.
			"tag-on-scope-beside-class",
			// Globs written with `./` from the config's folder.
			"dot-slash-globs",
		])("%s", async (fixture) => {
			expect(await findingsIn(fixture)).toEqual([]);
		});
	});

	it("lists a <style> block it has no parser for", async () => {
		const project = await openProject({ folder: path.join(fixtures, "style-lang-without-parser") });
		expect(project.graph.files[0]?.unknowns).toEqual([
			expect.objectContaining({ reason: "no-parser", at: expect.objectContaining({ line: 1, column: 1 }) }),
		]);
	});

	it("doesn't count a commented-out or external <style> as a block it couldn't read", async () => {
		const project = await openProject({ folder: path.join(fixtures, "style-tags-not-blocks") });
		expect(project.graph.files.map((file) => [file.path, file.notRead, file.unknowns])).toEqual([
			["Card.vue", undefined, []],
			["card.scss", undefined, []],
		]);
	});

	it("leaves a file it can't read out, and lists it with the reason", async () => {
		const project = await openProject({ folder: path.join(fixtures, "syntax-error") });
		expect(project.findings()).toEqual([]);
		expect(project.graph.files.map((file) => [file.path, file.notRead?.reason])).toEqual([
			["src/broken.css", "syntax-error"],
			["src/card.css", undefined],
		]);
		expect(project.graph.files[0]?.notRead?.at).toMatchObject({ file: "src/broken.css", line: 1, column: 1 });
	});

	it("says the fix in its messages", async () => {
		const [error] = (
			await openProject({ folder: path.join(fixtures, "attribute-in-two-css-files") })
		).findings();
		expect(error?.message).toBe(
			'Two files style the root [data-component="card"], so their styles apply to the same elements. Rename one of the components.',
		);
		const [warning] = (
			await openProject({ folder: path.join(fixtures, "scoped-in-astro-vue-svelte") })
		).findings();
		expect(warning?.message).toBe(
			'Three components are named "card". Their styles stay apart, but the name means more than one component in devtools and in markup. Rename one of them.',
		);
	});
});
