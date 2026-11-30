// `no-undeclared-state-variables` (rule 4): every state variable and private an element reads or changes is declared
// on that element, except what its owner declares for it; and a part variable is declared by the part's owner, only
// when the owner's variants, states or queries write it.
import type { Settings } from "@statefulcss/config";
import type { Block, Component, Declaration, Element, Id, Model, Read, Variable } from "@statefulcss/core";

import { listOf, nameOf } from "../names.js";
import { ownershipOf, type Ownership } from "../ownership.js";
import { rootBlockInOtherSheet, styledInOtherSheet, unknownOutsideBlocks } from "../root-block.js";
import { defineRule, type Finding } from "../rule.js";

const messages = {
	undeclared: (name: string, reader: string) =>
		`Unexpected "${name}" read on ${reader} but never declared there. Declare its default in the block of ${reader}.`,
	stateOfAnother: (name: string, reader: string, owner: string) =>
		`Unexpected "${name}" read on ${reader} but declared on ${owner}. Read a part variable declared for it on ${owner}, or declare its own.`,
	privateOfAnother: (name: string, reader: string, owner: string) =>
		`Unexpected "${name}" read on ${reader} but declared on ${owner}. Take it on purpose with "${name}: inherit" in the block of ${reader}.`,
	notDeclaredByOwner: (name: string, reader: string, owner: string) =>
		`Unexpected "${name}" read on ${reader} but never declared on ${owner}, so it would come from an outer component. Declare it on ${owner} and write it in its variants or states.`,
	ownPartVariable: (name: string, reader: string, owner: string) =>
		`Unexpected "${name}" read on ${reader} from its own declaration, never declared on ${owner}. Have ${owner} declare it and write it in its variants or states, or give ${reader} a plain value.`,
	partOwnState: (name: string, where: string, element: string, owner: string) =>
		`Unexpected "${name}" changed in ${where} on ${element}, its own part variable. Change its own state variable there instead, or have ${owner} write "${name}" in its variants or states.`,
	noDefault: (name: string, where: string, element: string) =>
		`Unexpected "${name}" changed in ${where} but never declared on ${element}. Declare its default in the block of ${element}.`,
	unchanging: (name: string, element: string, part: string) =>
		`Unexpected "${name}" declared on ${element} but never changed by its variants, states or queries. Declare the value on ${part} instead.`,
	inheritState: (name: string, element: string) =>
		`Unexpected "${name}" taken with "inherit". Only a private is taken that way, so declare its default in the block of ${element}.`,
	inheritPart: (name: string, element: string) =>
		`Unexpected "${name}" taken with "inherit". Only a private is taken that way, so remove it: ${element} reads what its owner declares without declaring it.`,
	inheritUndeclared: (name: string, element: string, owner: string) =>
		`Unexpected "${name}" taken with "inherit" on ${element} but never declared on ${owner}, so it would come from an outer component. Declare it on ${owner}, or give ${element} its own value.`,
	unreadState: (name: string, element: string) =>
		`Unexpected "${name}" declared on ${element} but read by no property there. Bind it to its property on ${element}, or remove it and every write of it.`,
	unread: (name: string, element: string) =>
		`Unexpected "${name}" on ${element} that no part reads. If a part was renamed, rename the variable to match.`,
};

type Key = keyof typeof messages;

export default defineRule<Record<never, never>, Key>({
	name: "no-undeclared-state-variables",
	severity: "error",
	fixable: false,
	messages,
	check(model, { settings }) {
		// One finding for each written declaration, name and reason. A selector list writes a declaration once, and
		// what its branches say is gathered first: a reason they share names every element it holds for.
		const groups = new Map<string, Finding<Key>[]>();
		const report = (declaration: Declaration, name: string, finding: Finding<Key>): void => {
			const key = `${declaration.written}\n${name}\n${finding.message}`;
			groups.set(key, [...(groups.get(key) ?? []), finding]);
		};
		const context: Context = {
			model,
			settings,
			report,
			ownership: ownershipOf(model),
			unknowns: unknownsByElement(model),
			unknownOutsideBlocks: unknownOutsideBlocks(model),
		};
		for (const read of model.reads) checkRead(context, read);
		for (const variable of model.variables) checkVariable(context, variable);
		return [...groups.values()].flatMap((group) => {
			const [first] = group;
			if (!first) return [];
			const args = first.args.map((_, index) => listOf(group.map((finding) => finding.args[index] ?? "")));
			return [{ ...first, args }];
		});
	},
});

