// What one file says, as plain JSON: names and places, with no PostCSS node and no object from core. A file's facts
// depend only on its text and the settings, so they can be kept, compared, sent to a worker or printed.
import {
	type Condition,
	type Id,
	type Identity,
	type Model,
	type Position,
	readsOf,
	roleOf,
	writtenRange,
} from "@statefulcss/core";
import type { AtRule, Declaration, Node } from "postcss";
import parser from "postcss-selector-parser";

/** Where something is written. Lines and columns count from 1, as editors show them. */
export interface Location {
	/** From the project's folder, with `/` between folders. */
	readonly file: string;
	readonly line: number;
	readonly column: number;
	readonly endLine: number;
	readonly endColumn: number;
}

/** Why a file wasn't read: no parser for its extension, the parser's message, or why it couldn't be opened. */
export interface NotRead {
	readonly reason: "no-parser" | "syntax-error" | "unreadable";
	readonly detail: string;
	readonly at: Location | undefined;
}

export interface FileFacts {
	readonly path: string;
	/** A hash of the file's text. The same hash means the same facts. */
	readonly hash: string;
	/** Undefined when the file was read. */
	readonly notRead: NotRead | undefined;
	readonly components: readonly ComponentFacts[];
	/** Every container name it declares, with `container-name` or `container`, in the file's order. */
	readonly containers: readonly ContainerFacts[];
	/** Every `--t-*` a global element declares (`:root`, a theme scope), in the file's order. Names only. */
	readonly tokens: readonly TokenFacts[];
	/** A `--q-*` written on a global element (`html`, `:root`). Same shape as a component's. */
	readonly globalQueryVariables: readonly QueryVariableFacts[];
	/** Syntax core couldn't read. */
	readonly unknowns: readonly {
		readonly reason: string;
		readonly detail: string | undefined;
		readonly at: Location;
	}[];
}

/**
 * What the build does to a component's root selector.
 * `none`: it ships as written (a `.css` file, Vue's plain `<style>`, Astro's `is:global`, an attribute root in a CSS
 * Module). `scoped`: the build adds the file's own scope to it (Astro's `<style>`, Vue's `<style scoped>`, Svelte's
 * `<style>`). `hashed`: the build renames it (a class root in a CSS Module).
 */
export type Isolation = "none" | "scoped" | "hashed";

/** The root selector as written: `[data-component="card"]` or `.card`. */
export type RootIdentity =
	| { readonly kind: "attribute"; readonly value: string }
	| { readonly kind: "class"; readonly className: string };

/** A rule that styles the component's root itself, with the root as that rule writes it. */
export interface RootBlock {
	readonly identity: RootIdentity;
	/** What the build does to this rule's root selector, from its sheet and its form. */
	readonly isolation: Isolation;
	/** An `@component` doc comment is written right before this rule: it names a class as a component. */
	readonly tagged: boolean;
	readonly at: Location;
}

/** One container name, where it's declared. */
export interface ContainerFacts {
	readonly name: string;
	/** `inline-size`, `size`; undefined when the file doesn't say, or says it through a variable. */
	readonly type: string | undefined;
	/** The component that declares it, if one does, and on which element. */
	readonly component: string | undefined;
	readonly on: ElementRef | undefined;
	/** The declaration. */
	readonly at: Location;
}

/** One `--t-*` declaration. A token's value depends on the theme, so only its name is kept. */
export interface TokenFacts {
	readonly name: string;
	/** The theme scope's name: `espresso` in `[data-theme="espresso"]`. Undefined elsewhere (`:root`, `html`). */
	readonly theme: string | undefined;
	/** The declaration. */
	readonly at: Location;
}

/** One component, as one file writes it. Two components in one file with the same name are one. */
export interface ComponentFacts {
	/** What its component variables start with: the `@component` tag, else the attribute's value, else the class in kebab-case. */
	readonly name: string;
	readonly nameFrom: "tag" | "attribute" | "class";
	readonly identity: RootIdentity;
	/** The least isolated of its root blocks: one that ships as written is enough for its styles to meet others. */
	readonly isolation: Isolation;
	/**
	 * Every rule in the file that styles the root itself, in the file's order. A rule that only names the root on its
	 * way to a part (`[data-component="card"] [data-part="title"]`, `[data-component="card"]::before`) isn't one. Empty
	 * when the file only styles a component whose root block is elsewhere.
	 */
	readonly rootBlocks: readonly RootBlock[];
	readonly scopes: readonly { readonly rootKind: "class" | "attribute"; readonly at: Location }[];
	/** The doc comment right before its first root block or scope, if it has one. */
	readonly doc: DocFacts | undefined;
	/** Every attribute its selectors ask about, on each element, in the order first asked. */
	readonly attributes: readonly AttributeFacts[];
	/** Pseudo-class states: `:hover` on the root, `:disabled` on the input part. */
	readonly pseudoStates: readonly PseudoStateFacts[];
	/** Every part its selectors name, in the order first named. */
	readonly parts: readonly PartFacts[];
	/**
	 * Every slot its selectors reach, in the order first reached: a slot on the way to an element. A slot named only
	 * inside a selector function, as in `:has(> [data-slot="tool"])`, isn't listed.
	 */
	readonly slots: readonly SlotFacts[];
	/** Every `--c-*` it reads. */
	readonly componentVariables: readonly ComponentVariableRead[];
	/** Every `--c-*` it writes, for a component placed inside it. */
	readonly componentVariableWrites: readonly ComponentVariableWrite[];
	/** The `--q-*` it writes. */
	readonly queryVariables: readonly QueryVariableFacts[];
	/** The `--q-*` it asks about with `@container style()`. */
	readonly styleQueries: readonly StyleQueryFacts[];
	/** Its elements that hold syntax core couldn't read (an `@include`, interpolation). What they declare isn't fully known. */
	readonly incomplete: readonly ElementRef[];
}

/** A component's doc comment: its first line, then its tags. */
export interface DocFacts {
	readonly title: string | undefined;
	/** `@description`. */
	readonly description: string | undefined;
	/** `@queries`: the query variables another component sets for this one. */
	readonly queries: readonly string[];
	/** `@sets`: library variables it writes. */
	readonly sets: readonly string[];
	/** `@reads`: values a library or script provides. */
	readonly reads: readonly string[];
	/** Every tag, as written, without the `@`; unknown ones included. */
	readonly tags: readonly { readonly name: string; readonly value: string }[];
	/** The whole comment. */
	readonly at: Location;
	/** Set when it sits above a class root with no `@component` tag. */
	readonly untaggedClass?: true;
}

/** One attribute a component's selectors ask about, on one element. */
export interface AttributeFacts {
	readonly on: ElementRef;
	/** `data-size`. */
	readonly name: string;
	/** As the settings name it: a variant attribute or a state attribute. */
	readonly kind: "variant" | "state";
	/** Written without a value somewhere: `[data-loading]`. */
	readonly presence: boolean;
	/** Every value a selector names with `=`, inside `:not()` and `:is()` too, in the order first named. */
	readonly values: readonly string[];
	/** Some selector uses another operator (`^=`, `*=`, `~=`), so `values` isn't the whole list. */
	readonly open: boolean;
	/** Every place it's written. */
	readonly at: readonly Location[];
}

/** One pseudo-class state on one element: `:hover`, or a whole `:has(…)`. */
export interface PseudoStateFacts {
	readonly on: ElementRef;
	/** Normalized, as core writes it: `:hover`, `:has(> [data-part="input"]:checked)`. */
	readonly text: string;
	/** Core's state group: `interaction`, `semantic`, `blocking`, `context` or `visited`. */
	readonly group: string;
	readonly at: readonly Location[];
}

/** One part a component's selectors name. */
export interface PartFacts {
	readonly name: string;
	/** False when the part is only named inside `:has()`: the component asks about it but never styles it. */
	readonly styled: boolean;
	/** Every place a selector names it: the whole attribute, `[data-part="title"]`. */
	readonly at: readonly Location[];
}

/** One slot a component's selectors name. */
export interface SlotFacts {
	readonly name: string;
	/** Every place a selector names it: the whole attribute, `[data-slot="action"]`. */
	readonly at: readonly Location[];
}

/** Which element of a component something is about. */
export type ElementRef =
	| { readonly kind: "root" }
	| { readonly kind: "part"; readonly name: string }
	| { readonly kind: "slot"; readonly name: string }
	/** A pseudo-element or content. `key` is core's key for people: `[data-part="tab"]::after`. */
	| { readonly kind: "other"; readonly key: string };

export interface ComponentVariableRead {
	/** `--c-button-padding-inline`. */
	readonly name: string;
	readonly on: ElementRef;
	/** The property or variable whose value reads it: `--s-padding-inline`. */
	readonly property: string;
	/** The fallback's text, as written: `var(--t-space-2)` in `var(--c-card-gap, var(--t-space-2))`. Undefined with none. */
	readonly fallback: string | undefined;
	/** The declaration that reads it. */
	readonly at: Location;
	/** Set when it's reached only through a class root with no `@component` tag. */
	readonly untaggedClass?: true;
}

