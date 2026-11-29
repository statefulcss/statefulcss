// `component-variables-read-only`: a component never writes its own component variables (`--c-{name}-*`), on its
// root or anything in its scope, where it also reads them. Writing another component's is how the outside customizes
// it.
import type { Element, Model } from "@statefulcss/core";

import { ownershipOf } from "../ownership.js";
import { defineRule, type Finding } from "../rule.js";

const messages = {
	ownVariable: (variable: string, component: string) =>
		`Unexpected "${variable}" written in "${component}", its own component. The outside sets a component variable, so read it with a fallback instead: "var(${variable}, …)". If a variant or state changes it, give a state variable that default.`,
};

type Key = keyof typeof messages;

export default defineRule<Record<never, never>, Key>({
	name: "component-variables-read-only",
	severity: "error",
	// No fix: the fallback has to come from the written value, and a variant's write needs a state variable.
	fixable: false,
	messages,
	check(model) {
		const findings: Finding<Key>[] = [];
		const ownership = ownershipOf(model);
		const names = model.components.map((component) => component.name);
		const seen = new Set<number>();
		for (const variable of model.variables) {
			if (variable.role !== "component") continue;
			const element = model.elements[variable.element];
			if (!inComponent(model, element)) continue;
			const component = ownership.component(element);
			if (!component) continue;
			// `--c-card-header-gap` in a file that also styles a Card Header is the Card Header's.
			const owner = longestName(variable.name, names);
			if (owner !== component.name) continue;
			// A write the component never reads may be for a nested component whose name starts the same way, styled
			// in another file (`--c-card-header-gap` on a Card). Only a component that reads its own variable loses the
			// outside value when it writes it.
			const readsIt = model.reads.some(
				(read) =>
					read.name === variable.name &&
					ownership.component(model.elements[read.element])?.id === component.id,
			);
			if (!readsIt) continue;
			for (const id of variable.writes) {
				const declaration = model.declarations[id];
				if (!declaration || seen.has(declaration.written)) continue;
				seen.add(declaration.written);
				const written = model.declarations[declaration.written] ?? declaration;
				findings.push({
					message: "ownVariable",
					args: [variable.name, component.name],
					at: { node: written.node, part: "property" },
				});
			}
		}
		return findings;
	},
});

/** The component name a `--c-*` starts with: the longest, so `card-header` wins over `card`. */
function longestName(variable: string, names: readonly string[]): string | undefined {
	const rest = variable.slice("--c-".length);
	return names
		.filter((name) => name !== "" && rest.startsWith(`${name}-`))
		.reduce<string | undefined>(
			(longest, name) => (longest && longest.length >= name.length ? longest : name),
			undefined,
		);
}

/**
 * Whether the element is the component itself: its root, a part, content in its scope, or a pseudo-element of one of
 * them. A slot is another component, whose variables the owner may set.
 */
function inComponent(model: Model, element: Element | undefined): boolean {
	if (!element) return false;
	if (element.kind === "pseudo-element") {
		const host = model.elements[element.host];
		return host !== undefined && host.kind !== "pseudo-element" && inComponent(model, host);
	}
	return element.kind === "root" || element.kind === "part" || element.kind === "content";
}
