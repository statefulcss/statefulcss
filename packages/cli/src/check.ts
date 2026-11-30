// `statefulcss check`: the checks a linter that reads one file at a time can't run, over the whole project.
import { stat } from "node:fs/promises";
import path from "node:path";
import { styleText } from "node:util";

import { ConfigError } from "@statefulcss/config";
import { type Finding, type Location, openProject, type Project } from "@statefulcss/project";

export interface CheckOptions {
	readonly project?: string;
	/** `stylish` by default. */
	readonly format?: Format;
	readonly maxWarnings?: number;
	readonly quiet?: boolean;
	readonly verbose?: boolean;
	readonly watch?: boolean;
}

/** How findings are printed: for people, or as JSON for tools. */
export const formats = ["stylish", "json"] as const;
export type Format = (typeof formats)[number];

/** Where the command writes, and from where it runs. */
export interface Io {
	readonly cwd: string;
	readonly out: (text: string) => void;
	readonly error: (text: string) => void;
	readonly color: boolean;
	/** Stops a watching run. Without one, Ctrl+C (SIGINT) or SIGTERM does. */
	readonly signal?: AbortSignal;
}

/** The exit codes, as ESLint's. */
export const exitCodes = {
	/** No errors, and no more warnings than `--max-warnings` allows. */
	clean: 0,
	/** At least one error, or too many warnings. */
	findings: 1,
	/** The run itself failed: a config error, a bad option, no file matched, a fault of the command's own. */
	failed: 2,
} as const;

export async function runCheck(options: CheckOptions, io: Io): Promise<number> {
	const project = await openFor(options, io);
	if (typeof project === "number") return project;
	if (project.graph.files.length === 0) {
		io.error(noFiles(project, io));
		return exitCodes.failed;
	}
	const { text, code } = report(project, options, io);
	io.out(text);
	return code;
}

/** The project `--project` names, or the exit code of a run that can't start, with its reason printed. */
export async function openFor(options: CheckOptions, io: Io): Promise<Project | number> {
	const folder = path.resolve(io.cwd, options.project ?? ".");
	if (!(await isFolder(folder))) {
		io.error(`--project ${options.project ?? "."} isn't a folder. Give the project's folder.\n`);
		return exitCodes.failed;
	}
	try {
		return await openProject({ folder });
	} catch (error) {
		// The config check: a config that can't be read or checked stops the run with its own message.
		if (error instanceof ConfigError) {
			io.error(`${error.message}\n`);
			return exitCodes.failed;
		}
		throw error;
	}
}

export function noFiles(project: Project, io: Io): string {
	return `No file in ${displayPath(io.cwd, project.folder) || "."} matches the "files" setting (${project.settings.files.join(", ")}).\n`;
}

/** What a run prints for the project as it is now, the findings it shows, and its exit code. */
export function report(
	project: Project,
	options: CheckOptions,
	io: Io,
	space = 2,
): { text: string; shown: Finding[]; code: number } {
	const all = project.findings();
	const shown = options.quiet ? all.filter((finding) => finding.severity === "error") : all;
	const errors = shown.filter((finding) => finding.severity === "error").length;
	const warnings = shown.length - errors;
	const text =
		options.format === "json"
			? json(project, shown, space)
			: stylish(project, shown, { errors, warnings, verbose: options.verbose === true }, io);
	const tooManyWarnings = options.maxWarnings !== undefined && warnings > options.maxWarnings;
	return { text, shown, code: errors > 0 || tooManyWarnings ? exitCodes.findings : exitCodes.clean };
}

interface Counts {
	readonly errors: number;
	readonly warnings: number;
	readonly verbose: boolean;
}

/** The findings by file, in the shape Stylelint and ESLint print, and a summary that says what wasn't checked. */
export function stylish(project: Project, findings: readonly Finding[], counts: Counts, io: Io): string {
	const paint = (format: Parameters<typeof styleText>[0], text: string): string =>
		io.color ? styleText(format, text, { validateStream: false }) : text;
	const shownPath = (file: string): string => displayPath(io.cwd, path.join(project.folder, file));
	const lines: string[] = [];

	const byFile = new Map<string, Finding[]>();
	for (const finding of findings)
		byFile.set(finding.at.file, [...(byFile.get(finding.at.file) ?? []), finding]);
	for (const [file, inFile] of byFile) {
		lines.push(paint("underline", shownPath(file)));
		const places = inFile.map((finding) => `${finding.at.line}:${finding.at.column}`);
		const width = Math.max(...places.map((place) => place.length));
		inFile.forEach((finding, index) => {
			const place = (places[index] ?? "").padEnd(width);
			const severity = finding.severity === "error" ? paint("red", "error  ") : paint("yellow", "warning");
			lines.push(`  ${paint("dim", place)}  ${severity}  ${finding.message}  ${paint("dim", finding.check)}`);
			const indent = " ".repeat(2 + width + 2 + 7 + 2);
			for (const other of finding.related)
				lines.push(`${indent}${paint("dim", `also at ${placeOf(other.at, shownPath)}`)}`);
		});
		lines.push("");
	}

	const problems = counts.errors + counts.warnings;
	const tally = `${plural(counts.errors, "error")}, ${plural(counts.warnings, "warning")}`;
	lines.push(
		problems === 0
			? paint("green", "✔ No problems")
			: paint(counts.errors > 0 ? "red" : "yellow", `✖ ${tally}`),
	);

	const graph = project.graph;
	const unread = graph.files.filter((file) => file.notRead !== undefined);
	// A file read but holding syntax that wasn't: a style block with no parser, an `@include`, `#{$name}`.
	const partly = graph.files.filter((file) => file.notRead === undefined && file.unknowns.length > 0);
	const read = graph.files.length - unread.length;
	let summary = `  ${plural(read, "file")} read, ${plural(componentCount(graph), "component")}.`;
	const gaps = [
		unread.length > 0
			? `${plural(unread.length, "file")} ${unread.length === 1 ? "wasn't" : "weren't"} read`
			: "",
		partly.length > 0
			? `${plural(partly.length, "file")} ${partly.length === 1 ? "wasn't" : "weren't"} fully read`
			: "",
	].filter(Boolean);
	if (gaps.length > 0) {
		const sentence = gaps.join(" and ");
		summary += ` ${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}${counts.verbose ? ":" : " (--verbose lists them)."}`;
	}
	lines.push(summary);

	if (counts.verbose) {
		for (const file of unread) {
			const at = file.notRead?.at ? `:${file.notRead.at.line}:${file.notRead.at.column}` : "";
			lines.push(`    ${shownPath(file.path)}${at}  ${file.notRead?.detail ?? ""}`);
		}
		for (const file of partly) {
			for (const unknown of file.unknowns) {
				lines.push(
					`    ${placeOf(unknown.at, shownPath)}  ${describeUnknown(unknown.reason, unknown.detail)}`,
				);
			}
		}
	}
	return `${lines.join("\n")}\n`;
}

