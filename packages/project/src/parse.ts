// Parsing one file, by its extension. The project's Stylelint config isn't read: this table is the whole rule.
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import postcss, { CssSyntaxError, type Document, type Root, type Syntax } from "postcss";
import html from "postcss-html";

import type { NotRead } from "./facts.js";

type Parse = (text: string, from: string) => Root | Document;

const parseCss: Parse = (text, from) => postcss.parse(text, { from });

/**
 * Parses a document's `<style>` blocks. `scss` is the project's postcss-scss, for `<style lang="scss">`; without it,
 * postcss-html looks from the working directory. Inline styles aren't read: when one makes the file unparsable, the
 * file is parsed again with every inline style blanked, each keeping its length so places don't move.
 */
function parseHtml(text: string, from: string, scss: Syntax | undefined): Root | Document {
	const syntax = scss ? html({ scss }) : html;
	if (!syntax.parse) throw new Error("postcss-html has no parser");
	let document: Root | Document;
	try {
		document = syntax.parse(text, { from });
	} catch (error) {
		const blanked = withoutInlineStyles(text);
		if (blanked === text) throw error;
		try {
			document = syntax.parse(blanked, { from });
		} catch {
			throw error;
		}
	}
	if (document.type !== "document") return document;
	const embedded = path.extname(from).toLowerCase();
	const kept = document.nodes.filter((root) => {
		const tagStart = styleTagStart(root);
		const inline = (root.source as { inline?: unknown } | undefined)?.inline === true;
		// A `<style>` written inside a string in an Astro or Svelte expression is text the page shows.
		const inExpression =
			(embedded === ".astro" || embedded === ".svelte") &&
			tagStart !== undefined &&
			insideExpression(text, tagStart);
		return !inline && !inExpression;
	});
	// postcss-html leaves a block's parent unset, so the document's list is replaced rather than each block removed.
	document.nodes = kept;
	return document;
}

/**
 * Blanks the value of every `style` attribute written in a tag of the markup, outside scripts and style blocks, so
 * a quote in a script's string can't reach into a stylesheet.
 */
function withoutInlineStyles(text: string): string {
	const skipped = rawTextRanges(text);
	return text.replace(
		/(<[a-z][^<>]*?\sstyle\s*=\s*)("[^"<>]*"|'[^'<>]*')/gi,
		(match: string, before: string, value: string, offset: number) => {
			if (skipped.some(([from, to]) => offset >= from && offset < to)) return match;
			const inner = value.slice(1, -1).replace(/[^\n]/g, " ");
			return `${before}${value[0]}${inner}${value[0]}`;
		},
	);
}

/** Where a document's comments, scripts and style blocks are: their text isn't markup. */
function rawTextRanges(text: string): [number, number][] {
	const ranges: [number, number][] = [];
	for (const match of text.matchAll(
		/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,
	)) {
		ranges.push([match.index, match.index + match[0].length]);
	}
	return ranges;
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
 * Whether an offset in an Astro or Svelte file falls inside a `{…}` expression of its markup. Frontmatter, scripts,
 * styles and comments are skipped. When the markup can't be read, the answer is no, which keeps the block.
 */
function insideExpression(text: string, offset: number): boolean {
	let at = 0;
	const frontmatter = /^\s*---\r?\n/.exec(text);
	if (frontmatter) {
		const end = text.indexOf("\n---", frontmatter[0].length - 1);
		if (end < 0) return false;
		at = end + 4;
	}
	const lower = text.toLowerCase();
	while (at < offset) {
		if (text.startsWith("<!--", at)) {
			const end = text.indexOf("-->", at + 4);
			if (end < 0) return false;
			at = end + 3;
		} else if (/^<(script|style)[\s>]/i.test(text.slice(at, at + 8))) {
			const name = lower.startsWith("<script", at) ? "script" : "style";
			const close = lower.indexOf(`</${name}`, at);
			if (close < 0) return false;
			at = close + name.length + 2;
		} else if (text.charAt(at) === "{") {
			const end = braceEnd(text, at);
			if (end === undefined) return false;
			if (end > offset) return true;
			at = end;
		} else if (text.charAt(at) === "<" && /[a-z]/i.test(text.charAt(at + 1))) {
			const end = tagEnd(text, at + 1);
			if (end === undefined) return false;
			// The block's own tag starts here, so nothing before it was left open.
			if (end > offset) return false;
			at = end;
		} else at++;
	}
	return false;
}

/** Just after a tag's `>`. A `>` inside quotes or a `{…}` value doesn't end it. */
function tagEnd(text: string, from: number): number | undefined {
	let at = from;
	while (at < text.length) {
		const character = text.charAt(at);
		if (character === ">") return at + 1;
		if (character === '"' || character === "'") {
			const end = text.indexOf(character, at + 1);
			if (end < 0) return undefined;
			at = end + 1;
		} else if (character === "{") {
			const end = braceEnd(text, at);
			if (end === undefined) return undefined;
			at = end;
		} else at++;
	}
	return undefined;
}

/**
 * Just after the `}` that closes the `{` at `from`, past nested braces and quoted strings. A quote right after a
 * letter or a digit is text, not a string: `It's` in a JSX element inside the expression.
 */
function braceEnd(text: string, from: number): number | undefined {
	let depth = 0;
	let at = from;
	while (at < text.length) {
		const character = text.charAt(at);
		const opensString =
			character === "`" ||
			((character === '"' || character === "'") && !/[\p{L}\p{N}]/u.test(text.charAt(at - 1)));
		if (opensString) {
			at++;
			while (at < text.length && text.charAt(at) !== character) at += text.charAt(at) === "\\" ? 2 : 1;
			at++;
			continue;
		}
		if (character === "{") depth++;
		else if (character === "}" && --depth === 0) return at + 1;
		at++;
	}
	return undefined;
}

/**
 * The `<style lang="…">` blocks of a document that gave no stylesheet: their language has no parser here, as
 * `lang="scss"` without postcss-scss. Each is listed, so the file isn't counted as fully read.
 */
export function stylesNotRead(text: string, document: Root | Document): { lang: string; offset: number }[] {
	if (document.type !== "document") return [];
	const read = new Set(
		document.nodes.flatMap((root) => {
			const start = root.type === "root" ? styleTagStart(root) : undefined;
			return start === undefined ? [] : [start];
		}),
	);
	// A tag in a comment or a script is no block, and one with `src` is read from its own file.
	const hidden = rawTextRanges(text).filter(([from]) => !/^<style/i.test(text.slice(from, from + 6)));
	const skipped: { lang: string; offset: number }[] = [];
	for (const match of text.matchAll(/<style\b[^>]*?\blang\s*=\s*["']?([\w-]+)[^>]*>/gi)) {
		const lang = match[1]?.toLowerCase() ?? "";
		if (lang === "css" || read.has(match.index) || /\bsrc\s*=/i.test(match[0])) continue;
		if (hidden.some(([from, to]) => match.index >= from && match.index < to)) continue;
		skipped.push({ lang, offset: match.index });
	}
	return skipped;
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

export type Parsed = { readonly root: Root | Document } | { readonly notRead: NotRead };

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
		return { root: parse(text, file) };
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
