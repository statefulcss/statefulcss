// Shared by the two variable checks: who uses a name, as one owner each, and how the message names them.
import type { Location } from "../facts.js";
import { componentAt, type ComponentRef, isDefinition, type ProjectGraph, type Use } from "../graph.js";

/** A component that defines a component, or the page's global elements, with its uses of one name in place order. */
export interface Owner {
	/** `file#index` for a component; `global` for every global element of the project. */
	readonly key: string;
	/** The component; undefined for global elements. */
	readonly ref: ComponentRef | undefined;
	/** The component's name; undefined for global elements. */
	readonly name: string | undefined;
	readonly uses: readonly Use[];
}

/**
 * The uses of a name, grouped by who makes them. A component that defines no component is left out: its file only
 * styles parts of a component defined elsewhere, or it's a plain class under attribute roots.
 */
export function ownersOf(graph: ProjectGraph, uses: readonly Use[]): Owner[] {
	const owners = new Map<
		string,
		{ key: string; ref: ComponentRef | undefined; name: string | undefined; uses: Use[] }
	>();
	for (const use of uses) {
		if (use.component && !isDefinition(graph, use.component)) continue;
		const key = use.component ? keyOf(use.component) : "global";
		let owner = owners.get(key);
		if (!owner) {
			const name = use.component ? componentAt(graph, use.component).component.name : undefined;
			owners.set(key, (owner = { key, ref: use.component, name, uses: [] }));
		}
		owner.uses.push(use);
	}
	return [...owners.values()]
		.map((owner) => ({ ...owner, uses: owner.uses.sort((a, b) => byPlace(a.at, b.at)) }))
		.sort((a, b) => byPlace(a.uses[0]!.at, b.uses[0]!.at));
}

function keyOf(ref: ComponentRef): string {
	return `${ref.file}#${ref.index}`;
}

export function byPlace(a: Location, b: Location): number {
	return (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || a.column - b.column;
}

/** How a message names an owner: `"card"`, or `a global element`. */
export function ownerName(owner: Owner): string {
	return owner.name === undefined ? "a global element" : `"${owner.name}"`;
}

/** `"tab" and "tab-list"`, or `two components named "card"`, as a sentence's subject. */
export function ownersPhrase(owners: readonly Owner[]): string {
	const names = owners.map((owner) => owner.name);
	const [first] = names;
	if (first !== undefined && names.every((name) => name === first)) {
		return `${capitalize(countOf(owners.length))} components named "${first}"`;
	}
	const listed = owners.map(ownerName);
	const text = `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}`;
	return capitalize(owners.every((owner) => owner.name !== undefined) ? `the components ${text}` : text);
}

/** `--c-a`, `--c-a and --c-b`, `--c-a, --c-b and --c-c`. */
export function listOf(items: readonly string[]): string {
	return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

const words = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function countOf(count: number): string {
	return words[count] ?? String(count);
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Components by file path, then by their order in the file; global elements last. */
export function byComponent(a: Owner, b: Owner): number {
	if (!a.ref || !b.ref) return (a.ref ? 0 : 1) - (b.ref ? 0 : 1);
	return (a.ref.file < b.ref.file ? -1 : a.ref.file > b.ref.file ? 1 : 0) || a.ref.index - b.ref.index;
}