interface Context {
	readonly model: Model;
	readonly settings: Settings;
	readonly report: (declaration: Declaration, name: string, finding: Finding<Key>) => void;
	/** Owners, suppliers and readers, decided once for the model. */
	readonly ownership: Ownership;
	/** Where each element's unknowns sit: whether one may write a default, and whether it has any. */
	readonly unknowns: ReadonlyMap<Id, Unknowns>;
	/** The file holds syntax core can't read outside any block, which may write a root block or a scope. */
	readonly unknownOutsideBlocks: boolean;
}

interface Unknowns {
	/** One sits in a block with no variant, state or query, or in a block of unknown kind, so it may write a default. */
	readonly mayDeclare: boolean;
}

/** A read of a state variable, a private or a part variable: whether its element may read it. */
function checkRead(context: Context, read: Read): void {
	const { model, settings, report, ownership } = context;
	if (read.via !== "var" || read.declaration === undefined) return;
	if (read.role !== "state" && read.role !== "private" && read.role !== "part") return;
	const reader = model.elements[read.element];
	const declaration = model.declarations[read.declaration];
	if (!reader || !declaration || skipped(reader)) return;
	const at = { node: declaration.node, part: "value" } as const;
	const name = (id: Id): string => nameOf(model, settings, id);
	const source = read.source === undefined ? undefined : model.variables[read.source];

	// The reader's own state variable or private, or one it takes with `inherit`, before any owner. An unknown on the
	// reader may declare its own.
	if (read.role !== "part" && (source?.element === read.element || mayDeclare(context, read.element))) return;
	if (read.role === "state") {
		report(
			declaration,
			read.name,
			source
				? { message: "stateOfAnother", args: [read.name, name(read.element), name(source.element)], at }
				: { message: "undeclared", args: [read.name, name(read.element)], at },
		);
		return;
	}

	// The one element that may declare it for the reader, chosen from the reader and the name.
	const owner = ownership.owner(read.element, read.name, read.role);
	// That owner may declare it in an unknown, or in a root block the model doesn't show here.
	const component = ownership.component(reader);
	const ownerMayDeclare =
		owner !== undefined &&
		(mayDeclare(context, owner) || (owner === component?.root && rootUnseen(context, component)));

	if (read.role === "part") {
		// A root's own part variables, a global element's, and content's that names no part of its own: which
		// element reads them is `part-variables`' question.
		if (owner === undefined || ownership.variable(owner, read.name) || ownerMayDeclare) return;
		// The reader's own declaration supplies it: no outer component does. Writing it there is `part-variables'`.
		const own = source?.element === read.element && source.default !== undefined;
		report(declaration, read.name, {
			message: own ? "ownPartVariable" : "notDeclaredByOwner",
			args: [read.name, name(read.element), name(owner)],
			at,
		});
		return;
	}

	// A private: judged by the element that supplies the value, past any `inherit` on the way. Its owner may declare it
	// for the reader, by the reader's name.
	const supplier = source && ownership.supplier(source);
	if (supplier && supplier.element === owner) return;
	// A concrete value nearer the reader than its owner is decisive, whatever the owner may declare.
	const owners = ownership.owners(read.element);
	const nearer =
		supplier !== undefined && owner !== undefined && owners.indexOf(supplier.element) < owners.indexOf(owner);
	if (ownerMayDeclare && !nearer) return;
	report(
		declaration,
		read.name,
		supplier
			? { message: "privateOfAnother", args: [read.name, name(read.element), name(supplier.element)], at }
			: { message: "undeclared", args: [read.name, name(read.element)], at },
	);
}

