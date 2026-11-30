import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { run } from "./cli.js";

// The project library's fixture projects, one folder for each case.
const fixtures = fileURLToPath(new URL("../../project/fixtures/component-names/", import.meta.url));

/** Runs the command from a folder, and gives its exit code and what it printed. */
async function check(cwd: string, ...args: string[]) {
	let out = "";
	let error = "";
	const code = await run(["node", "statefulcss", "check", ...args], {
		cwd,
		out: (text) => (out += text),
		error: (text) => (error += text),
		color: false,
	});
	return { code, out, error };
}

const folders: string[] = [];

async function project(files: Record<string, string>): Promise<string> {
	const folder = await mkdtemp(path.join(tmpdir(), "statefulcss-cli-"));
	folders.push(folder);
	for (const [file, text] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
		await writeFile(path.join(folder, file), text);
	}
	return folder;
}

afterEach(async () => {
	for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

describe("statefulcss check", () => {
	it("prints the findings by file, with the other places and a summary", async () => {
		const result = await check(path.join(fixtures, "scoped-and-global"));
		expect(result.code).toBe(1);
		expect(result.out).toBe(
			[
				"src/Card.astro",
				'  3:2  error    Two files style the root [data-component="card"], so their styles apply to the same elements. Rename one of the components.  component-names',
				"                also at src/styles/card.css:1:1",
				"",
				"✖ 1 error, 0 warnings",
				"  2 files read, 2 components.",
				"",
			].join("\n"),
		);
	});

	it("exits with 0 when there's nothing to report", async () => {
		const result = await check(path.join(fixtures, "different-names"));
		expect(result).toMatchObject({ code: 0, out: "✔ No problems\n  2 files read, 2 components.\n" });
	});

	it("runs from a folder inside the project, and prints paths from there", async () => {
		const result = await check(path.join(fixtures, "scoped-and-global/src/styles"));
		expect(result.out).toContain("../Card.astro\n");
		expect(result.out).toContain("also at card.css:1:1");
	});

	it("checks the project --project names", async () => {
		const result = await check(fixtures, "--project", "attribute-in-two-css-files");
		expect(result.code).toBe(1);
		expect(result.out).toContain("attribute-in-two-css-files/a/card.css\n");
	});

	describe("warnings", () => {
		const folder = path.join(fixtures, "scoped-in-astro-vue-svelte");

		it("don't fail the run", async () => {
			expect((await check(folder)).code).toBe(0);
		});

		it("fail it when there are more than --max-warnings", async () => {
			expect((await check(folder, "--max-warnings", "0")).code).toBe(1);
			expect((await check(folder, "--max-warnings", "1")).code).toBe(0);
		});

		it("are left out with --quiet, and don't count toward --max-warnings", async () => {
			const result = await check(folder, "--quiet", "--max-warnings", "0");
			expect(result).toMatchObject({ code: 0, out: "✔ No problems\n  3 files read, 3 components.\n" });
		});
	});

	it("says in the summary what it didn't read, and lists it with --verbose", async () => {
		const folder = path.join(fixtures, "syntax-error");
		expect((await check(folder)).out).toBe(
			"✔ No problems\n  1 file read, 1 component. 1 file wasn't read (--verbose lists them).\n",
		);
		const verbose = await check(folder, "--verbose");
		expect(verbose.code).toBe(0);
		expect(verbose.out).toContain("1 file wasn't read:\n    src/broken.css:1:1  Unclosed block\n");
	});

	it("counts a file with a style block it has no parser for as not fully read", async () => {
		const result = await check(path.join(fixtures, "style-lang-without-parser"), "--verbose");
		expect(result.out).toContain(
			'1 file wasn\'t fully read:\n    A.vue:1:1  No parser for a <style lang="pcss"> block.\n',
		);
	});

	describe("exits with 2 when the run itself fails", () => {
		it("on a config error, with the config's own message", async () => {
			const folder = await project({ "statefulcss.config.json": '{ "stric": true }', "a.css": "" });
			const result = await check(folder);
			expect(result.code).toBe(2);
			expect(result.out).toBe("");
			expect(result.error).toContain('Unknown setting "stric"');
		});

		it("when no file matches files", async () => {
			const folder = await project({ "statefulcss.config.json": "{}", "notes.md": "# Notes\n" });
			const result = await check(folder);
			expect(result.code).toBe(2);
			expect(result.error).toBe(
				'No file in . matches the "files" setting (**/*.{css,scss,astro,vue,svelte}).\n',
			);
		});

		it("when --project isn't a folder, without checking another project", async () => {
			const missing = await check(fixtures, "--project", "different-names/missing");
			expect(missing).toMatchObject({ code: 2, out: "" });
			expect(missing.error).toBe(
				"--project different-names/missing isn't a folder. Give the project's folder.\n",
			);
			const file = await check(fixtures, "--project", "different-names/card.css");
			expect(file).toMatchObject({ code: 2, out: "" });
		});

		it("on a bad option", async () => {
			expect((await check(fixtures, "--max-warnings", "some")).code).toBe(2);
			expect((await check(fixtures, "--fix")).code).toBe(2);
		});
	});

	it("counts a file with syntax core didn't read as not fully read, and lists it with --verbose", async () => {
		const folder = await project({
			"statefulcss.config.json": "{}",
			"a.scss":
				'[data-component="card"] {\n\t@include card-theme;\n}\n[data-component="#{$name}"] {\n\tcolor: blue;\n}\n',
		});
		const result = await check(folder, "--verbose");
		expect(result.code).toBe(0);
		expect(result.out).toContain("1 file wasn't fully read:\n");
		expect(result.out).toContain("    a.scss:2:2  This at-rule isn't read: @include\n");
		expect(result.out).toContain("    a.scss:4:1  An interpolated name isn't read");
	});

	it("reads the defaults in a folder with no config", async () => {
		const folder = await project({
			"a.css": '[data-component="card"] { }',
			"b.css": '[data-component="card"] { }',
		});
		const result = await check(folder);
		expect(result.code).toBe(1);
		expect(result.out).toContain("also at b.css:1:1");
	});

	describe("--format json", () => {
		it("prints the report tools read, with the findings and their related places", async () => {
			const folder = await project({
				"statefulcss.config.json": "{}",
				"tab.css": '[data-component="tab"] {\n\tgap: var(--c-tab-list-gap);\n}\n',
				"tab-list.css": '[data-component="tab-list"] {\n\tgap: var(--c-tab-list-gap);\n}\n',
				"broken.css": '[data-component="broken"] {\n',
				"card.scss": '[data-component="card"] {\n\t@include padded;\n}\n',
			});
			const result = await check(folder, "--format", "json");
			expect(result.code).toBe(1);
			const report = JSON.parse(result.out) as Record<string, unknown>;
			expect(report).toMatchObject({
				version: 1,
				project: folder,
				files: 3,
				components: 3,
				findings: [
					{
						check: "component-variable-owners",
						severity: "error",
						at: { file: "tab-list.css", line: 2, column: 2 },
						related: [{ message: 'Also read by "tab".', at: { file: "tab.css", line: 2, column: 2 } }],
					},
				],
				notRead: [{ file: "broken.css", reason: "syntax-error" }],
				notFullyRead: [{ at: { file: "card.scss", line: 2 }, reason: "unknown-at-rule" }],
				notChecked: [
					{ component: "card", file: "card.scss", reason: "Holds syntax that wasn't read on the root." },
				],
			});
		});

		it("counts each definition as a component, and lists only defined components as not checked", async () => {
			const folder = await project({
				"statefulcss.config.json": '{ "componentRoot": "class" }',
				"a.module.css": ".root { gap: 0; }\n",
				"b.module.css": ".root { gap: 0; }\n",
				"helper.scss": "[data-part='x'] { @include padded; }\n",
			});
			const report = JSON.parse((await check(folder, "--format", "json")).out) as Record<string, unknown>;
			expect(report).toMatchObject({ components: 2, notChecked: [] });
		});

		it("leaves warnings out with --quiet", async () => {
			const result = await check(
				path.join(fixtures, "scoped-in-astro-vue-svelte"),
				"--format",
				"json",
				"--quiet",
			);
			expect((JSON.parse(result.out) as { findings: unknown[] }).findings).toEqual([]);
		});

		it("exits with 2 for a format it doesn't have", async () => {
			const result = await check(path.join(fixtures, "different-names"), "--format", "xml");
			expect(result.code).toBe(2);
			expect(result.error).toContain("stylish, json");
		});
	});
});
