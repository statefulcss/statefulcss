// Reading the markup around a component's `<style>` blocks, just enough to tell which blocks are stylesheets. Every
// change made to the text keeps its length, so places in the file don't move.

/** A tag's attribute, with where it's written in the file. */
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

/** Where a document's comments, scripts and style blocks are: their text isn't markup. */
export function rawTextRanges(text: string): [number, number][] {
	const ranges: [number, number][] = [];
	for (const match of text.matchAll(
		/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,
	)) {
		ranges.push([match.index, match.index + match[0].length]);
	}
	return ranges;
}

const inside = (ranges: readonly [number, number][], offset: number): boolean =>
	ranges.some(([from, to]) => offset >= from && offset < to);

/**
 * Reads a start tag at `start` (its `<`). Attribute values may be quoted, or `{…}` expressions in Astro and Svelte.
 * Undefined when the tag never ends.
 */
export function readTag(text: string, start: number, expressions: boolean): Tag | undefined {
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
			const end = scanCode(text, at + 1, "}", []);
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
			const end = scanCode(text, at + 1, "}", []);
			if (end === undefined) return undefined;
			at = end;
		} else {
			while (at < text.length && !/[\s>]/.test(text.charAt(at))) at++;
		}
		attributes.push({ name: attributeName.toLowerCase(), value: text.slice(valueStart, at), valueStart });
	}
	return undefined;
}

