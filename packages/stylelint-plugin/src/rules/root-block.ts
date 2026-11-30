// Where a component's root block is. A component's parts are styled only in the file that holds its root block, so the
// rules check a component's root and parts together. Core reads each kind of CSS in a file as one sheet: a Vue file's
// `<style scoped>` blocks are one sheet and its plain `<style>` blocks another, each with its own components, and a
// Svelte `<style>`'s `:global` CSS is a sheet beside its scoped rules. A component lives in one kind of CSS, so one
// styled in both is reported.
import { type Component, type Model, type Position, type Scope, writtenRange } from "@statefulcss/core";
import type { AtRule, Node } from "postcss";

/** Whether a sheet names the component's root outside its scope: its root block, or a rule that starts from it. */
export function rootInSheet(component: Component): boolean {
	return component.hasRootBlock || component.rootBlocks.length > 0;
}

/**
 * The components in the file's other sheets with the same root: `tabs` in the plain `<style>` and the scoped one. The
 * same root is selected the same way. A shared `@component` name alone doesn't make one: `.toolbar` is not `.tabs`.
 */
function inOtherSheets(model: Model, component: Component): Component[] {
	const key = keyOf(component);
	// A CSS Module's class is its own, whatever another sheet names.
	if (kindOf(model, component) === "module") return [];
	return model.components.filter(
		(other) => other.sheet !== component.sheet && keyOf(other) === key && kindOf(model, other) !== "module",
	);
}

function kindOf(model: Model, component: Component): string | undefined {
	return model.sheets[component.sheet]?.kind;
}

/** What a root is selected by: its class, or its attribute's value. */
function keyOf(component: Component): string {
	const { identity } = component;
	return identity.kind === "class" ? `.${identity.className}` : `[${identity.value}]`;
}

/** Whether another sheet in the file holds the component's root block. */
export function rootInOtherSheet(model: Model, component: Component): boolean {
	return !rootInSheet(component) && inOtherSheets(model, component).some(rootInSheet);
}

/** Where a component is styled in its sheet: its root blocks and its scopes, the first first. */
export type Place = { readonly at: Position | Scope; readonly line: number; readonly column: number };

export function placesOf(model: Model, component: Component): Place[] {
	const places: Place[] = [
		...component.rootBlocks.map((identity) => place(identity.at, identity.at)),
		...component.scopes.flatMap((id) => {
			const scope = model.scopes[id];
			return scope ? [place(scope, scopeRootOf(scope))] : [];
		}),
	];
	return places.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** A scope's root in its parameters, `[data-component="tabs"]` in `@scope (\n  [data-component="tabs"]\n)`. */
export function scopeRootOf(scope: Scope): Position {
	const { node, root } = scope;
	const index = root ? node.params.indexOf(root) : -1;
	return index < 0
		? { node, index: 0, endIndex: node.params.length }
		: { node, index, endIndex: index + (root?.length ?? 0) };
}

/**
 * Where the root is named: in a selector list (`.card,\n.tabs`), not where the rule starts, and past a comment
 * PostCSS left out of the selector it reads.
 */
function place(at: Position | Scope, written: Position): Place {
	const range = writtenRange(written);
	const index = range?.index ?? (written.node.type === "rule" ? written.index : 0);
	const { line, column } = written.node.positionBy({ index });
	return { at, line, column };
}

/**
 * The first place the component is styled in the file's other kind of CSS, when that comes before its own first
 * place: the scoped and the global CSS both style it, with a root block in either. Undefined when it isn't split,
 * or when this is the first half.
 */
export function splitBefore(model: Model, component: Component): Place | undefined {
	const kind = kindOf(model, component);
	if (kind !== "plain" && kind !== "scoped") return undefined;
	const others = inOtherSheets(model, component).filter((other) => kindOf(model, other) !== kind);
	if (others.length === 0 || ![component, ...others].some(rootInSheet)) return undefined;
	const own = placesOf(model, component)[0];
	const first = others
		.flatMap((other) => placesOf(model, other))
		.sort((a, b) => a.line - b.line || a.column - b.column)[0];
	if (!own || !first) return undefined;
	return first.line < own.line || (first.line === own.line && first.column < own.column) ? first : undefined;
}

/** Whether the file holds the component's root block, in any of its sheets. */
export function rootInFile(model: Model, component: Component): boolean {
	return rootInSheet(component) || rootInOtherSheet(model, component);
}

/**
 * Whether the file holds syntax core can't read outside any block: a top-level `@include`, or a rule whose selector
 * it can't read. It may write a root block, or a scope, that the model doesn't show.
 */
export function unknownOutsideBlocks(model: Model): boolean {
	return model.unknowns.some(
		(unknown) =>
			unknown.elements.length === 0 &&
			unknown.reason !== "scope-root" &&
			!writesNoRule(unknown.node) &&
			!inScope(unknown.node),
	);
}

/**
 * At-rules that write no rule where they stand: Sass's module loading and definitions, and CSS Modules' values. A mixin
 * writes its rules where it's included, and the `@include` counts.
 */
const NO_RULE = new Set(["use", "forward", "mixin", "function", "value"]);

function writesNoRule(node: Node): boolean {
	return node.type === "atrule" && NO_RULE.has((node as AtRule).name.toLowerCase());
}

/** Whether a node is an `@scope` or sits inside one, where no root block is written. */
function inScope(node: Node): boolean {
	for (let at: Node | undefined = node; at; at = at.parent as Node | undefined)
		if (at.type === "atrule" && (at as AtRule).name.toLowerCase() === "scope") return true;
	return false;
}
