// Parsing one file, by its extension. The project's Stylelint config isn't read: this table is the whole rule.
import path from "node:path";

import postcss, { CssSyntaxError, type Document, type Root } from "postcss";
import html from "postcss-html";

import type { NotRead } from "./facts.js";

type Parse = (text: string, from: string) => Root | Document;

const parseCss: Parse = (text, from) => postcss.parse(text, { from });

const parseHtml: Parse = (text, from) => {
	if (!html.parse) throw new Error("postcss-html has no parser");
	// Inline styles aren't read, so their text can't make the file unreadable. Each value keeps its length, so places
	// in the file don't move.
	const document = html.parse(withoutInlineStyles(text), { from });
	if (document.type !== "document") return document;
	const embedded = path.extname(from).toLowerCase();
	const kept = document.nodes.filter((root) => {
		const tagStart = styleTagStart(root);
		const inline = (root.source as { inline?: unknown } | undefined)?.inline === true;
		// A `<style>` written inside an Astro or Svelte expression is text the page shows, not a stylesheet.
		const inExpression =
			(embedded === ".astro" || embedded === ".svelte") &&
			tagStart !== undefined &&
			insideExpression(text, tagStart);
		return !inline && !inExpression;
	});
	// postcss-html leaves a block's parent unset, so the document's list is replaced rather than each block removed.
	document.nodes = kept;
	return document;
};

/** Blanks the value of every `style` attribute. */
function withoutInlineStyles(text: string): string {
	return text.replace(/(\sstyle\s*=\s*)("[^"]*"|'[^']*')/gi, (_match, before: string, value: string) => {
		const inner = value.slice(1, -1).replace(/[^\n]/g, " ");
		return `${before}${value[0]}${inner}${value[0]}`;
	});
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

/** Just after the `}` that closes the `{` at `from`, past nested braces and quoted strings. */
function braceEnd(text: string, from: number): number | undefined {
	let depth = 0;
	let at = from;
	while (at < text.length) {
		const character = text.charAt(at);
		if (character === '"' || character === "'" || character === "`") {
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
	const skipped: { lang: string; offset: number }[] = [];
	for (const match of text.matchAll(/<style\b[^>]*?\blang\s*=\s*["']?([\w-]+)[^>]*>/gi)) {
		const lang = match[1]?.toLowerCase() ?? "";
		if (lang !== "css" && !read.has(match.index)) skipped.push({ lang, offset: match.index });
	}
	return skipped;
}

/** postcss-scss is an optional peer: only SCSS projects need it, and they already have it for Stylelint. */
let scss: Promise<Parse | undefined> | undefined;

function loadScss(): Promise<Parse | undefined> {
	scss ??= import("postcss-scss").then(
		(module: { default: { parse: (text: string, options: { from: string }) => Root } }) =>
			(text: string, from: string) =>
				module.default.parse(text, { from }),
		() => undefined,
	);
	return scss;
}

/** The extensions a project's files can have. Any other file is listed as not read. */
export const parsedExtensions = [".css", ".scss", ".astro", ".vue", ".svelte", ".html"] as const;

export type Parsed = { readonly root: Root | Document } | { readonly notRead: NotRead };

/**
 * Parses a file's text. `file` is its absolute path; `relative` is its path from the project's folder, for places.
 * Never throws on the file's text: a parser's error is the file's `notRead`.
 */
export async function parseFile(file: string, relative: string, text: string): Promise<Parsed> {
	const extension = path.extname(file).toLowerCase();
	let parse: Parse | undefined;
	if (extension === ".css") parse = parseCss;
	else if (extension === ".scss") {
		parse = await loadScss();
		if (!parse) {
			return {
				notRead: { reason: "no-parser", detail: "Install postcss-scss to read SCSS files.", at: undefined },
			};
		}
	} else if ((parsedExtensions as readonly string[]).includes(extension)) parse = parseHtml;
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