export interface ComponentVariableWrite {
	readonly name: string;
	readonly on: ElementRef;
	readonly value: string;
	/** The declaration. */
	readonly at: Location;
	/** Set when it's reached only through a class root with no `@component` tag. */
	readonly untaggedClass?: true;
}

/** One `--q-*` on one element. */
export interface QueryVariableFacts {
	/** `--q-page-columns-outline`. */
	readonly name: string;
	/** The root, as a rule. */
	readonly on: ElementRef;
	/** Every declaration of it, in the file's order. */
	readonly writes: readonly QueryWrite[];
}

export interface QueryWrite {
	readonly value: QueryValue;
	/** What must hold for this write to apply, all of them together: the at-rules around it, then its selector's conditions. Empty for the default. */
	readonly when: readonly Cause[];
	/** The declaration. */
	readonly at: Location;
	/** Set when it's reached only through a class root with no `@component` tag. */
	readonly untaggedClass?: true;
}

export type QueryValue =
	/** A plain word: `visible`, `true`. */
	| { readonly kind: "literal"; readonly text: string }
	/**
	 * `var(--_medium-outline)` and nothing else. `values` lists every value that private can have where it's read,
	 * each with its own causes. A private that reads another private the same way is followed too.
	 */
	| {
			readonly kind: "private";
			readonly name: string;
			/** A value that isn't a plain word is `unread`: a token, a function, a private no one writes. */
			readonly values: readonly {
				readonly kind: "literal" | "unread";
				readonly text: string;
				readonly when: readonly Cause[];
			}[];
	  }
	/** Anything else: a token, `calc()`, a fallback, a preprocessor's syntax. The value isn't known, and nothing guesses it. */
	| { readonly kind: "unread"; readonly text: string };

/** One thing a write waits for. Each kind is something JavaScript can watch, or says that it can't. */
export type Cause =
	/** `@media (width >= 54rem)`. Watch with `matchMedia`. */
	| { readonly kind: "media"; readonly params: string }
	/** `@container page-columns (inline-size >= 54rem)`. Watch the size of the nearest container with that name. */
	| { readonly kind: "container"; readonly name: string | undefined; readonly params: string }
	/** `@container style(--q-other: x)`. It follows another query variable. */
	| {
			readonly kind: "style-query";
			readonly name: string;
			readonly value: string | undefined;
			readonly negated: boolean;
			/** The container it asks, when the query names one: the nearest with that name, not the nearest of all. */
			readonly container: string | undefined;
	  }
	/** A condition in the selector: `[data-sidebar]`, `:not(:disabled)`, `:has(…)`. */
	| {
			readonly kind: "selector";
			/** The element it's written on; `context` for what comes before the root. */
			readonly on: ElementRef | "context";
			/** Normalized, as core writes it. */
			readonly text: string;
			/** Every attribute it reads, inside `:not()`, `:is()` and `:has()` too. These can be watched. */
			readonly attributes: readonly string[];
			/** `:hover`, `:disabled`. No observer exists for these. */
			readonly pseudoClasses: readonly string[];
			/** It looks at descendants, so watching it needs the subtree. */
			readonly has: boolean;
	  }
	/** `@supports`. It never changes while the page runs. */
	| { readonly kind: "supports"; readonly params: string }
	| { readonly kind: "starting-style" }
	/** A condition core couldn't classify, or an `@container` whose `or` makes it no single cause. */
	| { readonly kind: "unknown"; readonly text: string };

export interface StyleQueryFacts {
	readonly name: string;
	/** Undefined when the query asks only whether it's set: `style(--q-open)`. */
	readonly value: string | undefined;
	/** The element whose block the query is around. */
	readonly by: ElementRef;
	/** The `@container` rule's condition. */
	readonly at: Location;
	/** Set when it's reached only through a class root with no `@component` tag. */
	readonly untaggedClass?: true;
}

/** The facts of a file that couldn't be read. */
export function unreadFacts(path: string, hash: string, notRead: NotRead): FileFacts {
	return {
		path,
		hash,
		notRead,
		components: [],
		containers: [],
		tokens: [],
		globalQueryVariables: [],
		unknowns: [],
	};
}

/**
 * Copies what the graph needs out of one file's model. `text` is the file's text, which places count in. `embedded`
 * says the stylesheets sit in a document (`.astro`, `.vue`, `.svelte`, `.html`), whose offsets count a byte order
 * mark; PostCSS leaves it out of a stylesheet's own.
 */
export function factsOf(model: Model, path: string, hash: string, text: string, embedded = false): FileFacts {
	const locate = locator(path, text, embedded);
	const byName = new Map<
		string,
		Mutable<Omit<ComponentFacts, keyof VariableFacts | keyof StateFacts | "parts" | "slots">>
	>();

	const unnamed = (one: { identity: { kind: string }; nameFrom: string }) =>
		model.settings.componentRoot === "attribute" && one.identity.kind === "class" && one.nameFrom !== "tag";
	for (const component of model.components) {
		const kind = model.sheets[component.sheet]?.kind;
		const isolationOf = (identity: Identity): Isolation =>
			kind === "scoped" ? "scoped" : kind === "module" && identity.kind === "class" ? "hashed" : "none";
		const rootBlocks = component.rootBlocks
			.filter((identity) => rootIsSubject(identity.at))
			.map((identity) => ({
				identity: identityOf(identity),
				isolation: isolationOf(identity),
				// A tag anywhere on the class (a rule or a scope) names it in every rule of the file.
				tagged:
					taggedRule(model, identity.at.node, component) ||
					(identity.kind === "class" && classTagged(model, component)),
				at: locate.position(identity.at),
			}));
		const scopes = component.scopes.flatMap((id) => {
			const scope = model.scopes[id];
			if (!scope?.rootKind) return [];
			return [
				{
					rootKind: scope.rootKind,
					at: locate.position({ node: scope.node, index: 0, endIndex: scope.node.params.length }),
				},
			];
		});
		// Core joins an untagged `.card` and `[data-component="card"]` into one component named by the class. Under
		// attribute roots the class names nothing: the attribute root gives the identity and the doc above it.
		const attributeRoot = unnamed(component)
			? component.rootBlocks.find((identity) => identity.kind === "attribute")
			: undefined;
		const identity = attributeRoot ?? component.identity;
		const nameFrom = attributeRoot ? "attribute" : component.nameFrom;
		const doc = docOf(model, component, locate, attributeRoot?.at.node);
		const facts = byName.get(component.name);
		if (facts) {
			facts.rootBlocks = [...facts.rootBlocks, ...rootBlocks];
			facts.scopes = [...facts.scopes, ...scopes];
			// Under attribute roots, an untagged `.card` beside `[data-component="card"]` names no component: the
			// one that does gives the identity and the doc, whichever comes first in the file.
			if (unnamed(facts) && !unnamed({ identity, nameFrom })) {
				facts.identity = identityOf(identity);
				facts.nameFrom = nameFrom;
				facts.isolation = isolationOf(identity);
				facts.doc = doc ?? (facts.doc?.untaggedClass ? undefined : facts.doc);
			} else if (!facts.doc || (facts.doc.untaggedClass && doc && !doc.untaggedClass)) facts.doc = doc;
			continue;
		}
		byName.set(component.name, {
			name: component.name,
			nameFrom,
			identity: identityOf(identity),
			isolation: isolationOf(identity),
			rootBlocks,
			scopes,
			doc,
		});
	}
	const variables = variableFactsOf(model, locate);
	const states = stateFactsOf(model, locate);
	const named = partsAndSlotsOf(model, locate);

	const components = [...byName.values()].map((facts) => {
		const rootBlocks = [...facts.rootBlocks].sort((a, b) => byPlace(a.at, b.at));
		return {
			...facts,
			// With root blocks, the least isolated of them; with none, how the file's own sheet would ship it.
			isolation: rootBlocks.reduce<Isolation>(
				(least, block) => leastIsolated(least, block.isolation),
				rootBlocks[0]?.isolation ?? facts.isolation,
			),
			rootBlocks,
			scopes: [...facts.scopes].sort((a, b) => byPlace(a.at, b.at)),
			...(variables.byComponent.get(facts.name) ?? noVariables()),
			...(states.get(facts.name) ?? { attributes: [], pseudoStates: [] }),
			...(named.get(facts.name) ?? { parts: [], slots: [] }),
		};
	});
	const unknowns = [
		...model.unknowns.map((unknown) => ({
			reason: unknown.reason,
			detail: unknown.detail,
			at: locate.node(unknown.node),
		})),
		...variables.unknowns,
	].sort((a, b) => byPlace(a.at, b.at));
	return {
		path,
		hash,
		notRead: undefined,
		components,
		containers: containersOf(model, locate),
		tokens: tokensOf(model, locate),
		globalQueryVariables: variables.globalQueryVariables,
		unknowns,
	};
}

