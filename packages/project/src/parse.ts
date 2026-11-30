// Parsing one file, by its extension. The project's Stylelint config isn't read: this table is the whole rule.
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import postcss, { CssSyntaxError, type Document, type Root, type Syntax } from "postcss";
import html from "postcss-html";

import type { NotRead } from "./facts.js";
import { stylesheetText, unreadStyleBlocks, withoutInlineStyles } from "./markup.js";

type Parse = (text: string, from: string) => Root | Document;

const parseCss: Parse = (text, from) => postcss.parse(text, { from });

/**
 * Parses a document's `<style>` blocks. `scss` is the project's postcss-scss, for `<style lang="scss">`. The parser
 * sees the text with a `<style>` inside a JavaScript string hidden, and with the `lang` of a block it has no parser
 * for blanked, so it never looks for one elsewhere. Inline styles aren't read: when one makes the file unparsable,
 * the file is parsed again with every inline style blanked. Each change keeps the text's length.
 */
function parseHtml(text: string, from: string, scss: Syntax | undefined): Root | Document {
	const expressions = writesExpressions(from);
	const syntax = scss ? html({ scss }) : html;
	if (!syntax.parse) throw new Error("postcss-html has no parser");
	const seen = stylesheetText(text, expressions, scss ? withScss : withoutScss);
	let document: Root | Document;
	try {
		document = syntax.parse(seen, { from });
	} catch (error) {
		const blanked = withoutInlineStyles(seen, expressions);
		if (blanked === seen) throw error;
		try {
			document = syntax.parse(blanked, { from });
		} catch {
			throw error;
		}
	}
	if (document.type !== "document") return document;
	// postcss-html leaves a block's parent unset, so the document's list is replaced rather than each block removed.
	document.nodes = document.nodes.filter(
		(root) => (root.source as { inline?: unknown } | undefined)?.inline !== true,
	);
	return document;
}

/** The languages of `<style lang>` blocks there's a parser for. */
const withScss: ReadonlySet<string> = new Set(["css", "postcss", "scss"]);
const withoutScss: ReadonlySet<string> = new Set(["css", "postcss"]);

/** Astro and Svelte write `{…}` expressions in their markup. */
function writesExpressions(file: string): boolean {
	const extension = path.extname(file).toLowerCase();
	return extension === ".astro" || extension === ".svelte";
}

/** Where a block's `<style` tag starts in the document: postcss-html keeps the markup before the block. */
function styleTagStart(root: Root): number | undefined {
	const before: unknown = root.raws.codeBefore;
	const start = root.source?.start?.offset;
	if (typeof before !== "string" || start === undefined) return undefined;
	const at = before.toLowerCase().lastIndexOf("<style");
	return at < 0 ? undefined : start - before.length + at;
}

/**
 * The `<style lang="…">` blocks of a document that gave no stylesheet: their language has no parser here, as
 * `lang="scss"` without postcss-scss. Each is listed, so the file isn't counted as fully read.
 */
export function stylesNotRead(
	text: string,
	file: string,
	document: Root | Document,
	scssFound: boolean,
): { lang: string; offset: number }[] {
	if (document.type !== "document") return [];
	const expressions = writesExpressions(file);
	const read = new Set(
		document.nodes.flatMap((root) => {
			const start = root.type === "root" ? styleTagStart(root) : undefined;
			return start === undefined ? [] : [start];
		}),
	);
	const seen = stylesheetText(text, expressions, scssFound ? withScss : withoutScss);
	return unreadStyleBlocks(text, seen, expressions, read);
}

/**
 * postcss-scss is an optional peer: only SCSS projects need it, and they already have it for Stylelint. It's looked
 * for from the project's folder first, then from this package, so a command installed elsewhere finds the project's.
 */
const scssByFolder = new Map<string, Promise<Syntax | undefined>>();

function loadScss(folder: string): Promise<Syntax | undefined> {
	let loaded = scssByFolder.get(folder);
	if (!loaded) {
		loaded = importScss(folder);
		scssByFolder.set(folder, loaded);
	}
	return loaded;
}

async function importScss(folder: string): Promise<Syntax | undefined> {
	const syntaxOf = (module: { default?: Syntax } & Syntax): Syntax => module.default ?? module;
	try {
		const resolved = createRequire(path.join(folder, "package.json")).resolve("postcss-scss");
		return syntaxOf((await import(pathToFileURL(resolved).href)) as { default?: Syntax } & Syntax);
	} catch {
		try {
			return syntaxOf((await import("postcss-scss")) as { default?: Syntax } & Syntax);
		} catch {
			return undefined;
		}
	}
}

/** The extensions a project's files can have. Any other file is listed as not read. */
export const parsedExtensions = [".css", ".scss", ".astro", ".vue", ".svelte", ".html"] as const;

export type Parsed =
	/** `scss` says whether postcss-scss was found for the file's project. */
	{ readonly root: Root | Document; readonly scss: boolean } | { readonly notRead: NotRead };

/**
 * Parses a file's text. `file` is its absolute path; `relative` is its path from the project's folder, for places;
 * `folder` is the project's folder, where its own postcss-scss is looked for.
 * Never throws on the file's text: a parser's error is the file's `notRead`.
 */
export async function parseFile(
	file: string,
	relative: string,
	text: string,
	folder = path.dirname(file),
): Promise<Parsed> {
	const extension = path.extname(file).toLowerCase();
	const scss = extension === ".css" ? undefined : await loadScss(folder);
	let parse: Parse | undefined;
	if (extension === ".css") parse = parseCss;
	else if (extension === ".scss") {
		const parseScss = scss?.parse;
		parse = parseScss && ((source, from) => parseScss(source, { from }) as Root);
		if (!parse) {
			return {
				notRead: { reason: "no-parser", detail: "Install postcss-scss to read SCSS files.", at: undefined },
			};
		}
	} else if ((parsedExtensions as readonly string[]).includes(extension)) {
		parse = (source, from) => parseHtml(source, from, scss);
	}
	if (!parse) {
		return {
			notRead: {
				reason: "no-parser",
				detail: `No parser for "${extension || path.basename(file)}" files.`,
				at: undefined,
			},
		};
	}

	try {
		return { root: parse(text, file), scss: scss?.parse !== undefined };
	} catch (error) {
		if (error instanceof CssSyntaxError || isSyntaxError(error)) {
			const line = error.line ?? 1;
			const column = error.column ?? 1;
			return {
				notRead: {
					reason: "syntax-error",
					detail: error.reason ?? error.message,
					at: { file: relative, line, column, endLine: line, endColumn: column },
				},
			};
		}
		const message = error instanceof Error ? error.message : String(error);
		return { notRead: { reason: "syntax-error", detail: message, at: undefined } };
	}
}

/** A syntax error from another copy of PostCSS, as postcss-html may load its own. */
function isSyntaxError(
	error: unknown,
): error is { line?: number; column?: number; reason?: string; message: string } {
	return error instanceof Error && error.name === "CssSyntaxError";
}
