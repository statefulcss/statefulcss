// `statefulcss check --watch`: the same checks, run again as files change, until the run is stopped.
import { type FSWatcher, watch } from "node:fs";
import path from "node:path";
import { styleText } from "node:util";

import { ConfigError, configFileNames } from "@statefulcss/config";

import { type CheckOptions, exitCodes, type Io, noFiles, openFor, report } from "./check.js";

/** How long to wait after an event for more: an editor's save or a branch switch comes as many events at once. */
export const settleMs = 50;

/**
 * Opens the project, prints the findings, then watches the project's folder and prints them again when they change.
 * Runs until `signal` aborts, and then gives 0. A run that can't start gives 2, as `check` does.
 */
export async function watchCheck(options: CheckOptions, io: Io, signal: AbortSignal): Promise<number> {
	const project = await openFor(options, io);
	if (typeof project === "number") return project;

	// JSON prints one line for each report, so a tool reads them one at a time.
	const space = options.format === "json" ? 0 : 2;
	let last: string | undefined;
	const print = (force: boolean): void => {
		if (project.graph.files.length === 0) {
			const text = noFiles(project, io);
			if (force || last !== text) io.error(text);
			last = text;
			return;
		}
		const { text, shown } = report(project, options, io, space);
		const key = JSON.stringify(shown);
		if (!force && key === last) return;
		if (last !== undefined && options.format !== "json")
			io.out(paint(io, "dim", `\n${clock()} Findings changed.\n`));
		io.out(text);
		last = key;
	};
	print(true);
	if (options.format !== "json") io.error(paint(io, "dim", "Watching for changes. Press Ctrl+C to stop.\n"));

	let watcher: FSWatcher;
	try {
		watcher = watch(project.folder, { recursive: true, signal });
	} catch (error) {
		io.error(`Can't watch ${project.folder}: ${error instanceof Error ? error.message : String(error)}\n`);
		return exitCodes.failed;
	}

	return new Promise<number>((resolve) => {
		const pending = new Set<string>();
		let reload = false;
		let configBroken = false;
		let timer: NodeJS.Timeout | undefined;
		let running: Promise<void> | undefined;
		let stopped = false;

		const stop = (code: number): void => {
			if (stopped) return;
			stopped = true;
			clearTimeout(timer);
			watcher.close();
			// A batch in progress finishes first, so nothing prints after the command has returned.
			void (running ?? Promise.resolve()).then(() => resolve(code));
		};

		const run = async (): Promise<void> => {
			const paths = [...pending];
			pending.clear();
			const again = reload;
			reload = false;
			try {
				if (again) {
					await project.reload();
				} else {
					for (const file of paths) await project.update(file);
				}
				// After a broken config is fixed, the findings print again even when they're the same.
				if (!stopped) print(again && configBroken);
				if (again) configBroken = false;
			} catch (error) {
				// A broken config while it's being edited: say so, and go on with the last settings that worked.
				if (!(error instanceof ConfigError)) throw error;
				configBroken = true;
				if (!stopped) io.error(`${error.message}\n`);
			}
		};

		const settle = (): void => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				// One batch at a time: events during a batch wait for the next.
				if (running) return;
				running = run()
					.catch((error: unknown) => {
						io.error(`statefulcss: ${error instanceof Error ? error.message : String(error)}\n`);
						stop(exitCodes.failed);
					})
					.finally(() => {
						running = undefined;
						if (!stopped && (pending.size > 0 || reload)) settle();
					});
			}, settleMs);
		};

		watcher.on("change", (_type, name) => {
			if (stopped) return;
			const relative = typeof name === "string" ? name.split(path.sep).join("/") : "";
			if (relative === "") {
				// No name: the system dropped what changed, so the whole folder is read again, by hash.
				pending.add(project.folder);
			} else if (isConfigFile(relative)) {
				reload = true;
			} else if (!relative.split("/").some(neverRead)) {
				pending.add(path.join(project.folder, relative));
			} else {
				return;
			}
			settle();
		});
		watcher.on("error", (error) => {
			io.error(`Watching stopped: ${error.message}\n`);
			stop(exitCodes.failed);
		});
		watcher.on("close", () => stop(exitCodes.clean));
		if (signal.aborted) stop(exitCodes.clean);
	});
}

/**
 * A config file, at the top or in a folder below: the settings, or which folders are other projects, may have
 * changed. A `package.json` counts, since it may hold the settings.
 */
function isConfigFile(relative: string): boolean {
	const name = relative.slice(relative.lastIndexOf("/") + 1);
	return name === "package.json" || (configFileNames as readonly string[]).includes(name);
}

/** Never part of a project: `node_modules` and dot folders. Their events are dropped before they cost anything. */
function neverRead(name: string): boolean {
	return name === "node_modules" || (name.startsWith(".") && name !== "." && name !== "..");
}

function clock(): string {
	return new Date().toTimeString().slice(0, 8);
}

function paint(io: Io, format: Parameters<typeof styleText>[0], text: string): string {
	return io.color ? styleText(format, text, { validateStream: false }) : text;
}
