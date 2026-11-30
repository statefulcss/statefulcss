// A project: the folder of one `statefulcss.config`, and every file under it that the config's globs match.
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

import { findConfig, type Settings } from "@statefulcss/config";
import { analyze } from "@statefulcss/core";

import { checkComponentNames, componentNames } from "./checks/component-names.js";
import { checkComponentVariableOwners, componentVariableOwners } from "./checks/component-variable-owners.js";
import { checkQueryVariableOwners, queryVariableOwners } from "./checks/query-variable-owners.js";
import type { Finding } from "./checks/finding.js";
import { factsOf, type FileFacts, locator, unreadFacts } from "./facts.js";
import { isProjectFile, listFiles, outside, relativePath } from "./files.js";
import { joinGraph, type ProjectGraph } from "./graph.js";
import { parseFile, stylesNotRead } from "./parse.js";

export interface OpenOptions {
	/** Where to look for the config, up from here. Default: the working directory. */
	readonly folder?: string;
}

export interface Project {
	/** Absolute: the config's folder, or with no config, the folder the search started from. */
	readonly folder: string;
	/** The config file the settings came from; undefined with none. */
	readonly configFile: string | undefined;
	readonly settings: Settings;
	/** Joined when first asked for after a change. */
	readonly graph: ProjectGraph;
	/** Every check's findings, from the current graph, in the order of their places. */
	findings(): Finding[];
	/**
	 * Reads one file again: from disk, or from the text an editor or a bundler holds, saved or not. A path that isn't
	 * a file of the project (the globs leave it out, or it's gone) leaves the project, if it was in it. A file whose
	 * text has the same hash keeps its facts, and the graph stays.
	 */
	update(file: string, text?: string): Promise<void>;
	/** The file is gone. */
	remove(file: string): Promise<void>;
	/**
	 * The config changed: finds it again, lists the files and reads them all. When the config can't be read, the
	 * project stays as it was and the error is thrown.
	 */
	reload(): Promise<void>;
}

/**
 * Finds the config, lists the project's files and reads them all. A file that can't be read is in the graph with its
 * reason; nothing in it reaches the indexes.
 *
 * Changes made with `update`, `remove` and `reload` run one at a time, in the order they were asked for, so the last
 * one asked for wins.
 *
 * @throws {ConfigError} When the config can't be read or checked.
 */
export async function openProject(options: OpenOptions = {}): Promise<Project> {
	const start = path.resolve(options.folder ?? process.cwd());
	let state = await readProject(start);
	let graph: ProjectGraph | undefined;
	let findings: Finding[] | undefined;
	const changed = (): void => {
		graph = undefined;
		findings = undefined;
	};
	const joined = (): ProjectGraph =>
		(graph ??= joinGraph(state.folder, state.settings, [...state.facts.values()]));

	// One change at a time: a slow read must not land after a later one.
	let queue: Promise<unknown> = Promise.resolve();
	const inTurn = (change: () => Promise<void>): Promise<void> => {
		const next = queue.then(change);
		queue = next.catch(() => {});
		return next;
	};

	/** Drops the file at this path, or every file under it when it's a folder. */
	const removeAt = (relative: string): void => {
		for (const known of [...state.facts.keys()]) {
			if (relative === "" || known === relative || known.startsWith(`${relative}/`)) {
				state.facts.delete(known);
				changed();
			}
		}
	};

	/** Reads one file of the project again, unless its text is the one its facts came from. */
	const readAgain = async (relative: string, text: string | undefined): Promise<void> => {
		const { folder, settings } = state;
		const absolute = path.join(folder, relative);
		let source = text;
		if (source === undefined) {
			try {
				source = await readFile(absolute, "utf8");
			} catch {
				// Gone or replaced since it was looked at: decide again, as a fresh read would.
				if (!(await isProjectFile(folder, settings, absolute))) {
					removeAt(relative);
					return;
				}
				state.facts.set(relative, await readFacts(folder, absolute, settings));
				changed();
				return;
			}
		}
		// Text read from disk is always well formed, so an editor's text is made so too: the hash is of what's parsed.
		source = wellFormed(source);
		// The same text gives the same facts: a save without changes costs one hash.
		if (state.facts.get(relative)?.hash === hashOf(source)) return;
		state.facts.set(relative, await factsFromText(folder, absolute, source, settings));
		changed();
	};

	return {
		get folder() {
			return state.folder;
		},
		get configFile() {
			return state.configFile;
		},
		get settings() {
			return state.settings;
		},
		get graph() {
			return joined();
		},
		findings: () => (findings ??= runChecks(joined())),
		update: (file, text) =>
			inTurn(async () => {
				const { folder, settings } = state;
				const absolute = path.resolve(folder, file);
				const relative = relativePath(folder, absolute);
				if (outside(relative)) return;
				if (await isProjectFile(folder, settings, absolute)) return readAgain(relative, text);
				// Not a file of the project: whatever was at this path, or under it, is gone.
				removeAt(relative);
				// A folder, a renamed one say: its files as a fresh read lists them.
				const isFolder = await stat(absolute).then(
					(stats) => stats.isDirectory(),
					() => false,
				);
				if (!isFolder) return;
				for (const listed of await listFiles(folder, settings)) {
					const one = relativePath(folder, listed);
					if (relative === "" || one.startsWith(`${relative}/`)) await readAgain(one, undefined);
				}
			}),
		remove: (file) =>
			inTurn(async () => {
				const relative = relativePath(state.folder, path.resolve(state.folder, file));
				if (!outside(relative)) removeAt(relative);
			}),
		reload: () =>
			inTurn(async () => {
				state = await readProject(start, state);
				changed();
			}),
	};
}

