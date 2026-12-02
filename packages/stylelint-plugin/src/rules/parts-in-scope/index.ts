// `parts-in-scope` (rule 9): a component's parts are styled only inside its `@scope (root) to ([data-component])`,
// written after its root block, and inside that scope `:scope` appears only as `:scope >`. The root is written in the
// form the `componentRoot` setting names: the component attribute, or a class. The scope is in the file that holds the
// root block.
import type { Settings } from "@statefulcss/config";
import type { Block, Component, Condition, Element, Model, Position, Scope, Step } from "@statefulcss/core";

import { placesOf, rootInFile, scopeRootOf, splitBefore, unknownOutsideBlocks } from "../root-block.js";
import { defineRule, type Finding } from "../rule.js";

const messages = {
	slotWithoutGlobal: (slot: string, written: string) =>
		`Unexpected ${slot} without ":global()" in an Astro <style>. Astro adds this file's scope to it, so a component from another file placed there won't match. Write ":global(${written})".`,
	classPlacementPath: (written: string, name: string, slot: string) =>
		`Unexpected "${written}" selected from a root block: it's the root of the component "${name}". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="${name}", and step from the root through parts, each with ">", into "${slot}".`,
	classPlacementInside: (written: string, name: string, slot: string) =>
		`Unexpected "${written}" selected from a root block, styling inside the component "${name}". What's inside a component is styled in its own file, so move this rule there; place the component itself through a slot: give its root data-slot="${name}" and select it with "${slot}".`,
	classPlacement: (written: string, name: string, slot: string) =>
		`Unexpected "${written}" selected from a root block: it's the root of the component "${name}". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="${name}" and write "${slot}".`,
	classRoot: (root: string, attribute: string) =>
		`Unexpected class root "${root}". The componentRoot setting is "attribute", so write "${attribute}" and check the root's markup has it. If it's a utility, move it into the "utilities" layer instead.`,
	classBesideAttribute: (root: string, attribute: string) =>
		`Unexpected class root "${root}" beside "${attribute}". The componentRoot setting is "attribute", so remove "${root}".`,
	classScopeRoot: (root: string, attribute: string) =>
		`Unexpected class "${root}" as the scope's root. The componentRoot setting is "attribute", so write "${attribute}".`,
	attributeRoot: (root: string, className: string) =>
		`Unexpected attribute root "${root}". The componentRoot setting is "class", so write "${className}" and give the root that class.`,
	attributeScopeRoot: (root: string, className: string) =>
		`Unexpected "${root}" as the scope's root. The componentRoot setting is "class", so write "${className}".`,
	attributeRootUnnamed: (root: string) =>
		`Unexpected attribute root "${root}". The componentRoot setting is "class", so name the root by a class and give the root that class.`,
	outside: (part: string, scope: string) =>
		`Unexpected ${part} outside its component's scope. Move it into "${scope}".`,
	outsideAnyComponent: (part: string) =>
		`Unexpected ${part} outside a component's scope. Move it into the scope of the component it belongs to.`,
	outsideEach: (part: string, scopes: string) =>
		`Unexpected ${part} outside its components' scopes. Write it in each of ${scopes}.`,
	partOnRoot: (part: string, root: string) =>
		`Unexpected ${part} on the component root "${root}". An element is a component or a part, so remove one of the two.`,
	partOnRoots: (part: string, roots: string) =>
		`Unexpected ${part} on the component roots ${roots}. An element is a component or a part, so remove one of the two.`,
	placementPath: (step: string) =>
		`Unexpected ${step} on a placement path that doesn't step through parts with ">". Step from the root through parts, each with ">", into the slot.`,
	placementPseudoElement: (pseudo: string, slot: string) =>
		`Unexpected "${pseudo}" at the end of a placement path. The path ends on ${slot} itself, so style its "${pseudo}" in the component's scope.`,
	hasSibling: (part: string, combinator: string) =>
		`Unexpected ${part} reached with "${combinator}" inside ":has()" on the component root. That's a sibling of the root, so reach a part inside it, as a descendant or with ">".`,
	hasOnPseudoElement: (part: string, pseudo: string) =>
		`Unexpected ${part} inside ":has()" on a rule that styles "${pseudo}". Write the state on the root, setting a part variable that "${pseudo}" reads.`,
	limit: (limit: string, root: string, expected: string) =>
		`Unexpected limit "${limit}" on the scope of "${root}". Limit it with "${expected}".`,
	limitInAstro: (limit: string, root: string, expected: string) =>
		`Unexpected limit "${limit}" on the scope of "${root}" in an Astro <style>. Astro adds the file's scope to the limit, so it would stop only at components written in this file. Limit it with "${expected}".`,
	globalLimit: (limit: string, root: string, expected: string) =>
		`Unexpected ":global()" in the limit "${limit}" on the scope of "${root}". Only an Astro <style> needs it. Limit it with "${expected}".`,
	noLimit: (root: string, expected: string) =>
		`Expected a limit on the scope of "${root}". Add "${expected}" after its root.`,
	nested: (scope: string) => `Unexpected "@scope" inside a rule. Write "${scope}" after the root block.`,
	nestedAnyComponent: () =>
		`Unexpected "@scope" inside a rule. Write the component's scope after its root block.`,
	beforeRootBlock: (root: string) =>
		`Unexpected scope of "${root}" before its root block. Move it after the root block.`,
	rootElsewhere: (name: string) =>
		`Style the parts of "${name}" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
	split: (name: string, line: string) =>
		`The "${name}" component is styled in both the scoped and the global CSS of this file, first at line ${line}. Keep it in one.`,
	nestingChild: () =>
		`Expected ":scope >" instead of "& >" inside a scope. Change it by hand, then check which rules it now beats.`,
	nestingDescendant: () =>
		`Unexpected "&" before a descendant inside a scope. Remove "& " and select the descendant on its own, then check it still beats the rules it did.`,
	scopeDescendant: () =>
		`Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
	siblingInScope: (written: string) =>
		`Unexpected "${written}" inside a scope: it selects a sibling of the component root, outside the scope. Select a part inside the root instead.`,
	conditionSelecting: (condition: string) =>
		`Unexpected "${condition}" on the scope's root, selecting inside it. Write "${condition}" in the root block, setting part variables that the parts read.`,
	conditionOnRoot: (condition: string) =>
		`Unexpected "${condition}" on the scope's root. Write the root's variants and states in its root block.`,
	rootInScope: (written: string) =>
		`Unexpected "${written}" without ">" inside a scope. Move its declarations to the root block.`,
	pseudoElementInScope: (written: string, nested: string) =>
		`Unexpected "${written}" inside a scope. Move the whole rule into the root block, as "${nested}".`,
	declarationsInScope: () => `Unexpected declarations directly inside a scope. Move them to the root block.`,
};

