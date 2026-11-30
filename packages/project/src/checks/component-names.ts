// A component is defined once. Two root blocks with the same root selector, in different files, meet when the build
// keeps them apart nowhere: their styles apply to the same elements. Two definitions with the same name whose styles
// stay apart (scoped blocks, or different root selectors) don't meet, but the name means two components in devtools,
// in markup and in the typed module.
import type { Location, RootBlock, RootIdentity } from "../facts.js";
import { namesComponent, type ProjectGraph } from "../graph.js";
import type { Finding } from "./finding.js";

export const componentNames = "component-names";

/** One root block, with its file and its component's name. */
interface Placed {
	readonly file: string;
	readonly name: string;
	readonly selector: string;
	readonly block: RootBlock;
}

export function checkComponentNames(graph: ProjectGraph): Finding[] {
	const attribute = graph.settings.componentAttribute;
	const placed: Placed[] = [];
	for (const file of graph.files) {
		for (const component of file.components) {
			for (const block of component.rootBlocks) {
				// A hashed class root ships under another name in every file, so it meets nothing.
				if (block.isolation === "hashed") continue;
				if (!namesComponent(block, component, graph.settings)) continue;
				placed.push({
					file: file.path,
					name: component.name,
					selector: selectorOf(block.identity, attribute),
					block,
				});
			}
		}
	}

	const findings: Finding[] = [];
	const clashedNames = new Set<string>();
	for (const [selector, blocks] of groupBy(placed, (one) => one.selector)) {
		const files = firstInEachFile(blocks);
		// Two scoped blocks keep their styles apart. One that ships as written matches the other's elements too.
		if (files.length < 2 || blocks.every((one) => one.block.isolation === "scoped")) continue;
		for (const one of blocks) clashedNames.add(one.name);
		findings.push(
			findingFor(
				files.map((one) => one.block.at),
				"error",
				`${countOf(files.length)} files style the root ${selector}, so their styles apply to the same elements. Rename one of the components.`,
				`Also styles the root ${selector}.`,
			),
		);
	}

	for (const [name, blocks] of groupBy(placed, (one) => one.name)) {
		const files = firstInEachFile(blocks);
		if (files.length < 2 || clashedNames.has(name)) continue;
		findings.push(
			findingFor(
				files.map((one) => one.block.at),
				"warning",
				`${countOf(files.length)} components are named "${name}". Their styles stay apart, but the name means more than one component in devtools and in markup. Rename one of them.`,
				`Also a component named "${name}".`,
			),
		);
	}
	return findings;
}

/** The first root block of each file, by path. Files are already in path order. */
function firstInEachFile(blocks: readonly Placed[]): Placed[] {
	const seen = new Set<string>();
	return blocks.filter((one) => !seen.has(one.file) && seen.add(one.file));
}

/** One finding for one clash: under the first file by path, with the others as related places. */
function findingFor(
	places: readonly Location[],
	severity: Finding["severity"],
	message: string,
	relatedMessage: string,
): Finding {
	const [first, ...others] = places;
	return {
		check: componentNames,
		severity,
		message,
		at: first!,
		related: others.map((at) => ({ message: relatedMessage, at })),
	};
}

/** The root selector as written: `[data-component="card"]` or `.card`. */
function selectorOf(identity: RootIdentity, attribute: string): string {
	return identity.kind === "class" ? `.${identity.className}` : `[${attribute}="${identity.value}"]`;
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
	const groups = new Map<string, Item[]>();
	for (const item of items) {
		const key = keyOf(item);
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	return groups;
}

const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function countOf(count: number): string {
	return words[count] ?? String(count);
}
