// A `--c-*` name is read by one component. A component variable is a public name, global whatever the build does to
// selectors: when two components read `--c-card-gap`, setting it changes both. Writing one is how a component sets
// another's variable for the components inside it, so any number of writers is fine.
import type { Location } from "../facts.js";
import type { ProjectGraph } from "../graph.js";
import type { Finding } from "./finding.js";
import { byComponent, byPlace, listOf, type Owner, ownerName, ownersOf, ownersPhrase } from "./owners.js";

export const componentVariableOwners = "component-variable-owners";

interface Pair {
	readonly first: Owner;
	readonly second: Owner;
	readonly names: string[];
	/** The second component's first read of each name. */
	readonly secondReads: Location[];
	firstRead: Location;
}

/**
 * One finding for each pair of components that read the same names, listing every name they share. Only components
 * count: a global element's reads aren't in the facts.
 */
export function checkComponentVariableOwners(graph: ProjectGraph): Finding[] {
	const pairs = new Map<string, Pair>();
	for (const variable of graph.componentVariables) {
		// In a stable order, so a pair is the same pair for every name.
		const owners = ownersOf(graph, variable.readers).sort(byComponent);
		owners.forEach((first, index) => {
			for (const second of owners.slice(index + 1)) {
				const key = `${first.key} ${second.key}`;
				let pair = pairs.get(key);
				if (!pair) {
					pair = { first, second, names: [], secondReads: [], firstRead: first.uses[0]!.at };
					pairs.set(key, pair);
				}
				pair.names.push(variable.name);
				pair.secondReads.push(second.uses[0]!.at);
				if (byPlace(first.uses[0]!.at, pair.firstRead) < 0) pair.firstRead = first.uses[0]!.at;
			}
		});
	}

	return [...pairs.values()].map(({ first, second, names, secondReads, firstRead }) => {
		const many = names.length > 1;
		return {
			check: componentVariableOwners,
			severity: "error",
			message: `${ownersPhrase([first, second])} both read ${listOf(names)}. A component variable belongs to one component, so setting ${many ? "one" : "it"} changes both. ${
				first.name === second.name
					? `Rename one of the components, and ${many ? "these variables" : "this variable"} with it.`
					: `Rename ${many ? "them" : "it"} in the component ${many ? "they don't" : "it doesn't"} belong to.`
			}`,
			at: firstRead,
			related: secondReads.sort(byPlace).map((at) => ({ message: `Also read by ${ownerName(second)}.`, at })),
		};
	});
}
