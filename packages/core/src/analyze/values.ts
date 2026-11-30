import valueParser from "postcss-value-parser";

/** One `var()` in a value. */
export interface ValueRead {
	readonly name: string;
	readonly hasFallback: boolean;
	/**
	 * The fallback's text as the value writes it, from the first thing after the comma to the last before the closing
	 * parenthesis. Undefined with none; empty for `var(--a,)`.
	 */
	readonly fallback: string | undefined;
	/** It sits inside another `var()`'s fallback. */
	readonly inFallback: boolean;
	/**
	 * Where its `var()` stands: it is the whole value; one word of it (a shorthand's slot, an item of a list); or
	 * inside a function such as `calc()`. A read in a fallback stands where the `var()` it falls back for stands.
	 */
	readonly position: "whole" | "word" | "function";
}

/** The variables a value reads, in the order it reads them, fallbacks included. Never throws. */
export function readsOf(value: string): ValueRead[] {
	const found: ValueRead[] = [];
	try {
		const { nodes } = valueParser(value);
		const words = nodes.filter((node) => node.type !== "space" && node.type !== "comment");
		collect(value, nodes, words.length === 1 ? "whole" : "word", false, found);
	} catch {
		// A value the parser gives up on reads nothing core can name.
	}
	return found;
}

function collect(
	value: string,
	nodes: readonly valueParser.Node[],
	position: ValueRead["position"],
	inFallback: boolean,
	found: ValueRead[],
): void {
	for (const node of nodes) {
		if (node.type !== "function") continue;
		const name = node.value.toLowerCase();
		if (name !== "var") {
			// `url(var(--x))` is a URL, not a read.
			if (name !== "url") collect(value, node.nodes, inFallback ? position : "function", inFallback, found);
			continue;
		}
		const [first] = node.nodes.filter((inner) => inner.type !== "space" && inner.type !== "comment");
		if (first?.type !== "word" || !first.value.startsWith("--")) continue;
		const comma = node.nodes.findIndex((inner) => inner.type === "div" && inner.value === ",");
		const fallback = comma === -1 ? undefined : textOf(value, node.nodes.slice(comma + 1));
		found.push({ name: first.value, hasFallback: comma !== -1, fallback, inFallback, position });
		if (comma !== -1) collect(value, node.nodes.slice(comma + 1), position, true, found);
	}
}

/**
 * The text some nodes cover in the value, from the first to the last that isn't white space. It's cut from the value
 * itself, so an escaped space (`foo\ `) or a no-break space stays part of its word, and a deep fallback costs no
 * recursion.
 */
function textOf(value: string, nodes: readonly valueParser.Node[]): string {
	const written = nodes.filter((node) => node.type !== "space");
	const first = written[0];
	const last = written.at(-1);
	return first && last ? value.slice(first.sourceIndex, last.sourceEndIndex) : "";
}

/** What decides how a quoted string is read: SCSS and Less interpolate inside one, plain CSS doesn't. */
export type Language = "css" | "scss" | "less";

const interpolation = /#\{|@\{|\$\{|\{\{|<%/;
const quoted = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g;

/**
 * Whether a value holds syntax core can't read: SCSS or Less interpolation, a SCSS variable, Vue's `v-bind()`, or a
 * template placeholder. Its declaration is kept, since its property is readable, and nothing is read from it.
 *
 * Inside a quoted string, only the sheet's own language interpolates: `"{{label}}"` is literal text in plain CSS,
 * and `"#{$label}"` is literal anywhere but SCSS.
 */
export function isUnreadValue(value: string, language: Language = "css"): boolean {
	const outside = value.replace(quoted, '""');
	if (interpolation.test(outside) || /\$[\w-]/.test(outside) || /\bv-bind\(/i.test(outside)) return true;
	const strings = (value.match(quoted) ?? []).join("");
	return language === "scss" ? strings.includes("#{") : language === "less" && strings.includes("@{");
}
