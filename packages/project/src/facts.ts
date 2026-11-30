// What one file says, as plain JSON: names and places, with no PostCSS node and no object from core. A file's facts
// depend only on its text and the settings, so they can be kept, compared, sent to a worker or printed.
import { type Identity, type Model, type Position, writtenRange } from "@statefulcss/core";
import type { Node } from "postcss";

/** Where something is written. Lines and columns count from 1, as editors show them. */
export interface Location {
	/** From the project's folder, with `/` between folders. */
	readonly file: string;
	readonly line: number;
	readonly column: number;
	readonly endLine: number;
	readonly endColumn: number;
}

/** Why a file wasn't read: no parser for its extension, the parser's message, or why it couldn't be opened. */
export interface NotRead {
	readonly reason: "no-parser" | "syntax-error" | "unreadable";
	readonly detail: string;
	readonly at: Location | undefined;
}

export interface FileFacts {
	readonly path: string;
	/** A hash of the file's text. The same hash means the same facts. */
	readonly hash: string;
	/** Undefined when the file was read. */
	readonly notRead: NotRead | undefined;
	readonly components: readonly ComponentFacts[];
	/** Syntax core couldn't read. */
	readonly unknowns: readonly {
		readonly reason: string;
		readonly detail: string | undefined;
		readonly at: Location;
	}[];
}

/**
 * What the build does to a component's root selector.
 * `none`: it ships as written (a `.css` file, Vue's plain `<style>`, Astro's `is:global`, an attribute root in a CSS
 * Module). `scoped`: the build adds the file's own scope to it (Astro's `<style>`, Vue's `<style scoped>`, Svelte's
 * `<style>`). `hashed`: the build renames it (a class root in a CSS Module).
 */
export type Isolation = "none" | "scoped" | "hashed";

/** The root selector as written: `[data-component="card"]` or `.card`. */
export type RootIdentity =
	| { readonly kind: "attribute"; readonly value: string }
	| { readonly kind: "class"; readonly className: string };

/** A rule that styles the component's root itself, with the root as that rule writes it. */
export interface RootBlock {
	readonly identity: RootIdentity;
	/** What the build does to this rule's root selector, from its sheet and its form. */
	readonly isolation: Isolation;
	/** An `@component` doc comment is written right before this rule: it names a class as a component. */
	readonly tagged: boolean;
	readonly at: Location;
}

/** One component, as one file writes it. Two components in one file with the same name are one. */
export interface ComponentFacts {
	/** What its component variables start with: the `@component` tag, else the attribute's value, else the class in kebab-case. */
	readonly name: string;
	readonly nameFrom: "tag" | "attribute" | "class";
	readonly identity: RootIdentity;
	/** The least isolated of its root blocks: one that ships as written is enough for its styles to meet others. */
	readonly isolation: Isolation;
	/**
	 * Every rule in the file that styles the root itself, in the file's order. A rule that only names the root on its
	 * way to a part (`[data-component="card"] [data-part="title"]`, `[data-component="card"]::before`) isn't one. Empty
	 * when the file only styles a component whose root block is elsewhere.
	 */
	readonly rootBlocks: readonly RootBlock[];
	readonly scopes: readonly { readonly rootKind: "class" | "attribute"; readonly at: Location }[];
}

/** The facts of a file that couldn't be read. */
export function unreadFacts(path: string, hash: string, notRead: NotRead): FileFacts {
	return { path, hash, notRead, components: [], unknowns: [] };
}

/**
 * Copies what the graph needs out of one file's model. `text` is the file's text, which places count in. `embedded`
 * says the stylesheets sit in a document (`.astro`, `.vue`, `.svelte`, `.html`), whose offsets count a byte order
 * mark; PostCSS leaves it out of a stylesheet's own.
 */
export function factsOf(model: Model, path: string, hash: string, text: string, embedded = false): FileFacts {
	const locate = locator(path, text, embedded);
	const byName = new Map<string, Mutable<ComponentFacts>>();

	for (const component of model.components) {
		const kind = model.sheets[component.sheet]?.kind;
		const isolationOf = (identity: Identity): Isolation =>
			kind === "scoped" ? "scoped" : kind === "module" && identity.kind === "class" ? "hashed" : "none";
		const rootBlocks = component.rootBlocks
			.filter((identity) => rootIsSubject(identity.at))
			.map((identity) => ({
				identity: identityOf(identity),
				isolation: isolationOf(identity),
				tagged: taggedRule(identity.at.node),
				at: locate.position(identity.at),
			}));
		const scopes = component.scopes.flatMap((id) => {
			const scope = model.scopes[id];
			if (!scope?.rootKind) return [];
			return [
				{
					rootKind: scope.rootKind,
					at: locate.position({ node: scope.node, index: 0, endIndex: scope.node.params.length }),
				},
			];
		});
		const facts = byName.get(component.name);
		if (facts) {
			facts.rootBlocks = [...facts.rootBlocks, ...rootBlocks];
			facts.scopes = [...facts.scopes, ...scopes];
			continue;
		}
		byName.set(component.name, {
			name: component.name,
			nameFrom: component.nameFrom,
			identity: identityOf(component.identity),
			isolation: isolationOf(component.identity),
			rootBlocks,
			scopes,
		});
	}

	const components = [...byName.values()].map((facts) => {
		const rootBlocks = [...facts.rootBlocks].sort((a, b) => byPlace(a.at, b.at));
		return {
			...facts,
			// With root blocks, the least isolated of them; with none, how the file's own sheet would ship it.
			isolation: rootBlocks.reduce<Isolation>(
				(least, block) => leastIsolated(least, block.isolation),
				rootBlocks[0]?.isolation ?? facts.isolation,
			),
			rootBlocks,
			scopes: [...facts.scopes].sort((a, b) => byPlace(a.at, b.at)),
		};
	});
	const unknowns = model.unknowns.map((unknown) => ({
		reason: unknown.reason,
		detail: unknown.detail,
		at: locate.node(unknown.node),
	}));
	return { path, hash, notRead: undefined, components, unknowns };
}

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