/** Every start tag of the markup, outside comments, scripts and style blocks' text. */
export function markupTags(text: string, expressions: boolean): Tag[] {
	const raw = rawTextRanges(text);
	const tags: Tag[] = [];
	for (const match of text.matchAll(/<[a-z]/gi)) {
		const start = match.index;
		// A raw-text element's own start tag is markup; what follows it isn't.
		if (raw.some(([from, to]) => start > from && start < to)) continue;
		const tag = readTag(text, start, expressions);
		if (tag) tags.push(tag);
	}
	return tags;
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
 * The JavaScript strings and template literals in an Astro or Svelte file's markup expressions, and in its
 * frontmatter. A `<style>` written inside one is text, not a stylesheet. JSX inside an expression is markup: its
 * text may hold any quote.
 */
export function codeStrings(text: string): [number, number][] {
	const strings: [number, number][] = [];
	let at = 0;
	const frontmatter = /^\s*---\r?\n/.exec(text);
	if (frontmatter) {
		const end = text.indexOf("\n---", frontmatter[0].length - 1);
		if (end < 0) return strings;
		scanCode(text.slice(0, end), frontmatter[0].length, undefined, strings);
		at = end + 4;
	}
	const raw = rawTextRanges(text);
	while (at < text.length) {
		const range = raw.find(([from]) => from === at);
		if (range) {
			at = range[1];
		} else if (text.charAt(at) === "{") {
			const end = scanCode(text, at + 1, "}", strings);
			if (end === undefined) return strings;
			at = end;
		} else if (text.charAt(at) === "<" && /[a-z]/i.test(text.charAt(at + 1))) {
			const tag = readTag(text, at, true);
			if (!tag) return strings;
			// Strings in attribute expressions: `title={'<style>'}`.
			for (const attribute of tag.attributes) {
				if (attribute.value?.startsWith("{")) scanCode(text, attribute.valueStart + 1, "}", strings);
			}
			at = tag.end;
		} else at++;
	}
	return strings;
}

/**
 * Reads JavaScript from `at` to the `close` character, recording its string and template literals. Undefined when
 * it never closes. JSX elements inside are read as markup.
 */
function scanCode(
	text: string,
	from: number,
	close: string | undefined,
	strings: [number, number][],
): number | undefined {
	let at = from;
	while (at < text.length) {
		const character = text.charAt(at);
		if (character === close) return at + 1;
		if (character === "{" || character === "(" || character === "[") {
			const end = scanCode(text, at + 1, character === "{" ? "}" : character === "(" ? ")" : "]", strings);
			if (end === undefined) return undefined;
			at = end;
		} else if (character === '"' || character === "'") {
			let end = at + 1;
			while (end < text.length && text.charAt(end) !== character && text.charAt(end) !== "\n") {
				end += text.charAt(end) === "\\" ? 2 : 1;
			}
			strings.push([at, end + 1]);
			at = end + 1;
		} else if (character === "`") {
			const end = scanTemplate(text, at + 1, strings);
			if (end === undefined) return undefined;
			strings.push([at, end]);
			at = end;
		} else if (text.startsWith("//", at)) {
			const end = text.indexOf("\n", at);
			at = end < 0 ? text.length : end + 1;
		} else if (text.startsWith("/*", at)) {
			const end = text.indexOf("*/", at + 2);
			at = end < 0 ? text.length : end + 2;
		} else if (character === "<" && /[a-z]/i.test(text.charAt(at + 1)) && startsJsx(text, at)) {
			const end = scanJsx(text, at, strings);
			if (end === undefined) return undefined;
			at = end;
		} else at++;
	}
	return close === undefined ? at : undefined;
}

/** Just after a template literal's closing backtick, reading each `${…}` as code. */
function scanTemplate(text: string, from: number, strings: [number, number][]): number | undefined {
	let at = from;
	while (at < text.length) {
		const character = text.charAt(at);
		if (character === "\\") at += 2;
		else if (character === "`") return at + 1;
		else if (text.startsWith("${", at)) {
			const end = scanCode(text, at + 2, "}", strings);
			if (end === undefined) return undefined;
			at = end;
		} else at++;
	}
	return undefined;
}

/** A `<` starts JSX where an expression can start: after an operator or an opening bracket, not after a value. */
function startsJsx(text: string, at: number): boolean {
	const before = text.slice(0, at).trimEnd();
	return before === "" || /(?:[(,=:?&|!{[;>]|\breturn)$/.test(before);
}

/** Just after a JSX element: its tag, its children (text, nested elements, `{…}`) and its closing tag. */
function scanJsx(text: string, from: number, strings: [number, number][]): number | undefined {
	const tag = readTag(text, from, true);
	if (!tag) return undefined;
	for (const attribute of tag.attributes) {
		if (attribute.value?.startsWith("{")) scanCode(text, attribute.valueStart + 1, "}", strings);
	}
	if (text.charAt(tag.end - 2) === "/") return tag.end;
	let at = tag.end;
	while (at < text.length) {
		if (text.startsWith("</", at)) {
			const end = text.indexOf(">", at);
			return end < 0 ? undefined : end + 1;
		}
		const character = text.charAt(at);
		if (character === "{") {
			const end = scanCode(text, at + 1, "}", strings);
			if (end === undefined) return undefined;
			at = end;
		} else if (character === "<" && /[a-z]/i.test(text.charAt(at + 1))) {
			const end = scanJsx(text, at, strings);
			if (end === undefined) return undefined;
			at = end;
		} else at++;
	}
	return undefined;
}

/**
 * The text a parser of `<style>` blocks should see: a `<style>` written inside a JavaScript string is hidden (its
 * `<` becomes a space), and a block in a language with no parser here gets a blank `lang`, so nothing tries to load
 * one. `parsed` names the languages with a parser.
 */
export function stylesheetText(text: string, expressions: boolean, parsed: ReadonlySet<string>): string {
	let result = text;
	if (expressions) {
		const strings = codeStrings(text);
		for (const match of text.matchAll(/<style\b/gi)) {
			if (inside(strings, match.index))
				result = `${result.slice(0, match.index)} ${result.slice(match.index + 1)}`;
		}
	}
	for (const tag of markupTags(result, expressions)) {
		if (tag.name !== "style") continue;
		const lang = tag.attributes.find((attribute) => attribute.name === "lang");
		const value = lang?.value;
		if (!lang || !value) continue;
		const name = value.replace(/^["']|["']$/g, "").toLowerCase();
		if (parsed.has(name)) continue;
		const start = lang.valueStart + (/^["']/.test(value) ? 1 : 0);
		const length = name.length;
		result = `${result.slice(0, start)}${"_".repeat(length)}${result.slice(start + length)}`;
	}
	return result;
}

/**
 * The `<style lang="…">` blocks of a document that gave no stylesheet: their language has no parser here. `read`
 * holds where each parsed block's tag starts. A tag with `src` is read from its own file.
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
		const lang = tag.attributes.find((attribute) => attribute.name === "lang");
		if (!lang?.value) continue;
		// The language as written: the text the parser saw may have it blanked.
		const written = original.slice(lang.valueStart, lang.valueStart + lang.value.length);
		const name = written.replace(/^["']|["']$/g, "").toLowerCase();
		if (name === "css" || name === "postcss") continue;
		skipped.push({ lang: name, offset: tag.start });
	}
	return skipped;
}