interface ProjectState {
	readonly folder: string;
	readonly configFile: string | undefined;
	readonly settings: Settings;
	/** By path from the folder. */
	readonly facts: Map<string, FileFacts>;
}

/**
 * Finds the config, lists the files and reads them. With the state before a reload, a file keeps its facts when the
 * settings and its text are both unchanged, so reading everything again costs a hash for each file, not a parse.
 */
async function readProject(start: string, before?: ProjectState): Promise<ProjectState> {
	// The search starts in a folder's own files, so it asks from a file inside it.
	const found = await findConfig(path.join(start, "statefulcss.config.json"));
	const folder = found.file ? found.folder : start;
	const settings = found.settings;
	const files = await listFiles(folder, settings);
	const reusable =
		before && before.folder === folder && isDeepStrictEqual(before.settings, settings)
			? before.facts
			: undefined;
	const facts = await Promise.all(
		files.map(async (file) => {
			const kept = reusable?.get(relativePath(folder, file));
			if (!kept) return readFacts(folder, file, settings);
			let text: string;
			try {
				text = wellFormed(await readFile(file, "utf8"));
			} catch {
				return readFacts(folder, file, settings);
			}
			return kept.hash === hashOf(text) ? kept : factsFromText(folder, file, text, settings);
		}),
	);
	return {
		folder,
		configFile: found.file,
		settings,
		facts: new Map(facts.map((one) => [one.path, one])),
	};
}

/**
 * The text with each lone surrogate made U+FFFD, as writing it to disk and reading it back does, so an editor's text
 * and the saved file give one hash and one parse.
 */
function wellFormed(text: string): string {
	return text.replace(/\p{Surrogate}/gu, "\uFFFD");
}

function hashOf(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}

/** One file's facts, from its text on disk. */
export async function readFacts(folder: string, file: string, settings: Settings): Promise<FileFacts> {
	let text: string;
	try {
		text = await readFile(file, "utf8");
	} catch (error) {
		// One file that can't be read doesn't stop the others.
		const detail = error instanceof Error ? error.message : String(error);
		return unreadFacts(relativePath(folder, file), "", { reason: "unreadable", detail, at: undefined });
	}
	return factsFromText(folder, file, text, settings);
}

/** One file's facts, from its text: saved, or as an editor or a bundler holds it. */
export async function factsFromText(
	folder: string,
	file: string,
	text: string,
	settings: Settings,
): Promise<FileFacts> {
	const relative = relativePath(folder, file);
	text = wellFormed(text);
	const hash = hashOf(text);
	const parsed = await parseFile(file, relative, text, folder);
	if ("notRead" in parsed) return unreadFacts(relative, hash, parsed.notRead);
	const embedded = parsed.root.type === "document";
	const facts = factsOf(analyze(parsed.root, settings), relative, hash, text, embedded);
	const skipped = stylesNotRead(text, file, parsed.root, parsed.scss);
	if (skipped.length === 0) return facts;
	const locate = locator(relative, text, embedded);
	return {
		...facts,
		unknowns: [
			...facts.unknowns,
			...skipped.map(({ lang, offset }) => ({
				reason: "no-parser",
				detail:
					lang === "scss"
						? `A <style lang="scss"> block needs postcss-scss.`
						: `No parser for a <style lang="${lang}"> block.`,
				at: locate.range(offset, offset + "<style".length),
			})),
		],
	};
}

/**
 * Every check's findings, as the `checks` setting asks: `"off"` runs none of a check, `"warning"` makes all of its
 * findings warnings, and `"error"` keeps the severities the check gives.
 */
function runChecks(graph: ProjectGraph): Finding[] {
	const checks = [
		[componentNames, checkComponentNames],
		[componentVariableOwners, checkComponentVariableOwners],
		[queryVariableOwners, checkQueryVariableOwners],
	] as const;
	return checks
		.flatMap(([id, check]) => {
			const setting = graph.settings.checks[id];
			if (setting === "off") return [];
			const found = check(graph);
			return setting === "warning"
				? found.map((finding) => ({ ...finding, severity: "warning" as const }))
				: found;
		})
		.sort(byPlace);
}

function byPlace(a: Finding, b: Finding): number {
	return (
		(a.at.file < b.at.file ? -1 : a.at.file > b.at.file ? 1 : 0) ||
		a.at.line - b.at.line ||
		a.at.column - b.at.column
	);
}
