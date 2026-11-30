import type { Root } from "postcss";

/**
 * What kind of stylesheet a root is. In a Vue file each `<style>` block is a root: a plain block styles the whole
 * page, a `scoped` one only its component, and a `module` one is a CSS Module. An Astro file scopes its `<style>`
 * blocks to the component unless they're `is:global` or `is:inline`. A Svelte file's `<style>` written at the top
 * level of the file is scoped, whatever its attributes: the compiler adds the file's class to its selectors, except
 * those written in `:global()` or a `:global { }` block. The walk reads that global CSS as a plain sheet beside it. A Svelte `<style>` inside an element or a block (`{#if}`,
 * `<svelte:head>`) isn't the component's stylesheet; it ships as a plain tag. Elsewhere, `*.module.css` (or `.scss`)
 * is a CSS Module and anything else is plain.
 */
export type SheetKind = "plain" | "scoped" | "module";

export function sheetKind(root: Root, path: string | undefined): SheetKind {
	// postcss-html keeps the markup before each <style> block; its opening tag is the last one there.
	const before: unknown = root.raws.codeBefore;
	const tag = typeof before === "string" ? styleTag(before) : undefined;
	if (tag !== undefined) {
		const names = tag.names;
		if (isSvelte(path)) return svelteNested(root, before as string, tag.at) ? "plain" : "scoped";
		if (names.includes("module")) return "module";
		if (names.includes("scoped")) return "scoped";
		if (isAstro(path) && !names.includes("is:global") && !names.includes("is:inline")) return "scoped";
		return "plain";
	}
	return path && /\.module\.[a-z]+$/i.test(path) ? "module" : "plain";
}

/**
 * The attribute names, lowercased, of the `<style>` tag that ends `markup`, and where the tag starts. Only names count: `data-note="a module"`
 * has no `module` attribute, and a `>` inside a quoted value doesn't end the tag. A `<style` inside a quoted value
 * isn't the tag, because reading from it doesn't end where the markup does.
 */
function styleTag(markup: string): { readonly names: string[]; readonly at: number } | undefined {
	const lower = markup.toLowerCase();
	let at = lower.lastIndexOf("<style");
	while (at >= 0) {
		const names = attributesFrom(markup, at + "<style".length);
		if (names !== undefined) return { names, at };
		at = at === 0 ? -1 : lower.lastIndexOf("<style", at - 1);
	}
	return undefined;
}

/**
 * Whether a sheet's build adds the file's scope to every selector, `@scope` limits included. Astro does, so a limit
 * written `to ([data-component])` stops only at components written in the same file. Vue and Svelte leave the
 * `@scope` prelude as written.
 */
export function scopesLimits(kind: SheetKind, path: string | undefined): boolean {
	return kind === "scoped" && isAstro(path);
}

function isAstro(path: string | undefined): boolean {
	return path !== undefined && /\.astro$/i.test(path);
}

function isSvelte(path: string | undefined): boolean {
	return path !== undefined && /\.svelte$/i.test(path);
}

/**
 * Whether a Svelte `<style>` is written inside an element or a block, so it isn't the component's stylesheet. `at`
 * is where its tag starts in `before`, the markup postcss-html kept before the block. It's nested only when the markup
 * before it leaves something open and the markup after it closes that. When
 * the markup can't be read with confidence, the block counts as the top-level one: reading a plain block as scoped
 * only softens a report, while the reverse could report a clash that doesn't exist.
 */
function svelteNested(root: Root, before: string, at: number): boolean {
	const input = root.source?.input as { readonly document?: unknown } | undefined;
	const start = root.source?.start?.offset;
	if (typeof input?.document !== "string" || start === undefined) return false;
	const document = input.document;
	const tagStart = start - before.length + at;
	if (tagStart < 0 || !document.startsWith("<style", tagStart)) return false;
	const close = document.toLowerCase().indexOf("</style", start);
	const closeEnd = close < 0 ? -1 : document.indexOf(">", close);
	if (closeEnd < 0) return false;
	const opened = depthOf(document.slice(0, tagStart));
	const after = depthOf(document.slice(closeEnd + 1));
	return (
		opened !== undefined && after !== undefined && opened.lowest >= 0 && opened.depth > 0 && after.lowest < 0
	);
}

/** Elements that never have a closing tag. */
const voidElements = new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"source",
	"track",
	"wbr",
]);

/** Elements whose content is text, read to their closing tag. */
const rawTextElements = new Set(["script", "style", "textarea", "title"]);

