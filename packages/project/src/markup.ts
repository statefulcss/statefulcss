// Reading the markup around a component's `<style>` blocks, just enough to tell which blocks are stylesheets. Every
// change made to the text keeps its length, so places in the file don't move. Nothing here parses JavaScript: a
// mistake on one line of markup can't spread to the rest of the file.

/** A tag's attribute, with where its value is written in the file. */
interface Attribute {
	readonly name: string;
	/** The value as written, quotes included; undefined for an attribute with no value. */
	readonly value: string | undefined;
	readonly valueStart: number;
}

/** A start tag in the markup: `<div class="a">`. */
export interface Tag {
	readonly name: string;
	readonly start: number;
	readonly end: number;
	readonly attributes: readonly Attribute[];
}

/** Elements whose content is text, not markup. */
const rawTextElements = new Set(["script", "style", "textarea", "title"]);

/**
 * Reads a start tag at `start` (its `<`). Attribute values may be quoted, or `{…}` expressions in Astro and Svelte.
 * Undefined when the tag never ends.
 */
function readTag(text: string, start: number, expressions: boolean): Tag | undefined {
	const name = /^<([a-z][^\s/>]*)/i.exec(text.slice(start, start + 200))?.[1];
	if (!name) return undefined;
	const attributes: Attribute[] = [];
	let at = start + 1 + name.length;
	while (at < text.length) {
		while (/[\s/]/.test(text.charAt(at))) at++;
		const character = text.charAt(at);
		if (character === ">") return { name: name.toLowerCase(), start, end: at + 1, attributes };
		if (character === "") return undefined;
		if (expressions && character === "{") {
			// A spread or shorthand attribute: `{...props}`.
			const end = braceEnd(text, at);
			if (end === undefined) return undefined;
			at = end;
			continue;
		}
		const attributeName = /^[^\s/>=]+/.exec(text.slice(at))?.[0] ?? character;
		at += attributeName.length;
		while (/\s/.test(text.charAt(at))) at++;
		if (text.charAt(at) !== "=") {
			attributes.push({ name: attributeName.toLowerCase(), value: undefined, valueStart: at });
			continue;
		}
		at++;
		while (/\s/.test(text.charAt(at))) at++;
		const valueStart = at;
		const quote = text.charAt(at);
		if (quote === '"' || quote === "'") {
			const end = text.indexOf(quote, at + 1);
			if (end < 0) return undefined;
			at = end + 1;
		} else if (expressions && quote === "{") {
			const end = braceEnd(text, at);
			if (end === undefined) return undefined;
			at = end;
		} else {
			while (at < text.length && !/[\s>]/.test(text.charAt(at))) at++;
		}
		attributes.push({ name: attributeName.toLowerCase(), value: text.slice(valueStart, at), valueStart });
	}
	return undefined;
}

/** Just after the `}` that closes the `{` at `from`, counting nested braces. Strings were blanked before. */
function braceEnd(text: string, from: number): number | undefined {
	let depth = 0;
	for (let at = from; at < text.length; at++) {
		const character = text.charAt(at);
		if (character === "{") depth++;
		else if (character === "}" && --depth === 0) return at + 1;
	}
	return undefined;
}

/**
 * Every start tag of the markup, read one after another: Astro's frontmatter, comments, and the text of scripts,
 * style blocks, textareas and titles are skipped, and so is a tag written inside another tag's attribute value.
 */
export function markupTags(text: string, expressions: boolean): Tag[] {
	const tags: Tag[] = [];
	const lower = text.toLowerCase();
	let at = expressions ? frontmatterEnd(text) : 0;
	while (at < text.length) {
		const next = text.indexOf("<", at);
		if (next < 0) break;
		if (text.startsWith("<!--", next)) {
			const end = text.indexOf("-->", next + 4);
			if (end < 0) break;
			at = end + 3;
			continue;
		}
		const tag = /[a-z]/i.test(text.charAt(next + 1)) ? readTag(text, next, expressions) : undefined;
		if (!tag) {
			at = next + 1;
			continue;
		}
		tags.push(tag);
		at = tag.end;
		if (rawTextElements.has(tag.name)) {
			const close = lower.indexOf(`</${tag.name}`, at);
			if (close < 0) break;
			at = close;
		}
	}
	return tags;
}

/** Where an Astro file's frontmatter ends: its code is no markup. */
function frontmatterEnd(text: string): number {
	const start = /^\s*---\r?\n/.exec(text);
	if (!start) return 0;
	const end = text.indexOf("\n---", start[0].length - 1);
	return end < 0 ? 0 : end + 4;
}