type Key = keyof typeof messages;

export default defineRule<Record<never, never>, Key>({
	name: "parts-in-scope",
	severity: "error",
	// No fix: removing ":scope " lowers a rule's specificity and "& >" to ":scope >" raises it, so either can change
	// which rule wins in the scope.
	fixable: false,
	messages,
	check(model, { settings }) {
		const findings: Finding<Key>[] = [];
		// One finding for each written thing: a selector list, or a rule under two components, says it once.
		const seen = new Map<object, Set<string>>();
		const report = (finding: Finding<Key>): void => {
			const node = finding.at.node;
			const place = "index" in finding.at ? `${finding.at.index}:${finding.at.endIndex}` : "";
			const key = [place, finding.message, ...finding.args].join("\n");
			const keys = seen.get(node) ?? new Set<string>();
			seen.set(node, keys);
			if (keys.has(key)) return;
			keys.add(key);
			findings.push(finding);
		};

		checkRootForms(model, settings, report);
		// A part on the way to a class the placement check reports becomes a placement path once the class is a slot.
		const placed = checkPlacements(model, settings, report);
		const siblings = checkPlacementPaths(model, report);
		checkReferences(model, settings, [...siblings, ...placed], report);
		checkScopes(model, settings, report);
		checkSplits(model, settings, report);
		checkBlocksInScopes(model, report);
		return findings;
	},
});

type Report = (finding: Finding<Key>) => void;

/**
 * Every root block and component scope written in the form the `componentRoot` setting doesn't allow. Core still
 * reads the other form as the component, so its parts and variables are checked as usual and the form is reported
 * once, where it's written. No fix: the markup has to change with the selector.
 */
