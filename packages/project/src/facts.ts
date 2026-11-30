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

/** Why a file wasn't read: no parser for its extension, or the parser's message. */
export interface NotRead {
	readonly reason: "no-parser" | "syntax-error";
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

/** One component, as one file writes it. Two components in one file with the same name are one. */
export interface ComponentFacts {
	/** What its component variables start with: the `@component` tag, else the attribute's value, else the class in kebab-case. */
	readonly name: string;
	readonly nameFrom: "tag" | "attribute" | "class";
	readonly identity:
		| { readonly kind: "attribute"; readonly value: string }
		| { readonly kind: "class"; readonly className: string };
	/** The least isolated of its blocks: one block that ships as written is enough for its styles to meet others. */
	readonly isolation: Isolation;
	/** Every root block in the file. Empty when the file only styles a component whose root block is elsewhere. */
	readonly rootBlocks: readonly Location[];
	readonly scopes: readonly { readonly rootKind: "class" | "attribute"; readonly at: Location }[];
}

/** The facts of a file that couldn't be read. */
export function unreadFacts(path: string, hash: string, notRead: NotRead): FileFacts {
	return { path, hash, notRead, components: [], unknowns: [] };
}

/** Copies what the graph needs out of one file's model. `text` is the file's text, which places count in. */
export function factsOf(model: Model, path: string, hash: string, text: string): FileFacts {
	const locate = locator(path, text);
	const byName = new Map<string, { facts: Mutable<ComponentFacts>; first: number }>();

	for (const component of model.components) {
		const sheet = model.sheets[component.sheet];
		const isolation: Isolation =
			sheet?.kind === "scoped"
				? "scoped"
				: sheet?.kind === "module" && component.identity.kind === "class"
					? "hashed"
					: "none";
		const rootBlocks = component.rootBlocks.map((block) => locate.position(block.at));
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
		const existing = byName.get(component.name);
		if (existing) {
			const facts = existing.facts;
			facts.isolation = leastIsolated(facts.isolation, isolation);
			facts.rootBlocks = [...facts.rootBlocks, ...rootBlocks];
			facts.scopes = [...facts.scopes, ...scopes];
			continue;
		}
		byName.set(component.name, {
			first: byName.size,
			facts: {
				name: component.name,
				nameFrom: component.nameFrom,
				identity: identityOf(component.identity),
				isolation,
				rootBlocks,
				scopes,
			},
		});
	}

	const components = [...byName.values()].map(({ facts }) => ({
		...facts,
		rootBlocks: [...facts.rootBlocks].sort(byPlace),
		scopes: [...facts.scopes].sort((a, b) => byPlace(a.at, b.at)),
	}));
	const unknowns = model.unknowns.map((unknown) => ({
		reason: unknown.reason,
		detail: unknown.detail,
		at: locate.node(unknown.node),
	}));
	return { path, hash, notRead: undefined, components, unknowns };
}

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

function identityOf(identity: Identity): ComponentFacts["identity"] {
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
export function locator(path: string, text: string) {
	// PostCSS counts offsets in the text after a byte order mark.
	const body = text.startsWith("﻿") ? text.slice(1) : text;
	const lineStarts = [0];
	for (let at = body.indexOf("\n"); at >= 0; at = body.indexOf("\n", at + 1)) lineStarts.push(at + 1);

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

	return { node, position };
}
