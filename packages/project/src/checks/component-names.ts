// A component is defined once. Two root blocks with the same root selector, in different files, meet when the build
// keeps them apart nowhere: their styles apply to the same elements. Two scoped definitions with the same name don't
// meet, but the name means two components in devtools, in markup and in the typed module.
import type { ComponentFacts } from "../facts.js";
import { componentAt, type ComponentRef, type ProjectGraph } from "../graph.js";
import type { Finding } from "./finding.js";

export const componentNames = "component-names";

interface Definition {
	readonly ref: ComponentRef;
	readonly component: ComponentFacts;
}

export function checkComponentNames(graph: ProjectGraph): Finding[] {
	const findings: Finding[] = [];
	const attribute = graph.settings.componentAttribute;

	for (const { name, definitions } of graph.components) {
		// A hashed class root ships under another name in every file, so it meets nothing.
		const named: Definition[] = definitions
			.map((ref) => ({ ref, component: componentAt(graph, ref).component }))
			.filter((definition) => definition.component.isolation !== "hashed");
		if (named.length < 2) continue;

		let clashed = false;
		for (const group of groupBy(named, (definition) => selectorOf(definition.component, attribute))) {
			// Two scoped blocks keep their styles apart. One that ships as written matches the other's elements too.
			if (group.length < 2 || group.every((definition) => definition.component.isolation === "scoped"))
				continue;
			clashed = true;
			const selector = selectorOf(group[0]!.component, attribute);
			findings.push(
				findingFor(
					group,
					"error",
					`${countOf(group.length)} files style the root ${selector}, so their styles apply to the same elements. Rename one of the components.`,
					`Also styles the root ${selector}.`,
				),
			);
		}
		if (clashed) continue;

		findings.push(
			findingFor(
				named,
				"warning",
				`${countOf(named.length)} components are named "${name}". Their styles stay apart, but the name means more than one component in devtools and in markup. Rename one of them.`,
				`Also a component named "${name}".`,
			),
		);
	}
	return findings;
}

/** One finding for one clash: under the first file by path, with the other definitions as related places. */
function findingFor(
	definitions: readonly Definition[],
	severity: Finding["severity"],
	message: string,
	relatedMessage: string,
): Finding {
	const [first, ...others] = definitions;
	return {
		check: componentNames,
		severity,
		message,
		at: first!.component.rootBlocks[0]!,
		related: others.map((other) => ({ message: relatedMessage, at: other.component.rootBlocks[0]! })),
	};
}

/** The root selector as written: `[data-component="card"]` or `.card`. */
function selectorOf(component: ComponentFacts, attribute: string): string {
	return component.identity.kind === "class"
		? `.${component.identity.className}`
		: `[${attribute}="${component.identity.value}"]`;
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Item[][] {
	const groups = new Map<string, Item[]>();
	for (const item of items) {
		const key = keyOf(item);
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	return [...groups.values()];
}

const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function countOf(count: number): string {
	return words[count] ?? String(count);
}