function checkRootForms(model: Model, settings: Settings, report: Report): void {
	const allowed = settings.componentRoot;
	for (const component of model.components) {
		// A lone class block may be a utility that an `@import … layer(utilities)` puts in its layer, which its own
		// file can't show. A class root is reported only once the file shows it's a component.
		if (
			component.identity.kind === "class" &&
			allowed === "attribute" &&
			!evident(model, settings, component)
		)
			continue;
		const attribute = `[${settings.componentAttribute}="${component.name}"]`;
		const className = classFor(component.name);
		for (const identity of component.rootBlocks) {
			if (identity.kind === allowed) continue;
			const root = textAt(identity.at);
			if (identity.kind === "class") {
				const beside = attributeBeside(identity.at, settings.componentAttribute);
				// A class beside the attribute that doesn't repeat the component's name is a condition
				// (`[data-component="card"].is-open`), and one inside a function (`:where(.tabs)`) can't be removed
				// alone: either way, removing it would change what the rule selects.
				if (beside && (beside.nested || !namesComponent(beside.value, identity.className, component)))
					continue;
				report(
					beside === undefined
						? { message: "classRoot", args: [root, attribute], at: identity.at }
						: {
								message: "classBesideAttribute",
								args: [root, `[${settings.componentAttribute}="${beside.value}"]`],
								at: identity.at,
							},
				);
			} else if (className) report({ message: "attributeRoot", args: [root, className], at: identity.at });
			else report({ message: "attributeRootUnnamed", args: [root], at: identity.at });
		}
	}
	for (const scope of model.scopes) {
		if (scope.nested || scope.component === undefined || scope.rootKind === undefined) continue;
		if (scope.rootKind === allowed) continue;
		const component = model.components[scope.component];
		if (!component || scope.root === undefined) continue;
		const index = scope.node.params.indexOf(scope.root);
		const at =
			index === -1 ? paramsOf(scope) : { node: scope.node, index, endIndex: index + scope.root.length };
		if (scope.rootKind === "class")
			report({
				message: "classScopeRoot",
				args: [scope.root, `[${settings.componentAttribute}="${component.name}"]`],
				at,
			});
		else {
			const className = classFor(component.name);
			report(
				className
					? { message: "attributeScopeRoot", args: [scope.root, className], at }
					: { message: "attributeRootUnnamed", args: [scope.root], at },
			);
		}
	}
}

/**
 * Whether the file shows a class root is a component: what `showsComponent` looks for, or the component attribute
 * beside the class with the component's own name.
 */
function evident(model: Model, settings: Settings, component: Component): boolean {
	if (showsComponent(model, component)) return true;
	return component.rootBlocks.some((identity) => {
		if (identity.kind !== "class") return false;
		const beside = attributeBeside(identity.at, settings.componentAttribute);
		return beside !== undefined && namesComponent(beside.value, identity.className, component);
	});
}

/** Whether an attribute value names the same component as the class beside it: `tabs` beside `.tabs`. */
function namesComponent(value: string, className: string, component: Component): boolean {
	return value === component.name || value === className;
}

/**
 * Whether a component is more than a class with plain declarations: it has a scope, a tag, a part, a slot, or a state,
 * part or private variable on its root.
 */
function showsComponent(model: Model, component: Component): boolean {
	if (component.scopes.length > 0 || component.nameFrom === "tag") return true;
	return component.elements.some((id) => {
		const element = model.elements[id];
		if (element?.kind === "part" || element?.kind === "slot") return true;
		if (element?.kind !== "root") return false;
		return element.variables.some((variable) => {
			const role = model.variables[variable]?.role;
			return role === "state" || role === "part" || role === "private";
		});
	});
}

/**
 * What a root block selects on its way down, outside the scope: a slot in an Astro scoped `<style>` written without
 * `:global()`, and another component's root selected by its class. Both are warnings: the CSS works while everything
 * stays in this file.
 */
function checkPlacements(model: Model, settings: Settings, report: Report): Position[] {
	const placed: Position[] = [];
	const classRoots = new Map<string, Component>();
	for (const component of model.components)
		if (component.identity.kind === "class" && evident(model, settings, component))
			classRoots.set(component.identity.className, component);
	const slotPattern = new RegExp(`^\\[\\s*${escaped(settings.slotAttribute)}\\s*(?:[~|^$*]?=|\\])`, "i");
	for (const block of model.blocks) {
		if (block.reach !== "descendant" || !owned(model, block)) continue;
		const element = model.elements[block.element];
		const owner = element && "component" in element ? element.component : undefined;
		const scoped = element !== undefined && model.sheets[element.sheet]?.scopesLimits === true;
		block.path.forEach((step, index) => {
			if (index === 0) return;
			if (scoped && (step.names === "slot" || slotPattern.test(step.text))) {
				const slot =
					step.names === "slot" && step.name !== undefined ? `slot "${step.name}"` : `"${step.text}"`;
				report({ message: "slotWithoutGlobal", args: [slot, step.text], at: step.at, severity: "warning" });
				return;
			}
			const className = /^\.([-\w]+)$/.exec(step.text)?.[1];
			const other = className === undefined ? undefined : classRoots.get(className);
			if (!other || other.id === owner) return;
			// In an Astro scoped `<style>`, the slot is written through `:global()`.
			const attribute = `[${settings.slotAttribute}="${other.name}"]`;
			const slot = scoped ? `:global(${attribute})` : attribute;
			const between = block.path.slice(1, index);
			// The parts on the way become a placement path once the class is a slot, so they aren't reported as
			// outside the scope too: moving them into the scope would leave the slotted component out.
			placed.push(...between.filter((one) => one.names === "part").map((one) => one.at));
			// The conditions written on one step of the path, as written: `[data-open]`, `:first-child`, `:hover`.
			const conditionsAt = (at: number): string =>
				block.conditions
					.filter((condition) => condition.step === at)
					.map((condition) => condition.text)
					.join("");
			// The rule styles something inside the other component (`.pager > span`, `.pager::after`): that belongs
			// in its own file, whatever the path.
			const inside = index < block.path.length - 1 || element?.kind === "pseudo-element";
			if (inside) {
				report({
					message: "classPlacementInside",
					args: [step.text, other.name, slot],
					at: step.at,
					severity: "warning",
				});
				return;
			}
			// A placement path steps from the root through parts, each with `>`. Otherwise no selector can be
			// suggested by replacing the class alone.
			if (step.combinator !== ">" || between.some((one) => one.combinator !== ">" || one.names !== "part")) {
				report({
					message: "classPlacementPath",
					args: [step.text, other.name, slot],
					at: step.at,
					severity: "warning",
				});
				return;
			}
			// The path with only the class replaced, every condition kept, the root's included:
			// `&[data-open] > [data-part="footer"]:first-child > [data-slot="pager"]:hover`.
			const path = between.map((one, at) => ` > ${one.text}${conditionsAt(at + 1)}`).join("");
			report({
				message: "classPlacement",
				args: [step.text, other.name, `&${conditionsAt(0)}${path} > ${slot}${conditionsAt(index)}`],
				at: step.at,
				severity: "warning",
			});
		});
	}
	return placed;
}

