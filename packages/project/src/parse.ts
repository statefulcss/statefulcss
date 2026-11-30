// Parsing one file, by its extension. The project's Stylelint config isn't read: this table is the whole rule.
import path from "node:path";

import postcss, { CssSyntaxError, type Document, type Root } from "postcss";
import html from "postcss-html";

import type { NotRead } from "./facts.js";

type Parse = (text: string, from: string) => Root | Document;

const parseCss: Parse = (text, from) => postcss.parse(text, { from });

const parseHtml: Parse = (text, from) => {
	if (!html.parse) throw new Error("postcss-html has no parser");
	return html.parse(text, { from });
};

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