/** A state variable, a private or a part variable written on an element: its default, and how it's written. */
function checkVariable(context: Context, variable: Variable): void {
	const { model, settings, report } = context;
	if (variable.role !== "state" && variable.role !== "private" && variable.role !== "part") return;
	const element = model.elements[variable.element];
	if (!element || skipped(element)) return;
	const name = (id: Id): string => nameOf(model, settings, id);
	const writes = variable.writes.flatMap((id) => model.declarations[id] ?? []);
	// A write core can't classify may be a default or a change: the rule doesn't guess.
	const unclassified = writes.some((write) => model.blocks[write.block]?.kind === "unknown");
	// An unknown may write the default only from the own block; anywhere on the element, it may change it.
	const defaultUnknown = unclassified || mayDeclare(context, variable.element);
	const changeUnknown = unclassified || context.unknowns.has(variable.element);

	for (const write of writes) {
		if (!write.inherits) continue;
		if (variable.role === "private") {
			checkInherited(context, variable, write);
			continue;
		}
		report(write, variable.name, {
			message: variable.role === "state" ? "inheritState" : "inheritPart",
			args: [variable.name, name(variable.element)],
			at: { node: write.node, part: "value" },
		});
	}

	const first = writes[0];
	const fallback = variable.default === undefined ? undefined : model.declarations[variable.default];
	// A part's own part variable, not named for its pseudo-element, is `part-variables`' business, not an owner's.
	const byOwner = element.kind === "root" || variable.namedFor.length > 0;
	if (variable.default === undefined && first && !defaultUnknown) {
		const change = model.declarations[variable.changes[0] ?? first.id] ?? first;
		const where = `"${whereOf(model.blocks[change.block])}"`;
		// A part never declares its own part variable, so a default there is no repair.
		const owner =
			variable.role === "part" && !byOwner
				? context.ownership.owner(variable.element, variable.name, "part")
				: undefined;
		report(change, variable.name, {
			...(owner === undefined
				? { message: "noDefault", args: [variable.name, where, name(variable.element)] }
				: { message: "partOwnState", args: [variable.name, where, name(variable.element), name(owner)] }),
			at: { node: change.node, part: "property" },
		});
	}
	// A direct write in a variant, state or query, not a value that reads a changing variable.
	if (variable.role === "part" && byOwner && fallback && variable.changes.length === 0 && !changeUnknown) {
		const [part] = variable.namedFor;
		report(fallback, variable.name, {
			message: "unchanging",
			args: [
				variable.name,
				name(variable.element),
				part === undefined ? "the part that reads it" : name(part),
			],
			at: { node: fallback.node, part: "property" },
		});
	}

	// A state variable no property reads, directly or through another variable's value, does nothing.
	// Without a default, or taken with `inherit`, it's already an error above.
	if (variable.role === "state" && fallback && !writes.some((write) => write.inherits)) {
		const stateAt = fallback;
		if (!readByProperty(context, variable, new Set()) && !mayReadUnseen(context, variable.element))
			report(stateAt, variable.name, {
				message: "unreadState",
				args: [variable.name, name(variable.element)],
				at: { node: stateAt.node, part: "property" },
				severity: "warning",
			});
	}

	// Renaming a part: a variable named for a part that no part reads. One whose every write is `inherit` only passes
	// its supplier's value on, and what reads it counts for the supplier, so it's never the stale name.
	const forPart =
		((variable.role === "part" && byOwner) ||
			(variable.role === "private" && variable.namedFor.length > 0)) &&
		!writes.every((write) => write.inherits);
	const declaredAt = fallback ?? first;
	if (!forPart || !declaredAt || !partsInView(context, element, variable)) return;
	if (
		readByPart(context, variable) ||
		readThroughEscape(context, variable) ||
		componentHasUnknown(context, element)
	)
		return;
	report(declaredAt, variable.name, {
		message: "unread",
		args: [variable.name, name(variable.element)],
		at: { node: declaredAt.node, part: "property" },
		severity: "warning",
	});
}

