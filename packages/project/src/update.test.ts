import { mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { openProject, type Project } from "./project.js";

const folders: string[] = [];

async function project(
	files: Record<string, string>,
	config = '{ "ignoreFiles": ["**/ignored/**"] }\n',
): Promise<string> {
	const folder = await mkdtemp(path.join(tmpdir(), "statefulcss-update-"));
	folders.push(folder);
	await writeFile(path.join(folder, "statefulcss.config.json"), config);
	for (const [file, text] of Object.entries(files)) await write(folder, file, text);
	return folder;
}

async function write(folder: string, file: string, text: string): Promise<void> {
	await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
	await writeFile(path.join(folder, file), text);
}

afterEach(async () => {
	for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

/** The project after its changes must be the project a fresh read of the same files gives. */
async function expectFresh(project: Project): Promise<void> {
	const fresh = await openProject({ folder: project.folder });
	expect(project.graph).toEqual(fresh.graph);
	expect(project.findings()).toEqual(fresh.findings());
}

const texts = [
	'[data-component="card"] {\n\tcolor: red;\n}\n',
	'[data-component="card"] {\n\tcolor: var(--c-tabs-gap);\n}\n',
	'[data-component="tabs"] {\n\t--c-tabs-gap: 1rem;\n\tgap: var(--c-tabs-gap);\n}\n',
	'[data-component="tabs"] {\n\tcolor: blue;\n}\n@scope ([data-component="tabs"]) {\n\t[data-part="tab"] {\n\t\tcolor: red;\n\t}\n}\n',
	"[data-component= {\n",
	"",
];
const vue =
	'<template><div data-component="card" /></template>\n<style scoped>\n[data-component="card"] {\n\tcolor: red;\n}\n</style>\n';
const paths = ["a.css", "src/b.css", "src/deep/c.css", "src/card.vue", "src/ignored/d.css", "notes.txt"];

/** A small seeded generator, so a failing sequence can be run again. */
function random(seed: number): () => number {
	let value = seed;
	return () => {
		value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
		return value / 2_147_483_648;
	};
}

describe("a project's changes", () => {
	it("gives the graph a fresh read gives, after any sequence of updates and removes", async () => {
		for (let seed = 1; seed <= 12; seed++) {
			const next = random(seed);
			const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
			const folder = await project({ "a.css": texts[0] ?? "", "src/b.css": texts[2] ?? "" });
			const opened = await openProject({ folder });
			for (let step = 0; step < 25; step++) {
				const file = pick(paths);
				const text = file.endsWith(".vue") ? vue : pick(texts);
				const absolute = path.join(folder, file);
				switch (pick(["write", "text", "delete", "update-gone", "untouched"] as const)) {
					case "write":
						await write(folder, file, text);
						await opened.update(absolute);
						break;
					case "text":
						// An editor's text, then saved, so a fresh read sees the same.
						await write(folder, file, text);
						await opened.update(file, text);
						break;
					case "delete":
						await unlink(absolute).catch(() => {});
						await opened.remove(absolute);
						break;
					case "update-gone":
						await unlink(absolute).catch(() => {});
						await opened.update(absolute);
						break;
					case "untouched":
						await opened.update(absolute);
						break;
				}
			}
			await expectFresh(opened);
		}
	});

	it("keeps the graph when a file is saved without changes", async () => {
		const folder = await project({ "a.css": texts[0] ?? "" });
		const opened = await openProject({ folder });
		const before = opened.graph;
		await opened.update("a.css");
		await opened.update("a.css", texts[0]);
		expect(opened.graph).toBe(before);
	});

	it("reads an editor's unsaved text, and the disk again when asked", async () => {
		const folder = await project({ "a.css": texts[0] ?? "", "b.css": texts[2] ?? "" });
		const opened = await openProject({ folder });
		expect(opened.findings()).toEqual([]);
		await opened.update("b.css", texts[0]);
		expect(opened.findings().map((finding) => finding.check)).toEqual(["component-names"]);
		await opened.update("b.css");
		expect(opened.findings()).toEqual([]);
	});

	it("leaves out a path the globs leave out, and one that isn't a file", async () => {
		const folder = await project({ "a.css": texts[0] ?? "" });
		const opened = await openProject({ folder });
		await write(folder, "src/ignored/d.css", texts[0] ?? "");
		await write(folder, "node_modules/x/e.css", texts[0] ?? "");
		await opened.update("src/ignored/d.css");
		await opened.update(path.join(folder, "node_modules/x/e.css"));
		await opened.update("src");
		await opened.update("../outside.css", texts[0]);
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css"]);
		await expectFresh(opened);
	});

	it("applies changes in the order they were asked for", async () => {
		const folder = await project({ "a.css": texts[0] ?? "" });
		const opened = await openProject({ folder });
		await write(folder, "a.css", texts[2] ?? "");
		const updates = [
			opened.update("a.css"),
			opened.update("a.css", texts[0]),
			opened.update("a.css", texts[3]),
		];
		await Promise.all(updates);
		expect(opened.graph.components.map((component) => component.name)).toEqual(["tabs"]);
		expect(opened.graph.files[0]?.components[0]?.scopes.length).toBe(1);
	});

	it("reads everything again on reload, and keeps its state when the config is broken", async () => {
		const folder = await project({ "a.css": texts[0] ?? "", "b.css": texts[0] ?? "" });
		const opened = await openProject({ folder });
		expect(opened.findings()).toHaveLength(1);
		await writeFile(path.join(folder, "statefulcss.config.json"), '{ "ignoreFiles": ["b.css"] }\n');
		await opened.reload();
		expect(opened.findings()).toEqual([]);
		await expectFresh(opened);

		await writeFile(path.join(folder, "statefulcss.config.json"), '{ "files": 3 }\n');
		await expect(opened.reload()).rejects.toThrow();
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css"]);
		// A failed change doesn't stop the next ones.
		await opened.update("b.css");
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css"]);
	});
	it("reads a renamed folder's files at their new paths", async () => {
		const card = texts[0] ?? "";
		const folder = await project({ "a.css": card, "src/b.css": card, "src/deep/c.css": texts[2] ?? "" });
		const opened = await openProject({ folder });
		await rename(path.join(folder, "src"), path.join(folder, "moved"));
		await opened.update("src");
		await opened.update("moved");
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css", "moved/b.css", "moved/deep/c.css"]);
		await expectFresh(opened);

		// Into an ignored folder: its files leave the project.
		await mkdir(path.join(folder, "x/ignored"), { recursive: true });
		await rename(path.join(folder, "moved"), path.join(folder, "x/ignored/moved"));
		await opened.update("moved");
		await opened.update("x/ignored/moved");
		expect(opened.findings()).toEqual([]);
		await expectFresh(opened);
	});

	it("drops a removed folder's files, and reads the whole folder again when given it", async () => {
		const folder = await project({ "a.css": texts[0] ?? "", "src/b.css": texts[2] ?? "" });
		const opened = await openProject({ folder });
		await rm(path.join(folder, "src"), { recursive: true });
		await write(folder, "new/c.css", texts[0] ?? "");
		await opened.remove("src");
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css"]);
		await opened.update(folder);
		expect(opened.graph.files.map((file) => file.path)).toEqual(["a.css", "new/c.css"]);
		await expectFresh(opened);
	});

	it("leaves out a dot path even when a glob names it, on opening and on update", async () => {
		const card = texts[0] ?? "";
		const folder = await project(
			{ ".hidden/a.css": card, "src/.skip.css": card, "b.css": card },
			'{ "files": [".hidden/a.css", "src/.skip.css", "b.css"] }\n',
		);
		const opened = await openProject({ folder });
		expect(opened.graph.files.map((file) => file.path)).toEqual(["b.css"]);
		await opened.update(".hidden/a.css");
		await opened.update("src/.skip.css");
		expect(opened.graph.files.map((file) => file.path)).toEqual(["b.css"]);
	});

	it("lists a file the same way alone and in the listing, for a glob the two matchers read apart", async () => {
		const folder = await project(
			{ "a.css": texts[0] ?? "", "b.css": texts[0] ?? "" },
			'{ "files": ["a.css/**", "b.css"] }\n',
		);
		const opened = await openProject({ folder });
		await opened.update("a.css");
		await expectFresh(opened);
	});

	it("reads an editor's text with a lone surrogate as the saved file reads", async () => {
		const folder = await project({ "a.css": texts[0] ?? "" });
		const opened = await openProject({ folder });
		const text = `[data-component="${String.fromCharCode(0xd8_00)}"] {\n\tcolor: red;\n}\n`;
		await opened.update("a.css", text);
		await writeFile(path.join(folder, "a.css"), text);
		expect(await readFile(path.join(folder, "a.css"), "utf8")).toContain("\uFFFD");
		await opened.update("a.css");
		await expectFresh(opened);
	});

	it("keeps a file's facts on reload when its text and the settings are unchanged", async () => {
		const folder = await project({ "a.css": texts[0] ?? "", "b.css": texts[2] ?? "" });
		const opened = await openProject({ folder });
		const [a, b] = opened.graph.files;
		await write(folder, "b.css", texts[3] ?? "");
		await opened.reload();
		expect(opened.graph.files[0]).toBe(a);
		expect(opened.graph.files[1]).not.toBe(b);
		await expectFresh(opened);

		// New settings: every file is read again.
		await writeFile(path.join(folder, "statefulcss.config.json"), '{ "componentRoot": "class" }\n');
		await opened.reload();
		expect(opened.graph.files[0]).not.toBe(a);
		await expectFresh(opened);
	});
});