/** Blanks the value of every `style` attribute in the markup. Each keeps its quotes and its length. */
export function withoutInlineStyles(text: string, expressions: boolean): string {
	let result = text;
	for (const tag of markupTags(text, expressions)) {
		for (const attribute of tag.attributes) {
			const value = attribute.value;
			if (attribute.name !== "style" || !value || !/^["']/.test(value)) continue;
			const blank = value.slice(1, -1).replace(/[^\n]/g, " ");
			result = `${result.slice(0, attribute.valueStart + 1)}${blank}${result.slice(attribute.valueStart + value.length - 1)}`;
		}
	}
	return result;
}

/**
 * Blanks every `<` inside a JavaScript string in an Astro or Svelte file's markup, so `{'<style>…</style>'}`,
 * `{'<!--'}` or `{'<script>'}` shown as text can't open a block. A string counts when its quote follows JavaScript
 * punctuation (`{ ( = , : ? [`) and it closes on the same line; a template literal runs to the line's last backtick.
 * `It's` in text is no string, and one line can't change how another is read.
 */
function withoutTagsInStrings(text: string): string {
	return text.replace(/[^\n]+/g, (line) => {
		let result = line;
		for (const match of line.matchAll(/[{(=,:?[]\s*(["'`])/g)) {
			const quote = match[1] ?? "";
			const open = match.index + match[0].length - 1;
			const close = quote === "`" ? line.lastIndexOf("`") : closingQuote(line, open, quote);
			if (close <= open) continue;
			result = `${result.slice(0, open)}${result.slice(open, close).replace(/</g, " ")}${result.slice(close)}`;
		}
		return result;
	});
}

/** Where a quoted string that opens at `open` closes on its line, past escaped quotes; -1 when it doesn't. */
function closingQuote(line: string, open: number, quote: string): number {
	for (let at = open + 1; at < line.length; at++) {
		if (line.charAt(at) === "\\") at++;
		else if (line.charAt(at) === quote) return at;
	}
	return -1;
}

/** The language a `<style>` tag names: `lang="scss"`, or the legacy `type="text/scss"`. */
function languageOf(tag: Tag): { readonly start: number; readonly name: string } | undefined {
	for (const attribute of tag.attributes) {
		const value = attribute.value;
		if (!value) continue;
		const quoted = /^["']/.test(value) ? 1 : 0;
		const inner = value.slice(quoted, value.length - quoted);
		if (attribute.name === "lang") return { start: attribute.valueStart + quoted, name: inner };
		const type = /^text\//i.exec(inner);
		if (attribute.name === "type" && type) {
			return { start: attribute.valueStart + quoted + type[0].length, name: inner.slice(type[0].length) };
		}
	}
	return undefined;
}

/**
 * The text a parser of `<style>` blocks should see: in Astro and Svelte, tags shown as text inside JavaScript
 * strings are hidden, and every block in a language with no parser here gets a blank language, so nothing tries to
 * load one. `parsed` names the languages with a parser.
 */
export function stylesheetText(text: string, expressions: boolean, parsed: ReadonlySet<string>): string {
	let result = expressions ? withoutTagsInStrings(text) : text;
	for (const tag of markupTags(result, expressions)) {
		if (tag.name !== "style") continue;
		const language = languageOf(tag);
		if (!language || parsed.has(language.name.toLowerCase())) continue;
		const { start, name } = language;
		result = `${result.slice(0, start)}${"_".repeat(name.length)}${result.slice(start + name.length)}`;
	}
	return result;
}

/**
 * The `<style lang="…">` blocks of a document that gave no stylesheet: their language has no parser here. `seen` is
 * the text the parser saw, `read` holds where each parsed block's tag starts. A tag with `src` is read from its own
 * file.
 */
export function unreadStyleBlocks(
	original: string,
	seen: string,
	expressions: boolean,
	read: ReadonlySet<number>,
): { lang: string; offset: number }[] {
	const skipped: { lang: string; offset: number }[] = [];
	for (const tag of markupTags(seen, expressions)) {
		if (tag.name !== "style" || read.has(tag.start)) continue;
		if (tag.attributes.some((attribute) => attribute.name === "src")) continue;
		const language = languageOf(tag);
		if (!language) continue;
		// The language as written: the text the parser saw may have it blanked.
		const name = original.slice(language.start, language.start + language.name.length).toLowerCase();
		if (name === "css" || name === "postcss") continue;
		skipped.push({ lang: name, offset: tag.start });
	}
	return skipped;
}
