// A `--q-*` name is written by one component. A query variable inherits: if two components write `--q-tabs-blocked`,
// a part can get its answer from the wrong one. A global element (`html`, `:root`) writing it is a second writer
// too. Any number of components may ask about it with a style query.
import type { ProjectGraph } from "../graph.js";
import type { Finding } from "./finding.js";
import { type Owner, ownerName, ownersOf, ownersPhrase } from "./owners.js";

export const queryVariableOwners = "query-variable-owners";

/** One finding for each name written by two owners or more, at the first owner's first write. */
export function checkQueryVariableOwners(graph: ProjectGraph): Finding[] {
	const findings: Finding[] = [];
	for (const variable of graph.queryVariables) {
		const owners = ownersOf(graph, variable.writers);
		// Global elements alone are the page's own: themes and settings may write it in several files.
		if (owners.filter((owner) => owner.name !== undefined).length === 0 || owners.length < 2) continue;
		const [first, ...others] = owners;
		findings.push({
			check: queryVariableOwners,
			severity: "error",
			message: `${ownersPhrase(owners)} ${owners.length === 2 ? "both" : "all"} write ${variable.name}. A query variable inherits, so an element can get its answer from the wrong one. Only the component it belongs to should write it.`,
			at: first!.uses[0]!.at,
			// Each other owner's first write; global elements', one in each file.
			related: others.flatMap((owner) =>
				firstInEachFile(owner).map((at) => ({ message: `Also written by ${ownerName(owner)}.`, at })),
			),
		});
	}
	return findings;
}

function firstInEachFile(owner: Owner) {
	const seen = new Set<string>();
	return owner.uses.flatMap((use) => (seen.has(use.at.file) ? [] : (seen.add(use.at.file), [use.at])));
}