/**
 * The doc comment core gives a component. Under attribute roots, a comment above a class root that its `@component`
 * doesn't name names no component, so it's marked, as that class's variables are. What counts is the rule or scope
 * right after the comment, not the component's other blocks.
 */
function docOf(
	model: Model,
	component: Model["components"][number],
	locate: ReturnType<typeof locator>,
	above?: Position["node"],
): DocFacts | undefined {
	// With a rule given, the doc comment right before it, ordinary comments skipped; else core's for the component.
	const comment =
		above !== undefined
			? model.docComments.find((one) => {
					let next = one.node.next();
					while (next?.type === "comment") next = next.next();
					return one.component === component.id && next === above;
				})
			: component.docComment === undefined
				? undefined
				: model.docComments[component.docComment];
	if (!comment) return undefined;
	return {
		title: comment.title,
		description: comment.tags.find((tag) => tag.name === "description")?.value,
		queries: comment.queries,
		sets: comment.sets,
		reads: comment.reads,
		tags: comment.tags.map((tag) => ({ name: tag.name, value: tag.value })),
		at: locate.node(comment.node),
		...(aboveUntaggedClass(model, component, comment) ? { untaggedClass: true as const } : {}),
	};
}

function aboveUntaggedClass(
	model: Model,
	component: Model["components"][number],
	comment: Model["docComments"][number],
): boolean {
	if (comment.componentName === component.name) return false;
	let next = comment.node.next();
	while (next?.type === "comment") next = next.next();
	const scope = model.scopes.find((one) => one.node === next);
	if (scope) return scope.rootKind === "class";
	const roots = component.rootBlocks.filter((identity) => identity.at.node === next);
	return roots.length > 0 && roots.every((identity) => identity.kind === "class");
}

type StateFacts = Pick<ComponentFacts, "attributes" | "pseudoStates">;

/**
 * The attributes and pseudo-class states each component's selectors ask about, by its name. A condition is the
 * element's it's written on: the subject, a pseudo-element's host, the root or a part on the way. What comes before
 * the root asks about another element and is left out. A `:has()` is a state of the element it's written on, read
 * whole: what it asks of descendants isn't theirs. Under attribute roots, a selector reached only through an untagged
 * class root is no component's, so it's left out too.
 */