/**
 * Whether a property reads the variable: a read that reaches it in a property's value or a style query, or in the
 * value of another variable that a property reads in turn (`--s-color: contrast-color(var(--s-background-color))`).
 * A read on another element that reaches it, or an element taking it with `inherit`, counts too: each is its own
 * error.
 */
function readByProperty(context: Context, variable: Variable, seen: Set<Id>): boolean {
	const { model, ownership } = context;
	seen.add(variable.id);
	return ownership.consumers(variable).some((consumer) => {
		// Taken with `inherit` by another element: that's an error of its own, and the value goes on from there.
		const read = consumer.read === undefined ? undefined : model.reads[consumer.read];
		if (!read) return consumer.read === undefined;
		if (read.via === "style-query") return true;
		const declaration = read.declaration === undefined ? undefined : model.declarations[read.declaration];
		if (!declaration) return false;
		if (!declaration.property.startsWith("--")) return true;
		const into = ownership.variable(read.element, declaration.property);
		return into !== undefined && !seen.has(into.id) && readByProperty(context, into, seen);
	});
}

/** Whether something core can't read on the element may read a variable: an unknown, or a value it can't read. */
function mayReadUnseen(context: Context, element: Id): boolean {
	const { model } = context;
	if (context.unknowns.has(element)) return true;
	return (model.elements[element]?.blocks ?? []).some((id) =>
		(model.blocks[id]?.declarations ?? []).some(
			(declaration) => model.declarations[declaration]?.valueUnread,
		),
	);
}

/** A private taken with `inherit`: some owner of the element, in its component, must declare it. */
function checkInherited(context: Context, variable: Variable, write: Declaration): void {
	const { model, settings, report, ownership } = context;
	const element = model.elements[variable.element];
	const component = ownership.component(element);
	const root = component?.root;
	const owners = ownership.owners(variable.element);
	if (!element || root === undefined || owners.length === 0) return;
	if (owners.some((owner) => ownership.variable(owner, variable.name) || mayDeclare(context, owner))) return;
	if (component && rootUnseen(context, component)) return;
	const owner = ownership.owner(variable.element, variable.name, "private") ?? root;
	report(write, variable.name, {
		message: "inheritUndeclared",
		args: [variable.name, nameOf(model, settings, variable.element), nameOf(model, settings, owner)],
		at: { node: write.node, part: "value" },
	});
}

/**
 * Whether a part reads a variable named for a part: any part or slot, a pseudo-element of either, or content under
 * a part, or the element the variable is named for, reading the value it supplies or taking it with `inherit`. A
 * private also counts when the root reads it into a part variable that a part reads.
 */
function readByPart(context: Context, variable: Variable, depth = 0): boolean {
	const { model, ownership } = context;
	const named = new Set(variable.namedFor);
	const counts = (reader: Id): boolean =>
		ownership.chain(reader).some((id) => {
			const kind = model.elements[id]?.kind;
			return named.has(id) || kind === "part" || kind === "slot";
		});
	for (const consumer of ownership.consumers(variable)) {
		if (counts(consumer.element)) return true;
		if (depth > 0 || variable.role !== "private" || consumer.element !== variable.element) continue;
		// The root reads the private into a part variable of its own: `--p-icon-color: var(--_icon-color)`.
		const read = consumer.read === undefined ? undefined : model.reads[consumer.read];
		const into = read?.declaration === undefined ? undefined : model.declarations[read.declaration];
		if (into?.role !== "part") continue;
		const target = ownership.variable(variable.element, into.property);
		if (target && readByPart(context, target, depth + 1)) return true;
	}
	return false;
}

/**
 * Whether what a framework's escape selects reads the variable in the component's own rules: a slot placed through
 * `& > :global([data-slot="action"])` or `:slotted()`. Core reads the escaped element as foreign, so it's no part of
 * the component's, but the root block still feeds it.
 */
