// `state-variable-names`: a state variable is named after the property that reads it and holds that property's whole
// value, read alone or as its own longhand's slot in a shorthand. A part variable, `--p-{part}-{property}`, is named
// the same way after its part.
import type { Declaration, Id, Model, Read } from "@statefulcss/core";
import { longhandsOf, namedFor } from "@statefulcss/core";

import { defineRule, type Finding } from "../rule.js";

const messages = {
	name: (variable: string, property: string, expected: string, noun: string) =>
		`Unexpected "${variable}" read by "${property}". A ${noun} is named after the property that reads it, so name it "${expected}".`,
	slot: (variable: string, property: string, noun: string) =>
		`Unexpected "${variable}" in a slot of "${property}", which has no such longhand. A ${noun} in a shorthand fills its own longhand's slot, so name it after one of "${property}"'s longhands, or read it alone from its own property.`,
	inFunction: (variable: string, fn: string, property: string, expected: string, noun: string) =>
		`Unexpected "${variable}" inside "${fn}" in "${property}". A ${noun} holds the property's whole value, so move the whole value of "${property}" into each value of "${expected}" and write "${property}: var(${expected})".`,
};

type Key = keyof typeof messages;

export default defineRule<Record<never, never>, Key>({
	name: "state-variable-names",
	severity: "error",
	// No fix: renaming a variable touches every write and read of it, and the right name for a calculation's parts
	// can't be guessed.
	fixable: false,
	messages,
	check(model) {
		const findings: Finding<Key>[] = [];
		const seen = new Set<string>();
		for (const read of model.reads) {
			if (read.via !== "var" || read.declaration === undefined) continue;
			if (read.role !== "state" && read.role !== "part") continue;
			// A selector list makes one declaration for each block; the first holds the written node.
			const declaration =
				model.declarations[model.declarations[read.declaration]?.written ?? read.declaration];
			// A variable's value reading another (`--s-color: contrast-color(var(--s-background-color))`) is no binding.
			if (!declaration || declaration.property.startsWith("--")) continue;
			const kind = model.elements[read.element]?.kind;
			if (kind === "foreign" || kind === "utility") continue;
			const key = `${declaration.written} ${read.name}`;
			if (seen.has(key)) continue;
			if (!readByItsElement(model, read)) continue;
			const named = propertyPartOf(model, read);
			if (named === undefined) continue;
			const finding = verdict(read, declaration, named);
			if (!finding) continue;
			seen.add(key);
			findings.push(finding);
		}
		return findings;
	},
});

/**
 * Whether the element the name is for reads it: the element that declares a state variable, or the part (or pseudo-
 * element) a part variable is named for. Content under a part, and its pseudo-elements, has no name of its own in
 * the variable, so naming its reads after the property could give two of them one name.
 */
function readByItsElement(model: Model, read: Read): boolean {
	const variable = read.source === undefined ? undefined : model.variables[read.source];
	if (read.role === "state") return variable === undefined || variable.element === read.element;
	return variable?.namedFor.includes(read.element) === true;
}

/** The variable's name split into what comes before the property and the property it names: `--p-icon-` and `size`. */
interface Named {
	readonly prefix: string;
	readonly property: string;
}

/**
 * Where the property starts in the variable's name: after `--s-`, or after `--p-{part}-`. Undefined when the part
 * can't be told (`part-variables` reports that) or nothing follows the prefix.
 */
function propertyPartOf(model: Model, read: Read): Named | undefined {
	if (read.role === "state") {
		const property = read.name.slice("--s-".length);
		return property === "" ? undefined : { prefix: "--s-", property };
	}
	const variable = read.source === undefined ? undefined : model.variables[read.source];
	const names = (variable?.namedFor ?? [])
		.map((id) => elementName(model, id, variable?.element))
		.filter((name) => name !== "");
	const part = namedFor(read.name, names);
	if (part === undefined) return undefined;
	const prefix = `--p-${part}-`;
	const property = read.name.slice(prefix.length);
	return read.name.startsWith(prefix) && property !== "" ? { prefix, property } : undefined;
}

/**
 * How a part variable names an element, as its declaring element writes it: `icon`; `tab-after` for a part's `::after`
 * declared on the root; `after` for a pseudo-element declared on its own host, the root's or a part's.
 */
function elementName(model: Model, id: Id, declaredOn: Id | undefined): string {
	const element = model.elements[id];
	if (element?.kind === "part" || element?.kind === "slot") return element.name;
	if (element?.kind === "pseudo-element") {
		const host = model.elements[element.host];
		const onPart = host?.kind === "part" || host?.kind === "slot";
		return onPart && declaredOn !== element.host ? `${host.name}-${element.name}` : element.name;
	}
	return "";
}

function verdict(read: Read, declaration: Declaration, named: Named): Finding<Key> | undefined {
	const { property } = declaration;
	const at = { node: declaration.node, part: "value" } as const;
	const expected = `${named.prefix}${property}`;
	const noun = read.role === "state" ? "state variable" : "part variable";
	if (read.position === "function") {
		const fn = enclosingFunction(declaration.value, read.name) ?? "the function";
		return { message: "inFunction", args: [read.name, fn, property, expected, noun], at };
	}
	if (read.position === "whole")
		return namesProperty(named.property, property)
			? undefined
			: { message: "name", args: [read.name, property, expected, noun], at };
	// A slot of a shorthand: the name is one of its longhands. A property the shorthand table doesn't list is left
	// alone rather than guessed at.
	const leaves = longhandsOf(property);
	if (leaves.length === 0) return undefined;
	const own = longhandsOf(named.property);
	const covered = (own.length > 0 ? own : [named.property]).every((leaf) => leaves.includes(leaf));
	return covered && named.property !== property
		? undefined
		: { message: "slot", args: [read.name, property, noun], at };
}

/** Whether a name is the property: `color`, and for a vendor's property either spelling (`-webkit-line-clamp`, `line-clamp`). */
function namesProperty(name: string, property: string): boolean {
	return name === property || (/^-[a-z]+-/.test(property) && name === property.replace(/^-[a-z]+-/, ""));
}

/** The outermost function a `var()` of the variable sits in, as `calc()`. */
function enclosingFunction(value: string, variable: string): string | undefined {
	const at = value.search(
		new RegExp(`var\\(\\s*${variable.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`),
	);
	if (at === -1) return undefined;
	const open: { name: string; index: number }[] = [];
	for (let index = 0; index < at; index++) {
		const char = value[index];
		if (char === '"' || char === "'") {
			const end = value.indexOf(char, index + 1);
			index = end === -1 ? value.length : end;
		} else if (char === "(") {
			const name = /[-\w]*$/.exec(value.slice(0, index))?.[0] ?? "";
			open.push({ name, index });
		} else if (char === ")") open.pop();
	}
	const outer = open.find((one) => !["var", "url"].includes(one.name.toLowerCase()));
	return outer ? `${outer.name}()` : undefined;
}
