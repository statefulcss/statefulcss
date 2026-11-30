// Where a component's root block is. A component's parts are styled only in the file that holds its root block, so the
// rules check a component's root and parts together. Core reads each kind of sheet in a file on its own: a Vue file's
// plain `<style>` and its `<style scoped>` are two sheets, each with its own components. The file is still one, so
// a root block in one sheet and the scope in the other are one component the rules can't check across.
import type { Component, Model } from "@statefulcss/core";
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
	return model.components.filter((other) => other.sheet !== component.sheet && keyOf(other) === key);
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

/** Whether another sheet in the file holds the root's own block, where its variables are declared. */
export function rootBlockInOtherSheet(model: Model, component: Component): boolean {
	return inOtherSheets(model, component).some((other) => other.hasRootBlock);
}

/**
 * Whether another sheet in the file styles the component at all: its parts, or its pseudo-elements and slots from a
 * rule that starts at the root. Either may read the root's variables.
 */
export function styledInOtherSheet(model: Model, component: Component): boolean {
	return inOtherSheets(model, component).length > 0;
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
