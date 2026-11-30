import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { openProject } from "./project.js";

const card = '[data-component="card"] {\n\tcolor: red;\n}\n';
const folders: string[] = [];

/** A temporary project with these files, outside any repository's config. */
async function project(files: Record<string, string>): Promise<string> {
	const folder = await mkdtemp(path.join(tmpdir(), "statefulcss-project-"));
	folders.push(folder);
	await writeFile(path.join(folder, "statefulcss.config.json"), "{}\n");
	for (const [file, text] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
		await writeFile(path.join(folder, file), text);
	}
	return folder;
}

const findingsIn = async (folder: string) =>
	(await openProject({ folder }))
		.findings()
		.map((finding) => [finding.at.file, ...finding.related.map((other) => other.at.file)]);

afterEach(async () => {
	for (const folder of folders.splice(0)) {
		await chmod(folder, 0o755).catch(() => {});
		await rm(folder, { recursive: true, force: true });
	}
});

describe("the project's files", () => {
	it("lists only files, not a folder whose name a glob matches", async () => {
		const folder = await project({ "src/child/a.css": card, "card.css/notes.txt": "plain", "b.css": card });
		await expect(findingsIn(folder)).resolves.toEqual([["b.css", "src/child/a.css"]]);
	});

	it("reads a file once, at its own path, and nothing through a link", async () => {
		const folder = await project({
			"a.css": card,
			"child/statefulcss.config.json": "{}",
			"child/b.css": card,
		});
		await symlink(path.join(folder, "a.css"), path.join(folder, "alias.css"));
		await symlink(path.join(folder, "child"), path.join(folder, "linked"));
		const opened = await openProject({ folder });
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css"]);
		expect(opened.findings()).toEqual([]);
	});

	it("leaves out a nested project without running its config", async () => {
		const folder = await project({
			"a.css": card,
			"child/statefulcss.config.mjs": "globalThis.childConfigRan = true;\nexport default {};\n",
			"child/b.css": card,
		});
		await expect(findingsIn(folder)).resolves.toEqual([]);
		expect((globalThis as { childConfigRan?: boolean }).childConfigRan).toBeUndefined();
	});

	it("keeps a folder with its own repository but no config", async () => {
		const folder = await project({
			"a.css": card,
			"child/.git/HEAD": "ref: refs/heads/main\n",
			"child/b.css": card,
		});
		await expect(findingsIn(folder)).resolves.toEqual([["a.css", "child/b.css"]]);
	});

	it.skipIf(process.getuid?.() === 0)("lists a file it can't open, and reads the others", async () => {
		const folder = await project({ "a.css": card, "b.css": card });
		await chmod(path.join(folder, "b.css"), 0o000);
		const opened = await openProject({ folder });
		expect(opened.graph.files.map((file) => [file.path, file.notRead?.reason])).toEqual([
			["a.css", undefined],
			["b.css", "unreadable"],
		]);
	});
});

describe("postcss-scss", () => {
	it("is looked for in the project's folder first", async () => {
		const folder = await project({
			"a.scss": '[data-component="card"] {\n\tcolor: red;\n}\n',
			// A stand-in that says it was used, then parses as postcss does.
			"node_modules/postcss-scss/package.json": '{ "name": "postcss-scss", "main": "index.js" }\n',
			"node_modules/postcss-scss/index.js":
				'const postcss = require("postcss");\nmodule.exports = { parse(css, options) { globalThis.projectScssUsed = true; return postcss.parse(css, options); }, stringify: postcss.stringify };\n',
		});
		// The stand-in needs postcss from the project too.
		await symlink(
			path.dirname(createRequire(import.meta.url).resolve("postcss/package.json")),
			path.join(folder, "node_modules/postcss"),
		);
		const opened = await openProject({ folder });
		expect(opened.graph.files.map((file) => [file.path, file.notRead])).toEqual([["a.scss", undefined]]);
		expect((globalThis as { projectScssUsed?: boolean }).projectScssUsed).toBe(true);
	});
});