function stateFactsOf(model: Model, locate: ReturnType<typeof locator>): Map<string, StateFacts> {
	type Attribute = Mutable<AttributeFacts> & { values: string[]; at: Location[] };
	type State = Mutable<PseudoStateFacts> & { at: Location[] };
	const byComponent = new Map<string, { attributes: Map<string, Attribute>; states: Map<string, State> }>();
	/** Adds a place to an entry once: a selector list makes one block for each selector, with the same conditions. */
	const add = <T extends { at: Location[] }>(
		map: Map<string, T>,
		key: string,
		make: () => T,
		at: Location,
	): T => {
		let entry = map.get(key);
		if (!entry) map.set(key, (entry = make()));
		if (!entry.at.some((one) => one.line === at.line && one.column === at.column)) entry.at.push(at);
		return entry;
	};

	for (const block of model.blocks) {
		// What `:global()` selects is no one's, but what the selector asks on the way to it is the component's.
		const found = ownerOf(model, block.element);
		const foreign = found === undefined && model.elements[block.element]?.kind === "foreign";
		const via = foreign ? rootStepOwner(model, block) : undefined;
		const viaName = via === undefined ? undefined : model.components[via]?.name;
		const owner: Owner | undefined =
			found ??
			(via !== undefined && viaName !== undefined
				? { kind: "component", component: via, name: viaName, on: { kind: "other", key: "" } }
				: undefined);
		if (owner?.kind !== "component") continue;
		if (model.settings.componentRoot === "attribute" && throughUntaggedClass(model, block, owner.component))
			continue;
		let facts = byComponent.get(owner.name);
		if (!facts) byComponent.set(owner.name, (facts = { attributes: new Map(), states: new Map() }));
		const { attributes, states } = facts;

		const addState = (condition: Condition, on: ElementRef, at: Location) =>
			add(
				states,
				`${JSON.stringify(on)} ${condition.text}`,
				() => ({ on, text: condition.text, group: condition.group ?? "interaction", at: [] }),
				at,
			);
		const visit = (condition: Condition, on: ElementRef): void => {
			const at = locate.position(condition.at);
			// A `:has()` with a list is one condition with a `:has()` for each selector inside: it's still one state.
			if (condition.has || /^:has\(/i.test(condition.text)) {
				if (condition.kind === "state") addState(condition, on, at);
				return;
			}
			if (condition.inner.length > 0) {
				for (const inner of condition.inner) visit(inner, on);
				return;
			}
			const { attribute, kind } = condition;
			if (attribute && (kind === "variant" || kind === "state")) {
				const entry = add(
					attributes,
					`${JSON.stringify(on)} ${attribute.name}`,
					() => ({ on, name: attribute.name, kind, presence: false, values: [], open: false, at: [] }),
					at,
				);
				// Core reads `[data-x]` as a state where `[data-x="a"]` is a variant: one use as a state makes it one.
				if (kind === "state") entry.kind = "state";
				if (attribute.operator === undefined) entry.presence = true;
				else if (attribute.operator === "=" && attribute.value !== undefined) {
					if (!entry.values.includes(attribute.value)) entry.values.push(attribute.value);
				} else entry.open = true;
				return;
			}
			if (!attribute && kind === "state") addState(condition, on, at);
		};

		for (const condition of block.conditions) {
			if (foreign && (condition.on === "subject" || condition.on === "host")) continue;
			const on = conditionElement(model, block, condition, owner);
			if (on) visit(condition, on);
		}
	}

	const result = new Map<string, StateFacts>();
	const first = (entry: { at: readonly Location[] }) => entry.at[0] ?? noPlace;
	for (const [name, { attributes, states }] of byComponent) {
		result.set(name, {
			attributes: [...attributes.values()].sort((a, b) => byPlace(first(a), first(b))),
			pseudoStates: [...states.values()].sort((a, b) => byPlace(first(a), first(b))),
		});
	}
	return result;
}

/**
 * The parts and slots each component's selectors name, by its name. A part comes from core's part references: every
 * place a selector names it, a `:has()` included. A slot comes from the slot steps of the component's blocks. Under
 * attribute roots, a name reached only through an untagged class root is no component's.
 */
function partsAndSlotsOf(
	model: Model,
	locate: ReturnType<typeof locator>,
): Map<string, Pick<ComponentFacts, "parts" | "slots">> {
	type Named = { name: string; styled: boolean; at: Location[] };
	const byComponent = new Map<string, { parts: Map<string, Named>; slots: Map<string, Named> }>();
	const of = (name: string) => {
		let facts = byComponent.get(name);
		if (!facts) byComponent.set(name, (facts = { parts: new Map(), slots: new Map() }));
		return facts;
	};
	const add = (map: Map<string, Named>, name: string, styled: boolean, at: Location) => {
		let entry = map.get(name);
		if (!entry) map.set(name, (entry = { name, styled: false, at: [] }));
		if (styled) entry.styled = true;
		if (!entry.at.some((one) => one.line === at.line && one.column === at.column)) entry.at.push(at);
	};
	const untagged = (block: Model["blocks"][number], component: Id) =>
		model.settings.componentRoot === "attribute" && throughUntaggedClass(model, block, component);

	for (const reference of model.partReferences) {
		if (reference.name === undefined || reference.component === undefined) continue;
		const owner = model.components[reference.component];
		if (!owner) continue;
		const blocks = reference.blocks.flatMap((id) => model.blocks[id] ?? []);
		if (blocks.length > 0 && blocks.every((block) => untagged(block, owner.id))) continue;
		add(of(owner.name).parts, reference.name, !reference.inHas, locate.position(reference.at));
	}

	for (const block of model.blocks) {
		const owner = ownerOf(model, block.element);
		// What `:global()` selects is no one's, but the parts and slots on the way to it are the component's: core
		// keeps them in the path, from the root block's root.
		const foreign = owner === undefined && model.elements[block.element]?.kind === "foreign";
		const component =
			owner?.kind === "component" ? owner.component : foreign ? rootStepOwner(model, block) : undefined;
		const name = component === undefined ? undefined : model.components[component]?.name;
		if (component === undefined || name === undefined || untagged(block, component)) continue;
		for (const step of block.path) {
			// A scoped style reaches a slot through its framework's escape: `:global([data-slot="sidebar"])`.
			const escaped =
				foreign && step.names === "other" ? escapedSlot(step.text, model.settings.slotAttribute) : undefined;
			if (escaped !== undefined) add(of(name).slots, escaped, true, locate.position(step.at));
			if (step.name === undefined) continue;
			if (step.names === "slot") add(of(name).slots, step.name, true, locate.position(step.at));
			else if (step.names === "part" && foreign)
				add(of(name).parts, step.name, true, locate.position(step.at));
		}
	}

	const result = new Map<string, Pick<ComponentFacts, "parts" | "slots">>();
	const first = (entry: Named) => entry.at[0] ?? noPlace;
	for (const [name, { parts, slots }] of byComponent) {
		result.set(name, {
			parts: [...parts.values()].sort((a, b) => byPlace(first(a), first(b))),
			slots: [...slots.values()]
				.sort((a, b) => byPlace(first(a), first(b)))
				.map((slot) => ({ name: slot.name, at: slot.at })),
		});
	}
	return result;
}

/**
 * The slot a step names inside a framework's escape, `:global()`, `:deep()` or `:slotted()`, when the escape holds
 * only that slot's attribute: `:global([data-slot="sidebar"])` is the component's `sidebar` slot.
 */
function escapedSlot(text: string, attribute: string): string | undefined {
	let name: string | undefined;
	try {
		parser((selectors) => {
			const [compound] = selectors.nodes;
			const [escape, ...rest] = compound?.nodes ?? [];
			if (rest.length > 0 || escape?.type !== "pseudo") return;
			if (!/^:(?:global|deep|slotted)$/i.test(escape.value)) return;
			// One selector inside: `:global([data-slot="x"], .y)` reaches more than the slot.
			if (escape.nodes.length !== 1) return;
			const [inner] = escape.nodes;
			const [only, ...more] = inner?.nodes ?? [];
			if (
				more.length === 0 &&
				only?.type === "attribute" &&
				only.attribute === attribute &&
				only.operator === "="
			)
				name = only.value;
		}).processSync(text);
	} catch {
		return undefined;
	}
	return name;
}

/**
 * The component whose root an escaped element is: a scoped style writes `:global([data-color-scheme="dark"]) &` to
 * ask about the page around the component, and what it styles is still the component's root. Core reads the whole
 * selector as foreign; every block of the element must reach only the root.
 */
function escapedRoot(model: Model, id: Id): Extract<Owner, { kind: "component" }> | undefined {
	const element = model.elements[id];
	if (element?.kind !== "foreign" || element.blocks.length === 0) return undefined;
	const owners = new Set(
		element.blocks.map((blockId) => {
			const block = model.blocks[blockId];
			return block && block.path.length === 1 && block.path[0]?.names === "root"
				? rootStepOwner(model, block)
				: undefined;
		}),
	);
	const [component, ...others] = [...owners];
	const name = component === undefined ? undefined : model.components[component]?.name;
	if (component === undefined || others.length > 0 || name === undefined) return undefined;
	return { kind: "component", component, name, on: { kind: "root" } };
}

/** The component whose root block, or whose scope, writes a block's root step. */
function rootStepOwner(model: Model, block: Model["blocks"][number]): Id | undefined {
	const scope = block.scope === undefined ? undefined : model.scopes[block.scope];
	if (scope?.component !== undefined) return scope.component;
	const [root] = block.path;
	if (root?.names !== "root") return undefined;
	return model.components.find((component) =>
		component.rootBlocks.some(
			(identity) => identity.at.node === root.at.node && identity.at.index === root.at.index,
		),
	)?.id;
}

/** CSS-wide keywords and `none`: a `container-name` with one of these names no container. */
const notContainerNames = new Set([
	"none",
	"inherit",
	"initial",
	"unset",
	"revert",
	"revert-layer",
	"default",
]);

/**
 * The container names the file declares. `container: sidebar / inline-size` gives its type; `container-name` takes it
 * from the first `container-type` the file writes on the same element. A name or a type written through a variable or
 * a preprocessor isn't read: an unread name gives no container, an unread type leaves it undefined. Under attribute
 * roots, an untagged class's container is no component's, and its type is looked for only on that class.
 */
function containersOf(model: Model, locate: ReturnType<typeof locator>): ContainerFacts[] {
	const containers: ContainerFacts[] = [];
	const seen = new Set<string>();
	const plain = (value: string) => value !== "" && !value.includes("(") && !builtName.test(value);
	const untagged = (block: Model["blocks"][number]) => {
		const owner = ownerOf(model, block.element);
		return (
			owner?.kind === "component" &&
			model.settings.componentRoot === "attribute" &&
			throughUntaggedClass(model, block, owner.component)
		);
	};
	// Core makes `.card` and `[data-component="card"]` one element; an untagged class keeps its own types.
	const elementKey = (block: Model["blocks"][number]) => `${block.element} ${untagged(block)}`;
	const typeOn = new Map<string, string | undefined>();
	for (const declaration of model.declarations) {
		const block = model.blocks[declaration.block];
		if (!block || declaration.property !== "container-type") continue;
		const key = elementKey(block);
		if (typeOn.has(key)) continue;
		const type = declaration.value.trim().toLowerCase();
		typeOn.set(key, plain(type) && !cssWide.has(type) ? type : undefined);
	}
	for (const declaration of model.declarations) {
		const block = model.blocks[declaration.block];
		if (!block || (declaration.property !== "container-name" && declaration.property !== "container"))
			continue;
		// The first slash that isn't escaped: `my\\/box` is one name.
		const slash = declaration.value.search(/(?<!\\)\//);
		const names = (slash === -1 ? declaration.value : declaration.value.slice(0, slash)).trim();
		const type =
			slash === -1
				? undefined
				: declaration.value
						.slice(slash + 1)
						.trim()
						.toLowerCase();
		if (!plain(names)) continue;
		const owner = ownerOf(model, block.element);
		const named = owner?.kind === "component" && !untagged(block);
		const component = named ? owner.name : undefined;
		const on = named ? owner.on : undefined;
		const at = locate.declaration(declaration.node);
		// Names are separated by white space that isn't escaped: `my\ box` is one name.
		// CSS's white space only: a no-break space is part of a name.
		for (const name of names.split(/(?<!\\)[ \t\n\r\f]+/)) {
			if (name === "" || notContainerNames.has(name.toLowerCase())) continue;
			const key = `${declaration.written} ${block.element} ${component} ${JSON.stringify(on)} ${name}`;
			if (seen.has(key)) continue;
			seen.add(key);
			containers.push({
				name,
				type:
					declaration.property === "container"
						? type !== undefined && plain(type) && !cssWide.has(type)
							? type
							: undefined
						: typeOn.get(elementKey(block)),
				component,
				on,
				at,
			});
		}
	}
	return containers.sort((a, b) => byPlace(a.at, b.at));
}

/**
 * The `--t-*` that global elements declare. A selector list declares once for each element:
 * `[data-theme="day"], [data-theme="night"]` gives both themes, at the one declaration.
 */
function tokensOf(model: Model, locate: ReturnType<typeof locator>): TokenFacts[] {
	const tokens: TokenFacts[] = [];
	const seen = new Set<string>();
	for (const declaration of model.declarations) {
		if (declaration.role !== "token") continue;
		const id = model.blocks[declaration.block]?.element;
		const element = id === undefined ? undefined : model.elements[id];
		if (element?.kind !== "global" || seen.has(`${declaration.written} ${id}`)) continue;
		seen.add(`${declaration.written} ${id}`);
		tokens.push({
			name: declaration.property,
			theme: element.themeScope?.theme,
			at: locate.declaration(declaration.node),
		});
	}
	return tokens.sort((a, b) => byPlace(a.at, b.at));
}

/**
 * The causes a block waits for: the at-rules around it, outermost first, then what its selector asks. On a global
 * element, the element's own selector is a cause when it reads an attribute or a state: `html[data-theme]`. A
 * sibling before the element, and a block core couldn't classify, are unknown causes: what they ask isn't the
 * element's own.
 */
function causesOf(model: Model, blockId: Id, owner: Owner): Cause[] {
	const block = model.blocks[blockId];
	if (!block) return [];
	const causes: Cause[] = [];
	for (const query of block.queries) causes.push(...queryCauses(query));
	// A scope's own limit is the component boundary; any other limit depends on the page around the element.
	const scope = block.scope === undefined ? undefined : model.scopes[block.scope];
	if (scope?.limit !== undefined && !scope.limitIsComponents && !scope.limitIsGlobalComponents)
		causes.push({ kind: "unknown", text: `@scope ${scope.node.params}` });
	// What comes before the root keeps only its attributes and states as conditions: a type, a class or an id there
	// (`dialog &`, `.dark &`) is something nothing watches, so it's an unknown cause. So is an escape
	// (`:global([data-color-scheme="dark"]) &`): core reads none of it.
	const context = beforeRoot(model, block);
	const escaped = model.elements[block.element]?.kind === "foreign";
	if (context !== undefined && (escaped || namesContext(context)))
		causes.push({ kind: "unknown", text: context });
	const element = model.elements[block.element];
	if (owner.kind === "global" && element?.kind === "global") {
		const { attributes, pseudoClasses, has } = selectorParts(element.selector);
		if (attributes.length > 0 || pseudoClasses.length > 0)
			causes.push({ kind: "selector", on: owner.on, text: element.selector, attributes, pseudoClasses, has });
	}
	for (const condition of block.conditions) {
		const parts = selectorParts(condition.text);
		if (condition.kind === "unknown" || isSiblingPosition(condition) || parts.sibling) {
			causes.push({ kind: "unknown", text: condition.text });
			continue;
		}
		const on = condition.on === "context" ? "context" : conditionElement(model, block, condition, owner);
		causes.push({
			kind: "selector",
			on: on ?? "context",
			text: condition.text,
			attributes: parts.attributes,
			pseudoClasses: parts.pseudoClasses,
			has: parts.has,
		});
	}
	// Core folds a class, an id or a type on a part or a slot into its step (`[data-part="a"].extra`): the write
	// waits for it too, and nothing can say when it holds.
	// The root's step and content on the way hold what core folds in too: `a[data-component="button"]`, or
	// `.is-expanded` before a part in a scope.
	const identity = model.components[rootStepOwner(model, block) ?? -1]?.identity;
	block.path.forEach((step, index) => {
		const onTheWay = step.names === "other" && index < block.path.length - 1;
		if (
			((step.names === "part" || step.names === "slot") && namesMore(step.text)) ||
			(step.names === "root" && rootNamesMore(step.text, identity)) ||
			onTheWay
		)
			causes.push({ kind: "unknown", text: step.text });
	});
	if (block.kind === "unknown" && !causes.some((cause) => cause.kind === "unknown"))
		causes.push({ kind: "unknown", text: block.selector });
	return causes;
}

/**
 * What a block's selector writes before its component's root: `dialog` in `dialog [data-component="card"]`. The root
 * is found by parsing, so its quotes and a `:where()` around it don't matter. Undefined when nothing comes before it.
 */
function beforeRoot(model: Model, block: Model["blocks"][number]): string | undefined {
	const component = rootStepOwner(model, block);
	const owner = component === undefined ? undefined : model.components[component];
	if (!owner) return undefined;
	// Core joins a class and an attribute of one name: either may be how this selector writes the root.
	const identities = [owner.identity, ...owner.rootBlocks];
	const isRoot = (node: parser.Node): boolean =>
		identities.some((identity) =>
			identity.kind === "class"
				? node.type === "class" && node.value === identity.className
				: node.type === "attribute" &&
					node.attribute === model.settings.componentAttribute &&
					node.value === identity.value,
		);
	let before: string | undefined;
	try {
		parser((selectors) => {
			const [selector] = selectors.nodes;
			if (!selector) return;
			const index = selector.nodes.findIndex((node) => {
				let found = isRoot(node);
				if (!found && "walk" in node)
					(node as parser.Container).walk((inner) => {
						if (isRoot(inner)) found = true;
					});
				return found;
			});
			let combinator = -1;
			for (let at = index - 1; at >= 0; at--)
				if (selector.nodes[at]?.type === "combinator") {
					combinator = at;
					break;
				}
			if (combinator > 0) before = selector.nodes.slice(0, combinator).join("").trim();
		}).processSync(block.selector);
	} catch {
		return undefined;
	}
	return before || undefined;
}

/**
 * Whether what comes before the root names a type, a class or an id: core keeps only its attributes and states as
 * conditions, so nothing would watch the rest. `html` is every element's ancestor, so it asks nothing.
 */
function namesContext(text: string): boolean {
	let names = false;
	try {
		parser((selectors) => {
			selectors.walk((node) => {
				if (node.type === "class" || node.type === "id") names = true;
				if (node.type === "tag" && node.value.toLowerCase() !== "html") names = true;
			});
		}).processSync(text);
	} catch {
		return true;
	}
	return names;
}

/** Whether a root's step names a type, an id, or a class besides the root's own: `a[data-component="button"]`. */
function rootNamesMore(text: string, identity: Model["components"][number]["identity"] | undefined): boolean {
	let more = false;
	try {
		parser((selectors) => {
			selectors.walk((node) => {
				if (node.type === "tag" || node.type === "id") more = true;
				if (node.type === "class" && !(identity?.kind === "class" && node.value === identity.className))
					more = true;
			});
		}).processSync(text);
	} catch {
		return true;
	}
	return more;
}

/** Whether a part's or a slot's step names a class, an id or a type besides its attribute. */
function namesMore(text: string): boolean {
	let more = false;
	try {
		parser((selectors) => {
			selectors.walk((node) => {
				if (node.type === "class" || node.type === "id" || node.type === "tag") more = true;
			});
		}).processSync(text);
	} catch {
		return true;
	}
	return more;
}

/** Core reads a sibling before the element (`[data-part="a"] + `) as one condition: its text ends in the combinator. */
function isSiblingPosition(condition: Condition): boolean {
	return condition.attribute === undefined && condition.inner.length === 0 && /\s[+~]$/.test(condition.text);
}

/**
 * The causes an at-rule gives. An `@container` is read only when every piece of it is understood: a name, size
 * conditions joined by `and`, and style queries on custom properties, each maybe under its own `not`. Anything else
 * (`or`, a `not` around a group, `scroll-state()`, a style query on a plain property) makes it one unknown cause, so
 * nothing is guessed.
 */
function queryCauses(query: Model["blocks"][number]["queries"][number]): Cause[] {
	const params = query.params.trim();
	switch (query.name) {
		case "media":
			return [{ kind: "media", params }];
		case "supports":
			return [{ kind: "supports", params }];
		case "starting-style":
			return [{ kind: "starting-style" }];
		case "container": {
			const unknown: Cause[] = [{ kind: "unknown", text: `@container ${params}` }];
			const { name, condition } = containerName(params);
			const styles = functionsIn(condition, "style");
			if (styles === undefined || query.styleQueries.some((one) => one.optional)) return unknown;
			// Each style query core read must be one `style()` here, on a custom property; a plain one isn't read.
			if (styles.length !== query.styleQueries.length) return unknown;
			let rest = condition;
			for (const style of styles) rest = rest.replace(style, " ");
			rest = rest.replace(/\bnot\s+(?=\s*$|\s+and\b)/gi, " ");
			const words = rest
				.replace(/[()]/g, " ")
				.split(/\s+/)
				.filter((word) => word !== "");
			// `or`, a `not` around a group, or a function that isn't `style()` (`scroll-state()`, `anchored()`).
			if (/\bor\b|\bnot\b|[\w-]\s*\(/i.test(rest)) return unknown;
			// Once the style queries and `and` are out, anything left asks about the container's size.
			const size = words.some((word) => word.toLowerCase() !== "and");
			const causes: Cause[] = [];
			if (size) causes.push({ kind: "container", name, params: condition });
			for (const asked of query.styleQueries)
				causes.push({
					kind: "style-query",
					name: asked.name,
					value: asked.value,
					negated: asked.negated,
					container: name,
				});
			return causes;
		}
	}
}

/**
 * Splits `@container`'s name from its condition. The name is the first identifier, escapes included, unless it's a
 * keyword (`not`, `and`, `or`, in any case) or a function (`style(`).
 */
function containerName(params: string): { name: string | undefined; condition: string } {
	const first = /^((?:\\.|[^\s(\\])+)(\(?)/s.exec(params);
	if (!first?.[1] || first[2] === "(" || /^(?:not|and|or)$/i.test(first[1]))
		return { name: undefined, condition: params };
	return { name: first[1], condition: params.slice(first[1].length).trim() };
}

/** Every `name(…)` in a text, with balanced parentheses; undefined when one isn't closed. */
function functionsIn(text: string, name: string): string[] | undefined {
	const found: string[] = [];
	const start = new RegExp(`(?<![\\w-])${name}\\(`, "gi");
	for (const match of text.matchAll(start)) {
		let depth = 0;
		let end = -1;
		for (let index = match.index + match[0].length - 1; index < text.length; index++) {
			if (text[index] === "(") depth++;
			else if (text[index] === ")" && --depth === 0) {
				end = index + 1;
				break;
			}
		}
		if (end === -1) return undefined;
		found.push(text.slice(match.index, end));
	}
	return found;
}

/**
 * The attributes and pseudo-classes a condition's text reads, and whether it holds a `:has()`. A class or an id is
 * read through the `class` or `id` attribute. `sibling` is set when a `:has()` looks at siblings (`:has(+ …)`):
 * they're outside the subtree a watcher would follow.
 */
function selectorParts(text: string): {
	attributes: string[];
	pseudoClasses: string[];
	has: boolean;
	sibling: boolean;
} {
	const attributes = new Set<string>();
	const pseudoClasses = new Set<string>();
	let has = false;
	let sibling = false;
	try {
		parser((selectors) => {
			selectors.walk((node) => {
				if (node.type === "attribute") attributes.add(node.attribute.toLowerCase());
				if (node.type === "class") attributes.add("class");
				if (node.type === "id") attributes.add("id");
				if (node.type === "combinator" && /[+~]/.test(node.value)) {
					for (let up = node.parent?.parent; up; up = up.parent?.parent)
						if (up.type === "pseudo" && up.value.toLowerCase() === ":has") sibling = true;
				}
				if (node.type !== "pseudo") return;
				const name = node.value.toLowerCase();
				if (name === ":has") has = true;
				if (
					!isPseudoElement(name) &&
					!/^:(?:not|is|where|has|matches|-webkit-any|-moz-any|root|global)$/.test(name)
				)
					pseudoClasses.add(name);
			});
		}).processSync(text);
	} catch {
		// A condition the parser can't read reads nothing it can name.
	}
	return { attributes: [...attributes], pseudoClasses: [...pseudoClasses], has, sibling };
}

/** A plain word: no space, no function, no quotes, no preprocessor's syntax. */
const literal = /^[\w.%+-]+$/;

/** CSS's white space only: a no-break space is part of a value. A loop, so a long run of spaces costs nothing. */
function trimCss(value: string): string {
	const space = (index: number) => " \t\n\r\f".includes(value[index] ?? "x");
	let start = 0;
	let end = value.length;
	while (start < end && space(start)) start++;
	while (end > start && space(end - 1)) end--;
	return value.slice(start, end);
}

/** Keywords every property takes: their value comes from elsewhere, so they're never a known answer. */
const cssWide = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

/** A value as a type can list it: a plain word, or anything else as unread. */
function valueText(declaration: Model["declarations"][number]): {
	kind: "literal" | "unread";
	text: string;
} {
	const text = trimCss(declaration.value);
	return !declaration.valueUnread && literal.test(text) && !cssWide.has(text.toLowerCase())
		? { kind: "literal", text }
		: { kind: "unread", text };
}

/**
 * What a query variable's declaration writes. `var(--_x)` alone is a private: its values are every write of the
 * private it reaches, each with the causes of its own block, a private that reads another private followed too.
 */
function queryValueOf(model: Model, declaration: Model["declarations"][number]): QueryValue {
	const value = valueText(declaration);
	if (value.kind === "literal") return value;
	const read = privateRead(model, declaration);
	if (read)
		return {
			kind: "private",
			name: read.name,
			values: privateValues(model, read.name, read.source, new Set(), readerComponent(model, declaration)),
		};
	return value;
}

/** The component whose element a declaration is written on, an escaped root's included. */
function readerComponent(model: Model, declaration: Model["declarations"][number]): Id | undefined {
	const element = model.blocks[declaration.block]?.element;
	if (element === undefined) return undefined;
	const owner = ownerOf(model, element) ?? escapedRoot(model, element);
	return owner?.kind === "component" ? owner.component : undefined;
}

/** The read of a value that is `var(--_x)` and nothing else, no fallback. */
function privateRead(
	model: Model,
	declaration: Model["declarations"][number],
): Model["reads"][number] | undefined {
	if (declaration.valueUnread || declaration.reads.length !== 1) return undefined;
	const read = model.reads[declaration.reads[0] ?? -1];
	if (!read || read.role !== "private" || read.hasFallback || read.position !== "whole") return undefined;
	return /^var\(/i.test(trimCss(declaration.value)) ? read : undefined;
}

type PrivateValue = Extract<QueryValue, { kind: "private" }>["values"][number];

/**
 * Every value a private can have, each with the causes of the block that writes it, read against that block's own
 * element. A private that reads another private alone is followed, its causes added after the outer ones.
 *
 * What the facts can't settle is one unread value with no causes, beside the others: a private no one writes, a loop,
 * no write that always applies (the element may inherit another value), or syntax core couldn't read on the element
 * (an `@include` may write it). Under attribute roots, a write through an untagged class is no component's, so it
 * doesn't count. On a global element, the same private on every global element counts: `:root` and
 * `:root[data-theme="night"]` are the same element in the page.
 */
function privateValues(
	model: Model,
	name: string,
	source: Id | undefined,
	visiting: Set<Id>,
	reader?: Id,
): PrivateValue[] {
	const variable = source === undefined ? undefined : model.variables[source];
	const unread = (text: string): PrivateValue => ({ kind: "unread", text, when: [] });
	if (source !== undefined && visiting.has(source)) return [unread(`var(${name})`)];
	const global = variable !== undefined && model.elements[variable.element]?.kind === "global";
	const rootOf = variable === undefined ? undefined : model.elements[variable.element];
	// A component root's private is also written where a scoped style escapes to ask about the page, even when
	// the root itself writes none: then core finds no variable for the read, and the reader's component is used.
	const component = rootOf?.kind === "root" ? rootOf.component : variable === undefined ? reader : undefined;
	const escaped = model.variables.filter(
		(one) =>
			one.name === name &&
			component !== undefined &&
			escapedRoot(model, one.element)?.component === component,
	);
	const variables = global
		? model.variables.filter((one) => one.name === name && model.elements[one.element]?.kind === "global")
		: [...(variable ? [variable] : []), ...escaped];
	if (variables.length === 0) return [unread(`var(${name})`)];
	// Every variable gathered is being visited: a private that reads itself on another theme can't loop.
	if (variables.some((one) => visiting.has(one.id))) return [unread(`var(${name})`)];
	for (const one of variables) visiting.add(one.id);
	const values: PrivateValue[] = [];
	const seen = new Set<string>();
	const add = (value: PrivateValue) => {
		const key = JSON.stringify(value);
		if (seen.has(key)) return;
		seen.add(key);
		values.push(value);
	};
	for (const one of variables) {
		for (const id of one.writes) {
			const declaration = model.declarations[id];
			const block = declaration === undefined ? undefined : model.blocks[declaration.block];
			const owner =
				block === undefined
					? undefined
					: (ownerOf(model, block.element) ?? escapedRoot(model, block.element));
			if (!declaration || !block || !owner) continue;
			if (
				owner.kind === "component" &&
				model.settings.componentRoot === "attribute" &&
				throughUntaggedClass(model, block, owner.component)
			)
				continue;
			const when = causesOf(model, declaration.block, owner);
			const inner = privateRead(model, declaration);
			if (!inner) {
				add({ ...valueText(declaration), when });
				continue;
			}
			for (const value of privateValues(
				model,
				inner.name,
				inner.source,
				visiting,
				readerComponent(model, declaration),
			))
				add({ ...value, when: [...when, ...value.when] });
		}
		for (const unknown of model.unknowns)
			if (unknown.elements.includes(one.element)) add(unread(unknown.detail ?? unknown.reason));
	}
	if (!values.some((value) => value.when.length === 0)) add(unread(`var(${name})`));
	for (const one of variables) visiting.delete(one.id);
	return values;
}

const noPlace: Location = { file: "", line: 0, column: 0, endLine: 0, endColumn: 0 };

/** The element a condition is written on, or undefined for what comes before the root. */
function conditionElement(
	model: Model,
	block: Model["blocks"][number],
	condition: Condition,
	owner: Owner,
): ElementRef | undefined {
	const subject = owner.on;
	switch (condition.on) {
		case "subject":
			return subject;
		case "root":
			return { kind: "root" };
		case "host": {
			const element = model.elements[block.element];
			return element?.kind === "pseudo-element" ? ownerOf(model, element.host)?.on : subject;
		}
		case "path": {
			const step = condition.step === undefined ? undefined : block.path[condition.step];
			if (!step) return undefined;
			if (step.names === "root") return { kind: "root" };
			if ((step.names === "part" || step.names === "slot") && step.name !== undefined)
				return { kind: step.names, name: step.name };
			if (owner.kind !== "component") return { kind: "other", key: step.text };
			// Content on the way is keyed as core keys it when it's the subject: the root, then the path to it.
			const root = model.elements[model.components[owner.component]?.root ?? -1]?.key ?? "";
			const selector = block.path
				.slice(1, (condition.step ?? 0) + 1)
				.map((one) => (one.combinator === ">" ? `> ${one.text}` : one.text))
				.join(" ");
			return { kind: "other", key: `${root} ${selector}` };
		}
		default:
			return undefined;
	}
}

type VariableFacts = Pick<
	ComponentFacts,
	"componentVariables" | "componentVariableWrites" | "queryVariables" | "styleQueries" | "incomplete"
>;

function noVariables(): VariableFacts {
	return {
		componentVariables: [],
		componentVariableWrites: [],
		queryVariables: [],
		styleQueries: [],
		incomplete: [],
	};
}

/** Who an element belongs to: a component, by name, or the page itself (`html`, `:root`, `a`). */
type Owner =
	| { readonly kind: "component"; readonly component: Id; readonly name: string; readonly on: ElementRef }
	| { readonly kind: "global"; readonly on: ElementRef };

/**
 * The owner of an element. A utility class and what `:global()` or `:deep()` selects belong to no one: they're left
 * out, so nothing is reported for them.
 */
function ownerOf(model: Model, id: Id): Owner | undefined {
	const element = model.elements[id];
	if (!element) return undefined;
	const named = (component: Id, on: ElementRef): Owner | undefined => {
		const name = model.components[component]?.name;
		return name === undefined ? undefined : { kind: "component", component, name, on };
	};
	switch (element.kind) {
		case "root":
			return named(element.component, { kind: "root" });
		case "part":
		case "slot":
			return named(element.component, { kind: element.kind, name: element.name });
		case "content":
			return named(element.component, { kind: "other", key: element.key });
		case "pseudo-element": {
			const on: ElementRef = { kind: "other", key: element.key };
			if (element.component !== undefined) return named(element.component, on);
			return ownerOf(model, element.host)?.kind === "global" ? { kind: "global", on } : undefined;
		}
		case "global":
			return { kind: "global", on: { kind: "other", key: element.key } };
		default:
			return undefined;
	}
}

/**
 * Whether a block reaches its component through a class root with no `@component` tag: its own root step, or the
 * scope it sits in. Each selector of a list is its own block, so `.card:hover, [data-component="card"]:focus` keeps
 * the second and leaves out the first.
 */
function throughUntaggedClass(model: Model, block: Model["blocks"][number], component: Id): boolean {
	const owner = model.components[component];
	if (!owner) return false;
	const scope = block.scope === undefined ? undefined : model.scopes[block.scope];
	if (scope?.component === component)
		return scope.rootKind === "class" && !taggedRule(model, scope.node, owner) && !classTagged(model, owner);
	const [root] = block.path;
	return (
		root?.names === "root" &&
		root.text.startsWith(".") &&
		!taggedRule(model, root.at.node, owner) &&
		!classTagged(model, owner)
	);
}

/**
 * Whether a tag names the component's class: a doc comment with its `@component` sits right before one of the
 * rules whose root is that class. Once it does, every rule and scope of that class in the file is the component's,
 * not only the tagged one. A tag above `[data-component="card"]` doesn't name `.card`.
 */
function classTagged(model: Model, owner: Model["components"][number]): boolean {
	if (owner.identity.kind !== "class") return false;
	const { className } = owner.identity;
	return (
		owner.rootBlocks.some(
			(identity) =>
				identity.kind === "class" &&
				identity.className === className &&
				taggedRule(model, identity.at.node, owner),
		) ||
		owner.scopes.some((id) => {
			const scope = model.scopes[id];
			return scope?.rootKind === "class" && taggedRule(model, scope.node, owner);
		})
	);
}

/** A `var()` whose name a preprocessor builds, `var(--c-#{$name}-gap)`, names nothing core can read. */
const builtName = /[#$@{}]/;

/**
 * The variables each component reads and writes, by its name, and the query variables global elements write. A
 * selector list makes one declaration for each of its blocks: each written declaration counts once on an element.
 */
function variableFactsOf(
	model: Model,
	locate: ReturnType<typeof locator>,
): {
	byComponent: Map<string, VariableFacts>;
	globalQueryVariables: QueryVariableFacts[];
	unknowns: FileFacts["unknowns"];
} {
	const byComponent = new Map<string, Mutable<VariableFacts>>();
	const of = (name: string) => {
		let facts = byComponent.get(name);
		if (!facts) byComponent.set(name, (facts = noVariables()));
		return facts;
	};
	const seen = new Set<string>();
	const once = (key: string) => !seen.has(key) && Boolean(seen.add(key));
	const unknowns: Mutable<FileFacts["unknowns"][number]>[] = [];
	const markIncomplete = (owner: Owner | undefined) => {
		if (owner?.kind !== "component" || !once(`unknown ${owner.name} ${JSON.stringify(owner.on)}`)) return;
		const facts = of(owner.name);
		facts.incomplete = [...facts.incomplete, owner.on];
	};
	// Under attribute roots, a selector that reaches its component only through an untagged class names no
	// component. Each selector of a list is its own block, so it's asked per block; when two selectors give the same
	// entry, one that names the component wins: `.card, [data-component="card"] { … }` is the Card's.
	const untaggedBlock = (owner: Owner, block: Id): boolean => {
		const found = model.blocks[block];
		return (
			owner.kind === "component" && found !== undefined && throughUntaggedClass(model, found, owner.component)
		);
	};
	const reads = new Map<string, Mutable<ComponentVariableRead>>();
	const addRead = (
		key: string,
		owner: Extract<Owner, { kind: "component" }>,
		name: string,
		fallback: string | undefined,
		declaration: Model["declarations"][number],
		untagged: boolean,
	) => {
		const found = reads.get(key);
		if (found) {
			if (!untagged) delete found.untaggedClass;
			return;
		}
		const read: Mutable<ComponentVariableRead> = {
			name,
			on: owner.on,
			property: declaration.property,
			fallback,
			at: locate.declaration(declaration.node),
			...(untagged ? { untaggedClass: true as const } : {}),
		};
		reads.set(key, read);
		const facts = of(owner.name);
		facts.componentVariables = [...facts.componentVariables, read];
	};

	// A read counts once for each written declaration, element, name and fallback: `var(--c-gap) var(--c-gap, 2px)`
	// reads the name twice, with two fallbacks a reader may want to see.
	for (const read of model.reads) {
		if (read.via !== "var" || read.role !== "component" || read.declaration === undefined) continue;
		const declaration = model.declarations[read.declaration];
		const owner = ownerOf(model, read.element);
		if (!declaration || owner?.kind !== "component") continue;
		addRead(
			`${read.element} ${declaration.written} ${read.name} ${JSON.stringify(read.fallback)}`,
			owner,
			read.name,
			read.fallback,
			declaration,
			untaggedBlock(owner, read.block),
		);
	}

	// Core reads nothing from a value with a preprocessor's syntax in it. A name written whole in a `var()` is still
	// read, `var(--c-gap, #{$gap})`; a `var()` whose name is built leaves the element not fully known.
	for (const declaration of model.declarations) {
		if (!declaration.valueUnread) continue;
		const element = model.blocks[declaration.block]?.element;
		const owner = element === undefined ? undefined : ownerOf(model, element);
		if (owner?.kind !== "component") continue;
		const reads = readsOf(declaration.value);
		const named = reads.filter((read) => !builtName.test(read.name));
		for (const read of named) {
			if (roleOf(read.name) !== "component") continue;
			addRead(
				`${element} ${declaration.written} ${read.name} ${JSON.stringify(read.fallback)}`,
				owner,
				read.name,
				read.fallback,
				declaration,
				untaggedBlock(owner, declaration.block),
			);
		}
		if (named.length < (declaration.value.match(/\bvar\(/gi) ?? []).length) {
			markIncomplete(owner);
			if (once(`unread value ${declaration.written}`))
				unknowns.push({
					reason: "interpolation",
					detail: declaration.value,
					at: locate.declaration(declaration.node),
				});
		}
	}

	const globalQueryVariables: QueryVariableFacts[] = [];
	for (const variable of model.variables) {
		if (variable.role !== "component" && variable.role !== "query") continue;
		const owner =
			ownerOf(model, variable.element) ??
			(variable.role === "query" ? escapedRoot(model, variable.element) : undefined);
		if (!owner) continue;
		const declarations = variable.writes.flatMap((id) => {
			const declaration = model.declarations[id];
			return declaration && once(`write ${variable.element} ${declaration.written}`) ? [declaration] : [];
		});
		/** A written declaration is untagged only when every selector that makes it is. */
		const untaggedWritten = (written: Id) =>
			variable.writes.every((id) => {
				const one = model.declarations[id];
				return one?.written !== written || untaggedBlock(owner, one.block);
			});
		if (variable.role === "component") {
			if (owner.kind !== "component") continue;
			const facts = of(owner.name);
			facts.componentVariableWrites = [
				...facts.componentVariableWrites,
				...declarations.map((declaration) => ({
					name: variable.name,
					on: owner.on,
					value: declaration.value,
					at: locate.declaration(declaration.node),
					...(untaggedWritten(declaration.written) ? { untaggedClass: true as const } : {}),
				})),
			];
			continue;
		}
		// A selector list makes one declaration for each selector, and each may wait for something else: one write
		// for each set of causes, at the same place.
		const writes: Mutable<QueryWrite>[] = [];
		for (const declaration of declarations) {
			const byWhen = new Map<string, Mutable<QueryWrite>>();
			for (const id of variable.writes) {
				const one = model.declarations[id];
				if (one?.written !== declaration.written) continue;
				const when = causesOf(model, one.block, owner);
				const untagged = untaggedBlock(owner, one.block);
				const found = byWhen.get(JSON.stringify(when));
				if (found) {
					if (!untagged) delete found.untaggedClass;
					continue;
				}
				const write: Mutable<QueryWrite> = {
					value: queryValueOf(model, one),
					when,
					at: locate.declaration(declaration.node),
					...(untagged ? { untaggedClass: true as const } : {}),
				};
				byWhen.set(JSON.stringify(when), write);
				writes.push(write);
			}
		}
		const query = { name: variable.name, on: owner.on, writes };
		if (owner.kind === "global") globalQueryVariables.push(query);
		else {
			const facts = of(owner.name);
			// A write through an escape is on the same root as the others: one entry, its writes in the file's order.
			const same = facts.queryVariables.find(
				(one) => one.name === query.name && JSON.stringify(one.on) === JSON.stringify(query.on),
			);
			facts.queryVariables = same
				? facts.queryVariables.map((one) =>
						one === same
							? { ...one, writes: [...one.writes, ...writes].sort((a, b) => byPlace(a.at, b.at)) }
							: one,
					)
				: [...facts.queryVariables, query];
		}
	}

	const styleQueries = new Map<string, Mutable<StyleQueryFacts>>();
	for (const read of model.reads) {
		if (read.via !== "style-query" || read.role !== "query") continue;
		const owner = ownerOf(model, read.element);
		const block = model.blocks[read.block];
		if (owner?.kind !== "component" || !block) continue;
		for (const query of block.queries) {
			for (const asked of query.styleQueries) {
				if (asked.name !== read.name) continue;
				const at = locate.position({ node: query.node, index: 0, endIndex: query.node.params.length });
				const key = `${read.element} ${at.line}:${at.column} ${asked.name} ${asked.value}`;
				const untagged = untaggedBlock(owner, read.block);
				const found = styleQueries.get(key);
				if (found) {
					if (!untagged) delete found.untaggedClass;
					continue;
				}
				const one: Mutable<StyleQueryFacts> = {
					name: asked.name,
					value: asked.value,
					by: owner.on,
					at,
					...(untagged ? { untaggedClass: true as const } : {}),
				};
				styleQueries.set(key, one);
				const facts = of(owner.name);
				facts.styleQueries = [...facts.styleQueries, one];
			}
		}
	}

	for (const unknown of model.unknowns) {
		for (const id of unknown.elements) markIncomplete(ownerOf(model, id));
	}

	for (const facts of byComponent.values()) {
		facts.componentVariables = [...facts.componentVariables].sort((a, b) => byPlace(a.at, b.at));
		facts.componentVariableWrites = [...facts.componentVariableWrites].sort((a, b) => byPlace(a.at, b.at));
		facts.queryVariables = [...facts.queryVariables].sort((a, b) => byPlace(firstWrite(a), firstWrite(b)));
		facts.styleQueries = [...facts.styleQueries].sort((a, b) => byPlace(a.at, b.at));
	}
	globalQueryVariables.sort((a, b) => byPlace(firstWrite(a), firstWrite(b)));
	return { byComponent, globalQueryVariables, unknowns };
}

function firstWrite(variable: QueryVariableFacts): Location {
	return variable.writes[0]?.at ?? { file: "", line: 0, column: 0, endLine: 0, endColumn: 0 };
}

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

/**
 * Whether the root, at this place in a rule's selector, is the subject of its complex selector: nothing after it but
 * more conditions on the same element. `[data-component="card"]:hover` and `[data-component="card"][data-compact]`
 * style the root; `[data-component="card"] [data-part="title"]` and `[data-component="card"]::before` don't. A root
 * inside `:is()` or `:where()` is the subject when the `:is()` is. A rule that styles the root is a root block
 * whatever it holds, declarations or only nested rules and at-rules.
 */
function rootIsSubject(at: Position): boolean {
	if (at.node.type !== "rule") return false;
	let found: parser.Node | undefined;
	try {
		parser((selectors) => {
			selectors.walk((node) => {
				if (node.sourceIndex !== at.index) return;
				// SCSS writes a root by suffix, `&-title` inside `.card`: the `&` is where it starts.
				if (node.type === "attribute" || node.type === "class") found = node;
				else if (node.type === "nesting") found ??= node;
			});
		}).processSync(at.node.selector);
	} catch {
		return false;
	}
	let current: parser.Node | undefined = found;
	while (current) {
		const complex: parser.Container | undefined = current.parent;
		if (!complex) return false;
		const after = complex.nodes.slice(complex.index(current) + 1);
		if (
			after.some(
				(node) => node.type === "combinator" || (node.type === "pseudo" && isPseudoElement(node.value)),
			)
		) {
			return false;
		}
		const wrapper: parser.Container | undefined = complex.parent;
		if (!wrapper || wrapper.type === "root") return true;
		// Core gives a root block through `:global()` only where Svelte ships it without the file's class.
		if (
			wrapper.type !== "pseudo" ||
			!/^:(?:is|where|matches|-webkit-any|-moz-any|global)$/i.test(wrapper.value)
		)
			return false;
		current = wrapper as parser.Pseudo;
	}
	return false;
}

function isPseudoElement(value: string): boolean {
	return value.startsWith("::") || /^:(?:before|after|first-line|first-letter)$/i.test(value);
}

/**
 * Whether the doc comment right before a rule names the rule's component with its `@component` tag. Only such a tag
 * makes a class a component under attribute roots.
 */
function taggedRule(model: Model, rule: Position["node"], component: Model["components"][number]): boolean {
	if (component.nameFrom !== "tag") return false;
	// An ordinary comment between the tag and the rule is skipped, as core skips it: a `stylelint-disable` line.
	let before = rule.prev();
	while (before?.type === "comment" && !model.docComments.some((comment) => comment.node === before))
		before = before.prev();
	if (before?.type !== "comment") return false;
	const doc = model.docComments.find((comment) => comment.node === before);
	return doc?.componentName !== undefined && doc.componentName === component.name;
}

function identityOf(identity: Identity): RootIdentity {
	return identity.kind === "class"
		? { kind: "class", className: identity.className }
		: { kind: "attribute", value: identity.value };
}

const isolationOrder: readonly Isolation[] = ["none", "scoped", "hashed"];

function leastIsolated(a: Isolation, b: Isolation): Isolation {
	return isolationOrder.indexOf(a) <= isolationOrder.indexOf(b) ? a : b;
}

function byPlace(a: Location, b: Location): number {
	return a.line - b.line || a.column - b.column;
}

/** Turns PostCSS's places into lines and columns of the file. */
export function locator(path: string, text: string, embedded = false) {
	// PostCSS counts a stylesheet's offsets after a byte order mark; postcss-html counts a document's with it. An
	// editor's columns never count it.
	const bom = text.startsWith("\uFEFF");
	const body = bom && !embedded ? text.slice(1) : text;
	// A line ends at `\r\n`, `\n` or a lone `\r`, as editors count them.
	const lineStarts = [bom && embedded ? 1 : 0];
	for (const match of body.matchAll(/\r\n|\r|\n/g)) lineStarts.push(match.index + match[0].length);

	const lineAndColumn = (offset: number): { line: number; column: number } => {
		let low = 0;
		let high = lineStarts.length - 1;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if ((lineStarts[middle] ?? 0) <= offset) low = middle;
			else high = middle - 1;
		}
		return { line: low + 1, column: offset - (lineStarts[low] ?? 0) + 1 };
	};

	const fromOffsets = (start: number, end: number): Location => {
		const from = lineAndColumn(start);
		const to = lineAndColumn(end);
		return { file: path, line: from.line, column: from.column, endLine: to.line, endColumn: to.column };
	};

	const node = (written: Node): Location => {
		const start = written.source?.start;
		const end = written.source?.end;
		if (start?.offset !== undefined) {
			if (end?.offset === undefined) return fromOffsets(start.offset, start.offset);
			// A rule's or a block at-rule's end offset is its closing brace; a declaration's or a statement at-rule's
			// is already past its last character.
			const hasBlock = "nodes" in written && (written as AtRule).nodes !== undefined;
			return fromOffsets(start.offset, hasBlock ? end.offset + 1 : end.offset);
		}
		const line = start?.line ?? 1;
		const column = start?.column ?? 1;
		return {
			file: path,
			line,
			column,
			endLine: end?.line ?? line,
			endColumn: (end?.column ?? column - 1) + 1,
		};
	};

	const position = (at: Position): Location => {
		const start = at.node.source?.start?.offset;
		const range = writtenRange(at);
		// A place the file's text can't confirm is the whole node.
		return start !== undefined && range
			? fromOffsets(start + range.index, start + range.endIndex)
			: node(at.node);
	};

	/** A declaration, from its property to the end of its value, without the semicolon. */
	const declaration = (written: Declaration): Location => {
		const start = written.source?.start?.offset;
		const end = written.source?.end?.offset;
		if (start === undefined || end === undefined) return node(written);
		const semicolon = /\s*;$/.exec(body.slice(start, end));
		return fromOffsets(start, end - (semicolon?.[0].length ?? 0));
	};

	return { node, position, declaration, range: fromOffsets };
}