/** Text to match literally inside a regular expression. */
function escaped(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A class from a component's name, when the name can be written as one without escapes: `docs-pager` → `.docs-pager`. */
function classFor(name: string): string | undefined {
	return /^-?[_a-zA-Z][-\w]*$/.test(name) ? `.${name}` : undefined;
}

/** What sits beside a class in its compound: the component attribute's value, and whether the class is inside a function. */
interface Beside {
	/** The value of a component attribute written at the compound's own level, not inside `:not()` or `:is()`. */
	readonly value: string;
	/** The class sits inside a function (`:where(.tabs)`), so removing it would leave the function empty or change it. */
	readonly nested: boolean;
}

/**
 * The component attribute beside a class (`tabs` for `[data-component="tabs"].tabs`), or undefined. Only an attribute
 * at the compound's own level counts: inside `:not()` it's excluded, inside `:is()` it's one alternative. Quoted text
 * and what's inside brackets or parentheses never end the compound.
 */
function attributeBeside(at: Position, componentAttribute: string): Beside | undefined {
	const text = valueOf(at.node);
	// The compound's start and end: a boundary outside brackets, parentheses and quotes.
	let start = 0;
	let end = text.length;
	let depth = 0;
	let nested = false;
	for (let index = 0; index < text.length; index++) {
		if (index === at.index) nested = depth > 0;
		const char = text[index] ?? "";
		if (char === "\\") index++;
		else if (char === '"' || char === "'") {
			for (index++; index < text.length && text[index] !== char; index++) if (text[index] === "\\") index++;
		} else if (char === "[" || char === "(") depth++;
		else if (char === "]" || char === ")") depth = Math.max(0, depth - 1);
		else if (depth === 0 && /[\s>+~,]/.test(char)) {
			if (index < at.index) start = index + 1;
			else if (index >= at.endIndex) {
				end = index;
				break;
			}
		}
	}
	// Each attribute selector at the compound's own level, read whole.
	const compound = text.slice(start, end);
	const pattern = new RegExp(
		`^\\[\\s*${escaped(componentAttribute)}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s\\]"']+))\\s*(?:[is]\\s*)?\\]`,
		"i",
	);
	let parentheses = 0;
	for (let index = 0; index < compound.length; index++) {
		const char = compound[index];
		if (char === "\\") index++;
		else if (char === '"' || char === "'") {
			for (index++; index < compound.length && compound[index] !== char; index++)
				if (compound[index] === "\\") index++;
		} else if (char === "(") parentheses++;
		else if (char === ")") parentheses = Math.max(0, parentheses - 1);
		else if (char === "[" && parentheses === 0) {
			const match = pattern.exec(compound.slice(index));
			const value = match?.[1] ?? match?.[2] ?? match?.[3];
			if (value !== undefined) return { value, nested };
		}
	}
	return undefined;
}

/**
 * Every place a selector names a part outside its component's scope, or inside `:has()` on the root. A part selected
 * with no component is reported too, unless a utility or a foreign selector names it.
 * What one written selector says about two components (`.card, .button { & [data-part="x"] { } }`) is one finding.
 */
function checkReferences(
	model: Model,
	settings: Settings,
	siblings: readonly Position[],
	report: Report,
): void {
	interface Verdict {
		readonly message: "outside" | "partOnRoot" | "hasSibling" | "hasOnPseudoElement";
		readonly at: Position;
		readonly part: string;
		readonly component: Component;
		readonly detail: string;
	}
	const verdicts: Verdict[] = [];

	for (const reference of model.partReferences) {
		const component = reference.component === undefined ? undefined : model.components[reference.component];
		const blocks = reference.blocks.map((id) => model.blocks[id]).filter((block) => block !== undefined);
		// A part is named by its name, `part "icon"`; a selector that names no one part, as written.
		const part = reference.name === undefined ? `"${textAt(reference.at)}"` : `part "${reference.name}"`;
		if (!component) {
			// A part selected with no component, on its own or from a global element, reaches into every component
			// with a part of that name. A utility and what `:global()` selects are outside the rule.
			if (blocks.length > 0 && blocks.every((block) => skipped(model, block))) continue;
			report({ message: "outsideAnyComponent", args: [part], at: reference.at });
			continue;
		}
		// What `:deep()` selects belongs to another component's rules.
		if (blocks.length > 0 && !blocks.some((block) => owned(model, block))) continue;
		const verdict = { at: reference.at, part, component };

		if (reference.place === "has") {
			const combinator = siblingStep(blocks, reference.at);
			if (combinator) verdicts.push({ ...verdict, message: "hasSibling", detail: combinator });
			continue;
		}
		if (reference.place !== "outside") continue;
		// A sibling on a placement path is where that path goes wrong, and is reported there.
		if (siblings.some((sibling) => within(reference.at, sibling))) continue;
		const pseudo =
			blocks.length > 0 && blocks.every((block) => block.path.length === 1)
				? hostedBy(model, blocks)
				: undefined;
		if (reference.inHas && pseudo)
			verdicts.push({ ...verdict, message: "hasOnPseudoElement", detail: pseudo });
		else if (!reference.inHas && blocks.length > 0 && blocks.every((block) => block.path.length === 1))
			verdicts.push({ ...verdict, message: "partOnRoot", detail: "" });
		else verdicts.push({ ...verdict, message: "outside", detail: "" });
	}

	// The verdicts on one written place, by what they say, each with every component it names.
	const groups = new Map<string, Verdict[]>();
	const places = new Map<object, number>();
	for (const verdict of verdicts) {
		const node = places.get(verdict.at.node) ?? places.size;
		places.set(verdict.at.node, node);
		const key = `${node} ${verdict.at.index} ${verdict.message} ${verdict.detail}`;
		groups.set(key, [...(groups.get(key) ?? []), verdict]);
	}
	for (const group of groups.values()) {
		const [first] = group;
		if (!first) continue;
		const components = [...new Set(group.map((verdict) => verdict.component))];
		const { at, part } = first;
		if (first.message === "hasSibling" || first.message === "hasOnPseudoElement")
			report({ message: first.message, args: [part, first.detail], at });
		else if (first.message === "partOnRoot")
			report(
				components.length === 1
					? { message: "partOnRoot", args: [part, rootOf(first.component, settings)], at }
					: {
							message: "partOnRoots",
							args: [part, quotedList(components.map((one) => rootOf(one, settings)))],
							at,
						},
			);
		else
			report(
				components.length === 1
					? { message: "outside", args: [part, scopeOf(first.component, settings)], at }
					: {
							message: "outsideEach",
							args: [part, quotedList(components.map((one) => scopeOf(one, settings)))],
							at,
						},
			);
	}
}

/**
 * Every placement path: from the root block through parts, each with `>`, into the slot itself. A plain element on
 * the way, a sibling, or a pseudo-element of the slot takes it outside the exception. Each written path is reported
 * once, where it first goes wrong. Returns the siblings it reported, so they aren't reported again as outside parts.
 */
function checkPlacementPaths(model: Model, report: Report): Position[] {
	const siblings: Position[] = [];
	const blocks = new Set<Block>();
	for (const reference of model.partReferences) {
		if (reference.place !== "placement-path" || reference.component === undefined) continue;
		for (const id of reference.blocks) {
			const block = model.blocks[id];
			if (block && owned(model, block)) blocks.add(block);
		}
	}

	for (const block of blocks) {
		const last = block.path.length - 1;
		// Where it goes wrong, as a place along the path: a step's index, a sibling just before its step.
		let wrong: { rank: number; finding: Finding<Key>; sibling?: Position } | undefined;
		const consider = (rank: number, finding: Finding<Key>, sibling?: Position): void => {
			if (!wrong || rank < wrong.rank) wrong = { rank, finding, ...(sibling ? { sibling } : {}) };
		};
		for (const condition of block.conditions) {
			if (condition.step === undefined || condition.step === 0 || !/\s[+~]$/.test(condition.text)) continue;
			const named = model.partReferences.find((reference) => within(reference.at, condition.at));
			const step = named?.name === undefined ? `"${condition.text}"` : `part "${named.name}"`;
			consider(
				condition.step - 0.5,
				{ message: "placementPath", args: [step], at: condition.at },
				condition.at,
			);
		}
		block.path.forEach((step, index) => {
			if (index === 0) return;
			const expected = index === last ? "slot" : "part";
			if (step.combinator === ">" && step.names === expected) return;
			consider(index, { message: "placementPath", args: [stepName(step)], at: step.at });
		});
		const element = model.elements[block.element];
		const slot = block.path[last];
		if (element?.kind === "pseudo-element" && slot) {
			const pseudo = `::${element.name}`;
			consider(last + 0.5, {
				message: "placementPseudoElement",
				args: [pseudo, stepName(slot)],
				at: pseudoAfter(slot.at, element.name) ?? slot.at,
			});
		}
		if (!wrong) continue;
		report(wrong.finding);
		if (wrong.sibling) siblings.push(wrong.sibling);
	}
	return siblings;
}

/** A step as a message names it: `part "footer"`, `slot "action"`, or as written. */
function stepName(step: Step): string {
	return (step.names === "part" || step.names === "slot") && step.name !== undefined
		? `${step.names} "${step.name}"`
		: `"${step.text}"`;
}

/** Where `::after` is written right after the slot that hosts it, when it can be found there. */
function pseudoAfter(slot: Position, name: string): Position | undefined {
	const value = valueOf(slot.node).toLowerCase();
	const match = new RegExp(`^(?:[^\\s>+~,]*?)(::?${name.toLowerCase()})`).exec(value.slice(slot.endIndex));
	if (!match?.[1]) return undefined;
	const index = slot.endIndex + match.index + match[0].length - match[1].length;
	return { node: slot.node, index, endIndex: index + match[1].length };
}

/** The combinator that takes a part named in `:has()` to a sibling of the root (`:has(+ [data-part="input"])`). */
function siblingStep(blocks: readonly Block[], at: Position): string | undefined {
	const conditions = (list: readonly Condition[]): Condition[] =>
		list.flatMap((condition) => [condition, ...conditions(condition.inner)]);
	for (const block of blocks)
		for (const condition of conditions(block.conditions)) {
			const path = condition.has?.path ?? [];
			const end = path.findIndex((step) => within(at, step.at));
			if (end === -1) continue;
			const sibling = path
				.slice(0, end + 1)
				.find((step) => step.combinator === "+" || step.combinator === "~");
			if (sibling) return sibling.combinator;
		}
	return undefined;
}

/** The pseudo-element every block styles on the root, when they all style one: `::after`. */
function hostedBy(model: Model, blocks: readonly Block[]): string | undefined {
	const names = new Set(
		blocks.map((block) => {
			const element = model.elements[block.element];
			return element?.kind === "pseudo-element" ? `::${element.name}` : undefined;
		}),
	);
	const [only] = names;
	return names.size === 1 ? only : undefined;
}

/**
 * Every `@scope`: where it's written, and its limit. Only a component's scope is checked. A component's parts are
 * styled in the file that holds its root block, so a scope with no root block in its file is reported, unless syntax
 * core can't read outside any block may write that root block.
 */
function checkScopes(model: Model, settings: Settings, report: Report): void {
	const unknownRoot = unknownOutsideBlocks(model);
	const plain = `to ([${settings.componentAttribute}])`;
	// Astro adds the file's scope to a scoped `<style>`'s limit; `:global()` keeps it as written.
	const global = `to (:global([${settings.componentAttribute}]))`;
	for (const scope of model.scopes) {
		const scopesLimits = model.sheets[scope.sheet]?.scopesLimits === true;
		const expected = scopesLimits ? global : plain;
		const component = scope.component === undefined ? undefined : model.components[scope.component];
		const at = paramsOf(scope);
		if (scope.nested) {
			if (component) report({ message: "nested", args: [scopeOf(component, settings)], at });
			// A scope core can't read, written in a component's rule (`.card { @scope to (…) { } }`).
			else if (inComponent(model, scope)) report({ message: "nestedAnyComponent", args: [], at });
			continue;
		}
		if (!component) continue;
		if (!unknownRoot && !rootInFile(model, component))
			report({ message: "rootElsewhere", args: [component.name], at });
		const root = scope.root ?? rootOf(component, settings);
		const limit = `to (${scope.limit})`;
		const limitAt = limitOf(scope) ?? at;
		if (scope.limit === undefined) report({ message: "noLimit", args: [root, expected], at });
		else if (scopesLimits ? scope.limitIsGlobalComponents : scope.limitIsComponents) {
			// The limit ships as the component attribute.
		} else if (scopesLimits && scope.limitIsComponents)
			report({ message: "limitInAstro", args: [limit, root, expected], at: limitAt });
		else if (scope.limitIsGlobalComponents)
			report({ message: "globalLimit", args: [limit, root, expected], at: limitAt });
		else report({ message: "limit", args: [limit, root, expected], at: limitAt });
		if (scope.afterRootBlock === false) report({ message: "beforeRootBlock", args: [root], at });
	}
}

/**
 * Every component styled in both the scoped and the global CSS of its file: a Vue file's `<style scoped>` and plain
 * `<style>`, an Astro file's `<style>` and `<style is:global>`, a Svelte `<style>`'s scoped rules and its `:global`.
 * The two merge in the browser, the scoped CSS winning or the order deciding, and the rules can't check the component
 * whole. Reported once, where the second kind starts.
 */
function checkSplits(model: Model, settings: Settings, report: Report): void {
	for (const component of model.components) {
		// Under attribute roots, a plain class is no component unless the file shows it is one: `.prose` styled in
		// the scoped and the global CSS is ordinary CSS.
		if (
			settings.componentRoot === "attribute" &&
			component.identity.kind === "class" &&
			!model.components.some(
				(one) =>
					one.identity.kind === "class" &&
					component.identity.kind === "class" &&
					one.identity.className === component.identity.className &&
					evident(model, settings, one),
			)
		)
			continue;
		const first = splitBefore(model, component);
		const own = first && placesOf(model, component)[0];
		if (!first || !own) continue;
		const at = "index" in own.at ? own.at : scopeRootOf(own.at);
		report({ message: "split", args: [component.name, String(first.line)], at });
	}
}

/** Whether a scope core couldn't read sits in a rule of a component's. */
function inComponent(model: Model, scope: Scope): boolean {
	return model.unknowns.some(
		(unknown) =>
			unknown.node === scope.node &&
			unknown.elements.some((id) => {
				const element = model.elements[id];
				return element !== undefined && ownedElement(element);
			}),
	);
}

/** Every block inside a component's scope: how it writes the scope's root. */
function checkBlocksInScopes(model: Model, report: Report): void {
	for (const block of model.blocks) {
		if (block.reach !== "scope" || block.scope === undefined || !owned(model, block)) continue;
		const scope = model.scopes[block.scope];
		if (scope?.component === undefined || scope.nested) continue;

		// A condition in the scope's own root (`@scope (.button:hover)`) is a variant or state selecting everything
		// inside it. Each block in the scope carries it; the report keeps one for each written place.
		const prelude = wholeCondition(block.conditions.filter((condition) => condition.at.node === scope.node));
		if (prelude) report({ message: "conditionSelecting", args: [prelude.text], at: prelude.at });

		// The scope's root is the subject itself, the host of a pseudo-element, or a compound before the subject.
		const subjectIsRoot = block.path.length === 1;
		const ownRoot = model.elements[block.element]?.kind === "pseudo-element" ? "host" : "subject";
		const onRoot = subjectIsRoot ? ownRoot : "root";
		// Any condition, one core can't classify included, and all of it: `[data-tone="muted"]:hover`.
		const condition = wholeCondition(
			block.conditions.filter((one) => one.on === onRoot && one.at.node !== scope.node),
		);
		if (condition) {
			report({
				message: subjectIsRoot ? "conditionOnRoot" : "conditionSelecting",
				args: [condition.text],
				at: condition.at,
			});
			continue;
		}

		const written = block.scopeRootAt;
		if (subjectIsRoot) {
			const element = model.elements[block.element];
			if (written && element?.kind === "pseudo-element") {
				// `:scope::after` in the scope: the whole rule moves, keeping the pseudo-element (`&::after`).
				const pseudo = pseudoAfter(written, element.name);
				const at = pseudo ? { ...written, endIndex: pseudo.endIndex } : written;
				const nested = `&${pseudo ? textAt(pseudo) : `::${element.name}`}`;
				report({ message: "pseudoElementInScope", args: [textAt(at), nested], at });
			} else if (written) report({ message: "rootInScope", args: [textAt(written)], at: written });
			else {
				const first =
					block.declarations[0] === undefined ? undefined : model.declarations[block.declarations[0]];
				if (first) report({ message: "declarationsInScope", args: [], at: { node: first.node } });
			}
			continue;
		}
		if (!written) continue;
		const next = block.path[1];
		// Core reads `:scope + [data-part="icon"]` as a descendant; the written combinator tells a sibling.
		const sibling = siblingAfter(written, next?.at);
		if (sibling) report({ message: "siblingInScope", args: [textAt(sibling)], at: sibling });
		else if (block.scopeRoot === "&" && next?.combinator === ">")
			report({ message: "nestingChild", args: [], at: written });
		else if (next?.combinator === " ")
			report({
				message: block.scopeRoot === "&" ? "nestingDescendant" : "scopeDescendant",
				args: [],
				at: written,
			});
	}
}

/** `:scope +` or `& ~`: a sibling combinator written between the scope's root and the next compound. */
function siblingAfter(written: Position, next: Position | undefined): Position | undefined {
	if (next?.node !== written.node || next.index <= written.endIndex) return undefined;
	const match = /^\s*[+~]/.exec(valueOf(written.node).slice(written.endIndex, next.index));
	return match
		? { node: written.node, index: written.index, endIndex: written.endIndex + match[0].length }
		: undefined;
}

/**
 * The conditions written on one compound, as one: in one selector, the whole text from the first to the last, with
 * every bracket it opens or closes there too (`:hover:where(:not(:disabled))`); across nested rules, each one's text
 * in order. Undefined when there are none.
 */
function wholeCondition(conditions: readonly Condition[]): { text: string; at: Position } | undefined {
	const [first] = conditions;
	if (!first) return undefined;
	if (conditions.every((condition) => condition.at.node === first.at.node)) {
		const at = balanced({
			node: first.at.node,
			index: Math.min(...conditions.map((condition) => condition.at.index)),
			endIndex: Math.max(...conditions.map((condition) => condition.at.endIndex)),
		});
		return { text: textAt(at), at };
	}
	return { text: conditions.map((condition) => condition.text).join(""), at: first.at };
}

/**
 * A range widened until every bracket in it has its partner in it too, and a function's name with its opening
 * bracket. Brackets inside quotes and escaped ones don't count.
 */
function balanced(at: Position): Position {
	const text = valueOf(at.node);
	const partners = new Map<number, number>();
	const open: number[] = [];
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		if (char === "\\") index++;
		else if (char === '"' || char === "'") {
			for (index++; index < text.length && text[index] !== char; index++) if (text[index] === "\\") index++;
		} else if (char === "(" || char === "[") open.push(index);
		else if (char === ")" || char === "]") {
			const opener = open.pop();
			if (opener === undefined) continue;
			partners.set(opener, index);
			partners.set(index, opener);
		}
	}
	let { index, endIndex } = at;
	for (let changed = true; changed;) {
		changed = false;
		for (let one = index; one < endIndex; one++) {
			const partner = partners.get(one);
			if (partner === undefined || (partner >= index && partner < endIndex)) continue;
			if (partner < index) index = partner;
			else endIndex = partner + 1;
			changed = true;
		}
		// The name before an opening bracket at the start: `:where(`.
		if (text[index] === "(") {
			let start = index;
			while (start > 0 && /[-\w]/.test(text[start - 1] ?? "")) start--;
			while (start > 0 && text[start - 1] === ":") start--;
			if (start < index) {
				index = start;
				changed = true;
			}
		}
	}
	return { node: at.node, index, endIndex };
}