function readThroughEscape(context: Context, variable: Variable): boolean {
	const { model, ownership } = context;
	const component = ownership.component(model.elements[variable.element]);
	const rootKey = component === undefined ? undefined : model.elements[component.root]?.key;
	if (rootKey === undefined) return false;
	return model.reads.some((read) => {
		if (read.name !== variable.name || model.elements[read.element]?.kind !== "foreign") return false;
		// Read from the root block: inside the scope, the limit leaves the slotted component out.
		const block = model.blocks[read.block];
		const root = block?.path[0];
		return block?.reach !== "scope" && root?.names === "root" && root.text === rootKey;
	});
}

/** Foreign and utility elements are no component's: the rules skip them. */
function skipped(element: Element): boolean {
	return element.kind === "foreign" || element.kind === "utility";
}

/**
 * Where each element's unknowns sit, gathered once. An unknown in a block with no variant, state or query, or in a
 * block of unknown kind, may write a default; one under a variant, state or query may only change a value there. One
 * whose block can't be found may do either.
 */
function unknownsByElement(model: Model): Map<Id, Unknowns> {
	const unknowns = new Map<Id, Unknowns>();
	for (const unknown of model.unknowns) {
		const parent = unknown.node.parent;
		for (const id of unknown.elements) {
			const blocks = (model.elements[id]?.blocks ?? [])
				.map((block) => model.blocks[block])
				.filter((block) => block !== undefined && block.node === parent);
			const mayDeclare =
				blocks.length === 0 ||
				blocks.some(
					(block) => block?.kind === "own" || block?.kind === "supports" || block?.kind === "unknown",
				);
			unknowns.set(id, { mayDeclare: (unknowns.get(id)?.mayDeclare ?? false) || mayDeclare });
		}
	}
	return unknowns;
}

function mayDeclare(context: Context, element: Id): boolean {
	return context.unknowns.get(element)?.mayDeclare ?? false;
}

function componentHasUnknown(context: Context, element: Element): boolean {
	const elements = context.ownership.component(element)?.elements ?? [element.id];
	return elements.some((id) => context.unknowns.has(id));
}

/**
 * Whether the component's root block may be in the file but not where the model shows it: in another sheet of the file
 * (a Vue file's plain `<style>` beside its `<style scoped>`), or perhaps in syntax core can't read outside any block. What
 * the root declares can't be checked here. A root block in another file is no excuse: parts are styled only in the
 * file that holds it, and `parts-in-scope` reports a scope without it.
 */
function rootUnseen(context: Context, component: Component): boolean {
	if (rootBlockInOtherSheet(context.model, component)) return true;
	return !component.hasRootBlock && context.unknownOutsideBlocks;
}

/**
 * Whether the elements a variable is for are styled where the model shows them. Parts are styled only in the file
 * that holds the root block, so they are, unless another sheet of the file styles the component, or syntax core can't read
 * outside any block may. A variable named only for the root's own pseudo-elements is always in view: the root block
 * styles them.
 */
function partsInView(context: Context, element: Element, variable: Variable): boolean {
	const { model, ownership } = context;
	const component = ownership.component(element);
	if (!component) return true;
	if (styledInOtherSheet(model, component)) return false;
	if (component.scopes.length > 0) return true;
	const forOwnPseudoElements =
		variable.namedFor.length > 0 &&
		variable.namedFor.every((id) => {
			const named = model.elements[id];
			return named?.kind === "pseudo-element" && named.host === variable.element;
		});
	if (forOwnPseudoElements) return true;
	return !context.unknownOutsideBlocks;
}

/** Where a change is written: the block's conditions, else its queries. */
function whereOf(block: Block | undefined): string {
	if (!block) return "";
	if (block.conditions.length > 0) return block.conditions.map((condition) => condition.text).join("");
	if (block.queries.length > 0)
		return block.queries.map((query) => `@${query.name} ${query.params}`).join(" ");
	return block.selector;
}
