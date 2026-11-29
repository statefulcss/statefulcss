// `no-unchanged-state-variables`: a state variable that no variant, state or query writes, directly or through a
// variable it reads, does nothing a plain value wouldn't.
import type { Model, Variable } from "@statefulcss/core";

import { listOf, nameOf } from "../names.js";
import { defineRule, type Finding } from "../rule.js";

const messages = {
	unchanged: (name: string, element: string) =>
		`Unexpected "${name}" on ${element} that no variant, state or query changes. Write its value on the property instead, or change it where a variant or state needs it.`,
};

type Key = keyof typeof messages;

export default defineRule<Record<never, never>, Key>({
	name: "no-unchanged-state-variables",
	severity: "warning",
	// No fix: moving the value onto the property removes the variable a later state might need.
	fixable: false,
	messages,
	check(model, { settings }) {
		// One finding for each written declaration, naming every element a selector list writes it on.
		const groups = new Map<number, { at: Finding<Key>["at"]; name: string; elements: string[] }>();
		for (const variable of model.variables) {
			if (variable.role !== "state" || variable.changing) continue;
			const element = model.elements[variable.element];
			if (!element || element.kind === "foreign" || element.kind === "utility") continue;
			const writes = variable.writes.flatMap((id) => model.declarations[id] ?? []);
			// Taken with `inherit`, it's `no-undeclared-state-variables`' error; with no default, it changes somewhere.
			if (variable.default === undefined || writes.some((write) => write.inherits)) continue;
			if (mayChangeUnseen(model, variable) || changedUnderSupports(model, variable, new Set())) continue;
			const declaration = model.declarations[variable.default];
			if (!declaration) continue;
			const written = model.declarations[declaration.written] ?? declaration;
			const group = groups.get(written.id) ?? {
				at: { node: written.node, part: "property" },
				name: variable.name,
				elements: [],
			};
			group.elements.push(nameOf(model, settings, variable.element));
			groups.set(written.id, group);
		}
		return [...groups.values()].map((group): Finding<Key> => ({
			message: "unchanged",
			args: [group.name, listOf(group.elements)],
			at: group.at,
		}));
	},
});

/**
 * Whether a feature query changes it: a second write under `@supports`, or a value that reads a variable a variant,
 * state, query or feature query changes. Core counts a write under `@supports` as another default, but the value
 * still differs where the feature is supported.
 */
function changedUnderSupports(model: Model, variable: Variable, seen: Set<number>): boolean {
	seen.add(variable.id);
	const writes = variable.writes.flatMap((id) => model.declarations[id] ?? []);
	if (writes.length > 1 && writes.some((write) => model.blocks[write.block]?.kind === "supports"))
		return true;
	return writes.some((write) =>
		write.reads.some((id) => {
			const source = model.reads[id]?.source;
			const read = source === undefined ? undefined : model.variables[source];
			return (
				read !== undefined && !seen.has(read.id) && (read.changing || changedUnderSupports(model, read, seen))
			);
		}),
	);
}

/**
 * Whether something core can't read may change the variable: an unknown in any of the element's rules, a write in a
 * block core can't classify, or a write whose value core can't read.
 */
function mayChangeUnseen(model: Model, variable: Variable): boolean {
	if (model.unknowns.some((unknown) => unknown.elements.includes(variable.element))) return true;
	return variable.writes.some((id) => {
		const declaration = model.declarations[id];
		return declaration?.valueUnread === true || model.blocks[declaration?.block ?? -1]?.kind === "unknown";
	});
}