/** Whether a block styles an element of a component's. Global, utility and foreign elements are no component's. */
function owned(model: Model, block: Block): boolean {
	const element = model.elements[block.element];
	return element !== undefined && ownedElement(element);
}

/** Whether a block styles a utility, or what `:deep()`, `:global()` and the like select. */
function skipped(model: Model, block: Block): boolean {
	const kind = model.elements[block.element]?.kind;
	return kind === "foreign" || kind === "utility";
}

function ownedElement(element: Element): boolean {
	if (element.kind === "pseudo-element") return element.component !== undefined;
	return (
		element.kind === "root" ||
		element.kind === "part" ||
		element.kind === "slot" ||
		element.kind === "content"
	);
}

/** Whether one position lies inside another, in the same node. */
function within(inner: Position, outer: Position): boolean {
	return inner.node === outer.node && inner.index >= outer.index && inner.endIndex <= outer.endIndex;
}

/** Names in double quotes, joined: `"a"`, `"a" and "b"`, `"a", "b" and "c"`. */
function quotedList(names: readonly string[]): string {
	const quoted = names.map((name) => `"${name}"`);
	return quoted.length < 2 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1) ?? ""}`;
}

/** The text a position covers, in the rule's selector or the at-rule's parameters. */
function textAt(position: Position): string {
	return valueOf(position.node).slice(position.index, position.endIndex);
}

function valueOf(node: Position["node"]): string {
	return node.type === "rule" ? node.selector : node.params;
}

/** The scope's parameters, or the whole at-rule when it has none. */
function paramsOf(scope: Scope): Finding["at"] {
	const { node } = scope;
	return node.params.length > 0 ? { node, index: 0, endIndex: node.params.length } : { node };
}

/** `to (…)` in the scope's parameters. */
function limitOf(scope: Scope): Position | undefined {
	const { node } = scope;
	const index = node.params.search(/\bto\s*\(/i);
	return index === -1 ? undefined : { node, index, endIndex: node.params.trimEnd().length };
}

/** The component's root as a selector: `.button`, `[data-component="tabs"]`. */
function rootOf(component: Component, settings: Settings): string {
	const { identity } = component;
	return identity.kind === "class"
		? `.${identity.className}`
		: `[${settings.componentAttribute}="${identity.value}"]`;
}

/** The scope a component's parts belong in. */
function scopeOf(component: Component, settings: Settings): string {
	return `@scope (${rootOf(component, settings)}) to ([${settings.componentAttribute}])`;
}
