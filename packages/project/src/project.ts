// A project: the folder of one `statefulcss.config`, and every file under it that the config's globs match.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { findConfig, type Settings } from "@statefulcss/config";
import { analyze } from "@statefulcss/core";

import { checkComponentNames, componentNames } from "./checks/component-names.js";
import { checkComponentVariableOwners, componentVariableOwners } from "./checks/component-variable-owners.js";
import { checkQueryVariableOwners, queryVariableOwners } from "./checks/query-variable-owners.js";
import type { Finding } from "./checks/finding.js";
import { factsOf, type FileFacts, locator, unreadFacts } from "./facts.js";
import { listFiles, relativePath } from "./files.js";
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
	readonly graph: ProjectGraph;
	/** Every check's findings, from the current graph, in the order of their places. */
	findings(): Finding[];
}

/**
 * Finds the config, lists the project's files and reads them all. A file that can't be read is in the graph with its
 * reason; nothing in it reaches the indexes.
 *
 * @throws {ConfigError} When the config can't be read or checked.
 */
export async function openProject(options: OpenOptions = {}): Promise<Project> {
	const start = path.resolve(options.folder ?? process.cwd());
	// The search starts in a folder's own files, so it asks from a file inside it.
	const found = await findConfig(path.join(start, "statefulcss.config.json"));
	const folder = found.file ? found.folder : start;
	const settings = found.settings;

	const files = await listFiles(folder, settings);
	const facts = await Promise.all(files.map((file) => readFacts(folder, file, settings)));
	const graph = joinGraph(folder, settings, facts);
	let findings: Finding[] | undefined;

	return {
		folder,
		configFile: found.file,
		settings,
		graph,
		findings: () => (findings ??= runChecks(graph)),
	};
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
	const hash = createHash("sha256").update(text).digest("hex");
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
