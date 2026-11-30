import { mkdir, mkdtemp, rename, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { afterEach, describe, expect, it } from "vitest";

import { run } from "./cli.js";

const card = '[data-component="card"] {\n\tcolor: red;\n}\n';
const folders: string[] = [];
const controllers: AbortController[] = [];

async function project(files: Record<string, string>): Promise<string> {
	const folder = await mkdtemp(path.join(tmpdir(), "statefulcss-watch-"));
	folders.push(folder);
	await writeFile(path.join(folder, "statefulcss.config.json"), "{}\n");
	for (const [file, text] of Object.entries(files)) await write(folder, file, text);
	return folder;
}

async function write(folder: string, file: string, text: string): Promise<void> {
	await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
	await writeFile(path.join(folder, file), text);
}

/** Starts `check --watch` in a folder. `stop()` ends it and gives its exit code. */
function watching(cwd: string, ...args: string[]) {
	const controller = new AbortController();
	controllers.push(controller);
	const output = { out: "", error: "" };
	const done = run(["node", "statefulcss", "check", "--watch", ...args], {
		cwd,
		out: (text) => (output.out += text),
		error: (text) => (output.error += text),
		color: false,
		signal: controller.signal,
	});
	return {
		output,
		/** Waits until the output holds this text, as many times as asked. */
		async until(text: string, times = 1, stream: "out" | "error" = "out"): Promise<void> {
			for (let waited = 0; waited < 8000; waited += 20) {
				if (output[stream].split(text).length - 1 >= times) return;
				await delay(20);
			}
			throw new Error(
				`Never printed ${JSON.stringify(text)} ${times} times. Printed:\n${output.out}\n${output.error}`,
			);
		},
		async stop(): Promise<number> {
			controller.abort();
			return done;
		},
	};
}

/** Long enough for the system to deliver events and the watcher to settle. */
const quiet = () => delay(400);

afterEach(async () => {
	for (const controller of controllers.splice(0)) controller.abort();
	for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

describe("statefulcss check --watch", () => {
	it("prints the findings, then again only when they change, and ends with 0", async () => {
		const folder = await project({ "a.css": card });
		const watch = watching(folder);
		await watch.until("✔ No problems");
		await watch.until("Watching for changes", 1, "error");
		await quiet();

		await write(folder, "src/b.css", card);
		await watch.until("✖ 1 error");
		expect(watch.output.out).toContain("Findings changed.");

		// A change that leaves the findings as they were prints nothing.
		const printed = watch.output.out;
		await write(folder, "src/b.css", card.replace("red", "blue"));
		await write(folder, "c.css", '[data-component="tabs"] {\n\tcolor: red;\n}\n');
		await quiet();
		expect(watch.output.out).toBe(printed);

		await unlink(path.join(folder, "src/b.css"));
		await watch.until("✔ No problems", 2);
		expect(await watch.stop()).toBe(0);
	});

	it("follows a renamed folder", async () => {
		const folder = await project({ "a.css": card, "src/b.css": card });
		const watch = watching(folder);
		await watch.until("✖ 1 error");
		await quiet();
		await rename(path.join(folder, "src"), path.join(folder, "moved"));
		await watch.until("moved/b.css");
		await rm(path.join(folder, "moved"), { recursive: true });
		await watch.until("✔ No problems");
		expect(await watch.stop()).toBe(0);
	});

	it("reads everything again when the config changes, and goes on through a broken one", async () => {
		const folder = await project({ "a.css": card, "b.css": card });
		const watch = watching(folder);
		await watch.until("✖ 1 error");
		await quiet();

		await writeFile(path.join(folder, "statefulcss.config.json"), '{ "files": 3 }\n');
		await watch.until("files", 1, "error");
		await writeFile(path.join(folder, "statefulcss.config.json"), '{ "ignoreFiles": ["b.css"] }\n');
		await watch.until("✔ No problems");
		expect(await watch.stop()).toBe(0);
	});

	it("prints again when a file can't be read, though the findings stay the same", async () => {
		const folder = await project({ "a.css": card });
		const watch = watching(folder, "--verbose");
		await watch.until("✔ No problems");
		await quiet();
		await write(folder, "broken.css", "a {");
		await watch.until("1 file wasn't read");
		expect(await watch.stop()).toBe(0);
	});

	it("keeps the files changed with a broken config, and says when the config is read again", async () => {
		const folder = await project({ "a.css": card, "b.css": card.replace("card", "tabs") });
		const watch = watching(folder);
		await watch.until("✔ No problems");
		await quiet();
		await writeFile(path.join(folder, "statefulcss.config.json"), '{ "files": 3 }\n');
		await write(folder, "b.css", card);
		await watch.until("files", 1, "error");
		await watch.until("✖ 1 error");

		// Ignored folders say nothing, even with a config's name.
		const errors = watch.output.error;
		await write(folder, "node_modules/x/package.json", "{}");
		await write(folder, ".git/package.json", "{}");
		await quiet();
		expect(watch.output.error).toBe(errors);

		await writeFile(path.join(folder, "statefulcss.config.json"), "{}\n");
		await watch.until("The config is read again.");
		expect(await watch.stop()).toBe(0);
	});

	it("ends with 2 when the project's folder is gone", async () => {
		const parent = await project({});
		const folder = path.join(parent, "child");
		await write(folder, "statefulcss.config.json", "{}\n");
		await write(folder, "a.css", card);
		const watch = watching(folder);
		await watch.until("✔ No problems");
		await quiet();
		await rm(folder, { recursive: true });
		await watch.until("is gone", 1, "error");
		expect(await watch.stop()).toBe(2);
	});

	it("drops events in node_modules and dot folders", async () => {
		const folder = await project({ "a.css": card });
		const watch = watching(folder);
		await watch.until("✔ No problems");
		await quiet();
		const printed = watch.output.out;
		await write(folder, "node_modules/x/b.css", card);
		await write(folder, ".cache/b.css", card);
		await quiet();
		expect(watch.output.out).toBe(printed);
		await watch.stop();
	});

	it("prints one line of JSON for each report", async () => {
		const folder = await project({ "a.css": card });
		const watch = watching(folder, "--format", "json");
		await watch.until('"findings":[]');
		await quiet();
		await write(folder, "b.css", card);
		await watch.until('"component-names"');
		const lines = watch.output.out.trim().split("\n");
		expect(lines).toHaveLength(2);
		expect(lines.map((line) => (JSON.parse(line) as { findings: unknown[] }).findings.length)).toEqual([
			0, 1,
		]);
		expect(watch.output.error).toBe("");
		await watch.stop();
	});

	it("waits for a first file when none matches yet", async () => {
		const folder = await project({});
		const watch = watching(folder);
		await watch.until('matches the "files" setting', 1, "error");
		await quiet();
		await write(folder, "a.css", card);
		await watch.until("✔ No problems");
		expect(await watch.stop()).toBe(0);
	});

	it("can't start without a project, as check can't", async () => {
		const folder = await project({});
		const missing = watching(folder, "--project", "nowhere");
		expect(await missing.stop()).toBe(2);
	});
});