/** What `--format json` prints. Places are from the project's folder; `project` is that folder, absolute. */
export interface CheckReport {
	readonly version: 1;
	readonly project: string;
	readonly files: number;
	readonly components: number;
	readonly findings: readonly Finding[];
	/** Files that weren't read at all, and why. */
	readonly notRead: readonly { readonly file: string; readonly reason: string; readonly detail: string }[];
	/** Syntax in a read file that wasn't read: a style block with no parser, an `@include`, `#{$name}`. */
	readonly notFullyRead: readonly {
		readonly at: Location;
		readonly reason: string;
		readonly detail: string;
	}[];
	/** Components with elements whose declarations aren't fully known. */
	readonly notChecked: readonly {
		readonly component: string;
		readonly file: string;
		readonly reason: string;
	}[];
}

/** The run as JSON, for tools. It lists everything, as `--verbose` does for people. */
export function json(project: Project, findings: readonly Finding[], space = 2): string {
	const graph = project.graph;
	const defined = new Set(graph.components.map((component) => component.name));
	const report: CheckReport = {
		version: 1,
		project: project.folder,
		files: graph.files.filter((file) => file.notRead === undefined).length,
		components: componentCount(graph),
		findings,
		notRead: graph.files.flatMap((file) =>
			file.notRead ? [{ file: file.path, reason: file.notRead.reason, detail: file.notRead.detail }] : [],
		),
		notFullyRead: graph.files.flatMap((file) =>
			file.notRead
				? []
				: file.unknowns.map((unknown) => ({
						at: unknown.at,
						reason: unknown.reason,
						detail: describeUnknown(unknown.reason, unknown.detail),
					})),
		),
		notChecked: graph.files.flatMap((file) =>
			file.components
				// Only a component the project defines: a plain class under attribute roots is none.
				.filter((component) => component.incomplete.length > 0 && defined.has(component.name))
				.map((component) => ({
					component: component.name,
					file: file.path,
					reason: `Holds syntax that wasn't read on ${component.incomplete
						.map((element) =>
							element.kind === "root"
								? "the root"
								: element.kind === "other"
									? element.key
									: `the ${element.kind} "${element.name}"`,
						)
						.join(", ")}.`,
				})),
		),
	};
	return `${JSON.stringify(report, null, space)}\n`;
}

/** Every definition counts: two CSS Modules with a `.root` each are two components. */
function componentCount(graph: Project["graph"]): number {
	return graph.components.reduce((count, component) => count + component.definitions.length, 0);
}

async function isFolder(folder: string): Promise<boolean> {
	try {
		return (await stat(folder)).isDirectory();
	} catch {
		return false;
	}
}

/** Why some syntax wasn't read, in words. */
const unknownReasons: Record<string, string> = {
	interpolation: "An interpolated name isn't read",
	"template-placeholder": "A template placeholder isn't read",
	"unknown-at-rule": "This at-rule isn't read",
	"unparsable-selector": "This selector can't be parsed",
	"nested-property": "A nested property isn't read",
	"scope-root": "This @scope's root isn't read",
	internal: "This wasn't read",
};

function describeUnknown(reason: string, detail: string | undefined): string {
	if (reason === "no-parser") return detail ?? "No parser for this block.";
	const said = unknownReasons[reason] ?? "This wasn't read";
	return detail ? `${said}: ${detail}` : `${said}.`;
}

function placeOf(at: Location, shownPath: (file: string) => string): string {
	return `${shownPath(at.file)}:${at.line}:${at.column}`;
}

/** A path as the person running the command can open it: from the working directory, with `/`. */
function displayPath(cwd: string, file: string): string {
	return path.relative(cwd, file).split(path.sep).join("/");
}

function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? "" : "s"}`;
}