/**
 * Whether the root, at this place in a rule's selector, is the subject of its complex selector: nothing after it but
 * more conditions on the same element. `[data-component="card"]:hover` and `[data-component="card"][data-compact]`
 * style the root; `[data-component="card"] [data-part="title"]` and `[data-component="card"]::before` don't. A rule
 * that styles the root is a root block whatever it holds, declarations or only nested rules and at-rules.
 */
function rootIsSubject(at: Position): boolean {
	if (at.node.type !== "rule") return false;
	const selector = at.node.selector;
	// The root may sit inside `:is()` or `:where()`: its level is how many parentheses are open before it.
	let level = 0;
	for (let index = 0; index < at.index; index = skipQuoted(selector, index) + 1) {
		const character = selector.charAt(index);
		if (character === "(") level++;
		else if (character === ")") level--;
	}
	let depth = level;
	for (let index = at.endIndex; index < selector.length; index = skipQuoted(selector, index) + 1) {
		const character = selector.charAt(index);
		if (character === "(") {
			depth++;
			continue;
		}
		if (character === ")") {
			depth--;
			if (depth < level) level = depth;
			continue;
		}
		if (depth !== level) continue;
		if (character === ",") {
			// The end of the complex selector, or of one argument of the `:is()` around the root.
			if (level === 0) return true;
			while (index < selector.length && depth >= level) {
				index = skipQuoted(selector, index + 1);
				const next = selector.charAt(index);
				if (next === "(") depth++;
				else if (next === ")") depth--;
			}
			level = depth;
			continue;
		}
		if (/\s/.test(character)) {
			const rest = selector.slice(index).trimStart();
			if (rest === "" || rest.startsWith(",") || rest.startsWith(")")) continue;
			return false;
		}
		if (character === ">" || character === "+" || character === "~") return false;
		if (
			selector.startsWith("::", index) ||
			/^:(?:before|after|first-line|first-letter)\b/i.test(selector.slice(index))
		) {
			return false;
		}
	}
	return true;
}

/** Past a quoted string or an attribute selector that starts at `index`; else `index` itself. */
function skipQuoted(selector: string, index: number): number {
	const character = selector.charAt(index);
	const close = character === "[" ? "]" : character === '"' || character === "'" ? character : undefined;
	if (!close) return index;
	let at = index + 1;
	while (at < selector.length && selector.charAt(at) !== close) {
		const quote = selector.charAt(at);
		at =
			close === "]" && (quote === '"' || quote === "'")
				? skipQuoted(selector, at) + 1
				: at + (quote === "\\" ? 2 : 1);
	}
	return at;
}

/** Whether an `@component` doc comment is written right before a rule. */
function taggedRule(rule: Position["node"]): boolean {
	const before = rule.prev();
	return before?.type === "comment" && /@component\b/.test(before.text);
}

function identityOf(identity: Identity): RootIdentity {
	return identity.kind === "class"
		? { kind: "class", className: identity.className }
		: { kind: "attribute", value: identity.value };
}

const isolationOrder: readonly Isolation[] = ["none", "scoped", "hashed"];

function leastIsolated(a: Isolation, b: Isolation): Isolation {
	return isolationOrder.indexOf(a) <= isolationOrder.indexOf(b) ? a : b;
}

function byPlace(a: Location, b: Location): number {
	return a.line - b.line || a.column - b.column;
}

/** Turns PostCSS's places into lines and columns of the file. */
export function locator(path: string, text: string, embedded = false) {
	// PostCSS counts a stylesheet's offsets after a byte order mark; postcss-html counts a document's with it. An
	// editor's columns never count it.
	const bom = text.startsWith("\uFEFF");
	const body = bom && !embedded ? text.slice(1) : text;
	// A line ends at `\r\n`, `\n` or a lone `\r`, as editors count them.
	const lineStarts = [bom && embedded ? 1 : 0];
	for (const match of body.matchAll(/\r\n|\r|\n/g)) lineStarts.push(match.index + match[0].length);

	const lineAndColumn = (offset: number): { line: number; column: number } => {
		let low = 0;
		let high = lineStarts.length - 1;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if ((lineStarts[middle] ?? 0) <= offset) low = middle;
			else high = middle - 1;
		}
		return { line: low + 1, column: offset - (lineStarts[low] ?? 0) + 1 };
	};

	const fromOffsets = (start: number, end: number): Location => {
		const from = lineAndColumn(start);
		const to = lineAndColumn(end);
		return { file: path, line: from.line, column: from.column, endLine: to.line, endColumn: to.column };
	};

	const node = (written: Node): Location => {
		const start = written.source?.start;
		const end = written.source?.end;
		if (start?.offset !== undefined) {
			// PostCSS's end offset counts the node's last character in, so its end is one past it.
			return fromOffsets(start.offset, end?.offset !== undefined ? end.offset + 1 : start.offset);
		}
		const line = start?.line ?? 1;
		const column = start?.column ?? 1;
		return {
			file: path,
			line,
			column,
			endLine: end?.line ?? line,
			endColumn: (end?.column ?? column - 1) + 1,
		};
	};

	const position = (at: Position): Location => {
		const start = at.node.source?.start?.offset;
		const range = writtenRange(at);
		// A place the file's text can't confirm is the whole node.
		return start !== undefined && range
			? fromOffsets(start + range.index, start + range.endIndex)
			: node(at.node);
	};

	return { node, position, range: fromOffsets };
}