/**
 * How many elements and blocks a stretch of a Svelte file's markup leaves open, and the fewest it had open along the
 * way: `<div>` and `{#if …}` open one, `</div>` and `{/if}` close one. A negative count is a close for something
 * opened before the stretch. Undefined when the markup isn't read with confidence, as when a tag never ends.
 */
function depthOf(markup: string): { readonly depth: number; readonly lowest: number } | undefined {
	let lowest = 0;
	let depth = 0;
	let at = 0;
	while (at < markup.length) {
		const character = markup.charAt(at);
		if (markup.startsWith("<!--", at)) {
			const end = markup.indexOf("-->", at + 4);
			if (end < 0) return undefined;
			at = end + 3;
		} else if (character === "{") {
			const end = braceEnd(markup, at);
			if (end === undefined) return undefined;
			const opener = markup.charAt(at + 1);
			if (opener === "#") depth++;
			else if (opener === "/") depth--;
			at = end;
		} else if (character === "<" && markup.charAt(at + 1) === "/") {
			const end = markup.indexOf(">", at);
			if (end < 0) return undefined;
			depth--;
			at = end + 1;
		} else if (character === "<" && /[a-z]/i.test(markup.charAt(at + 1))) {
			const name = /^[^\s/>]+/.exec(markup.slice(at + 1))?.[0].toLowerCase() ?? "";
			const end = tagEnd(markup, at + 1 + name.length);
			if (end === undefined) return undefined;
			at = end;
			if (markup.charAt(end - 2) === "/" || voidElements.has(name)) continue;
			if (rawTextElements.has(name)) {
				const close = markup.toLowerCase().indexOf(`</${name}`, at);
				if (close < 0) return undefined;
				const closeEnd = markup.indexOf(">", close);
				if (closeEnd < 0) return undefined;
				at = closeEnd + 1;
				continue;
			}
			depth++;
		} else at++;
		lowest = Math.min(lowest, depth);
	}
	return { depth, lowest };
}

/** Where a tag's attributes end, just after its `>`. A `>` inside quotes or a `{…}` value doesn't end it. */
function tagEnd(markup: string, from: number): number | undefined {
	let at = from;
	while (at < markup.length) {
		const character = markup.charAt(at);
		if (character === ">") return at + 1;
		if (character === '"' || character === "'") {
			const end = markup.indexOf(character, at + 1);
			if (end < 0) return undefined;
			at = end + 1;
		} else if (character === "{") {
			const end = braceEnd(markup, at);
			if (end === undefined) return undefined;
			at = end;
		} else at++;
	}
	return undefined;
}

/** Just after the `}` that closes the `{` at `from`, past nested braces and quoted strings. */
function braceEnd(markup: string, from: number): number | undefined {
	let depth = 0;
	let at = from;
	while (at < markup.length) {
		const character = markup.charAt(at);
		if (character === '"' || character === "'" || character === "`") {
			at++;
			while (at < markup.length && markup.charAt(at) !== character) at += markup.charAt(at) === "\\" ? 2 : 1;
			at++;
			continue;
		}
		if (character === "{") depth++;
		else if (character === "}" && --depth === 0) return at + 1;
		at++;
	}
	return undefined;
}

/** Reads a tag's attributes from `start`, the HTML way, if the tag ends at the end of `markup` (but for space). */
function attributesFrom(markup: string, start: number): string[] | undefined {
	const names: string[] = [];
	let at = start;
	// `<styles>` isn't a style tag.
	if (at < markup.length && !/[\s/>]/.test(markup.charAt(at))) return undefined;
	for (;;) {
		while (at < markup.length && /[\s/]/.test(markup.charAt(at))) at++;
		if (at >= markup.length) return undefined;
		if (markup.charAt(at) === ">") return markup.slice(at + 1).trim() === "" ? names : undefined;

		const name = /^=?[^\s/>=]*/.exec(markup.slice(at))?.[0] ?? "";
		names.push(name.toLowerCase());
		at += name.length;
		while (at < markup.length && /\s/.test(markup.charAt(at))) at++;
		if (markup.charAt(at) !== "=") continue;

		at++;
		while (at < markup.length && /\s/.test(markup.charAt(at))) at++;
		const quote = markup.charAt(at);
		if (quote === '"' || quote === "'") {
			const end = markup.indexOf(quote, at + 1);
			if (end < 0) return undefined;
			at = end + 1;
		} else {
			while (at < markup.length && !/[\s>]/.test(markup.charAt(at))) at++;
		}
	}
}

/** The name a component's variables start with: its class in kebab-case (`.ButtonGroup` → `button-group`). */
export function kebabCase(name: string): string {
	return name
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
		.toLowerCase();
}
