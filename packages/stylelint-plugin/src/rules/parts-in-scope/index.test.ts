import { testRule } from "../../testing/test-rule.js";
import partsInScope from "./index.js";

const scope = (root: string): string => `@scope (${root}) to ([data-component])`;

// Most cases write class roots, so the project chooses them; the root forms are tested at the end.
testRule(partsInScope, {
	settings: { componentRoot: "class" },
	accept: [
		// The README's Fixed cases.
		{
			description: "the Button's icon inside its scope",
			code: `
				.button { }
				@scope (.button) to ([data-component]) {
					[data-part="icon"] { inline-size: 1em; }
				}
			`,
		},
		{
			description: "a scope limited by the component attribute",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					[data-part="title"] { font-weight: 600; }
				}
			`,
		},
		{
			description: "the scope after the root block",
			code: `
				.button { }
				@scope (.button) to ([data-component]) { [data-part="icon"] { inline-size: 1em; } }
			`,
		},
		{
			description: "the root's states in the root block",
			code: `
				.button {
					--s-opacity: 1;
					opacity: var(--s-opacity);
					&:where(:not(:disabled, [aria-disabled="true"], [data-loading], [inert])) { &:hover { --s-opacity: 0.9; } }
					&:disabled { --s-opacity: 0.5; }
				}
			`,
		},
		// The README's Not reported cases.
		{
			description: "placement from the root block through parts into a slot",
			code: `.card { & > [data-part="footer"] > [data-slot="action"] { justify-self: end; } }`,
		},
		{
			description: "a state on a part reached from the root block",
			code: `.field { &:has(:where([data-part="input"]):disabled) { --s-opacity: 0.6; } }`,
		},
		{
			description: "the same state inside the guard",
			code: `
				.field {
					&:where(:not(:disabled, [aria-disabled="true"], [data-loading], [inert], :has(:where([data-part="input"]):disabled))) {
						&:hover { --p-label-color: black; }
					}
				}
			`,
		},
		{
			description: "bare elements and other classes inside a scope",
			code: `
				.article { color: black; }
				@scope (.article) to ([data-component]) {
					[data-part="body"] p { margin: 0; }
					.hljs-keyword { color: purple; }
					:scope > [data-part="icon"] { inline-size: 1em; }
				}
			`,
		},
		// The repairs the messages give for the scope's root written before a part, a sibling or a pseudo-element.
		{
			description: ":scope before a part and & > before a class rule they compete with",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					p { color: red; }
					.caption { color: blue; }
					:scope > [data-part="title"] { color: blue; }
					.heading { color: red; }
				}
			`,
		},
		{
			description: "a part after :scope + or & ~, a sibling of the root",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					[data-part="icon"] { color: red; }
					:scope > [data-part="label"] { color: blue; }
				}
			`,
		},
		{
			description: "a pseudo-element of the root written with :scope inside a scope",
			code: `.card { color: red; &::after { content: "new"; } &::before { content: "old"; } }`,
		},
		// The fixed forms of the checks the README lists without a case.
		{
			description: ":scope > inside a scope",
			code: `
				.button { }
				@scope (.button) to ([data-component]) { :scope > [data-part="icon"] { inline-size: 1em; } }
			`,
		},
		{
			description: "a variant that writes a part variable on the root",
			code: `
				.button { --p-icon-inline-size: 16px; &[data-size="small"] { --p-icon-inline-size: 12px; } }
				@scope (.button) to ([data-component]) { [data-part="icon"] { inline-size: var(--p-icon-inline-size); } }
			`,
		},
		{
			description: "the root's state in the root block, setting a part variable the part reads",
			code: `
				.button { --p-icon-opacity: 1; &:hover { --p-icon-opacity: 0.9; } }
				@scope (.button) to ([data-component]) { [data-part="icon"] { opacity: var(--p-icon-opacity); } }
			`,
		},
		{
			description: "the part alone, or :scope > for a direct child",
			code: `
				.button { }
				@scope (.button) to ([data-component]) {
					[data-part="icon"] { inline-size: 1em; }
					:scope > [data-part="label"] { color: red; }
					:scope > [data-part="label"] span { color: blue; }
				}
			`,
		},
		{
			description: "a part with a state of its own, and a part's pseudo-element",
			code: `
				.tabs { }
				@scope (.tabs) to ([data-component]) {
					[data-part="tab"] { &[aria-selected="true"] { color: blue; } &::after:hover { opacity: 1; } }
					:scope > [data-part="tab"]:hover { color: red; }
				}
			`,
		},
		{
			description: "a scope that belongs to no component",
			code: `@scope (main) { a { color: red; } }`,
		},
		{
			description: "a part that only :deep() selects",
			code: `.card :deep([data-part="title"]) { color: red; }`,
		},
		{
			description: "a utility selecting a part, which belongs to no component",
			code: `@layer utilities { .stack [data-part="icon"] { inline-size: 1em; } }`,
		},
		// Only a component's scopes and parts are checked, whatever the rule's body holds.
		{
			description: "a utility selecting a part with only an @include",
			code: `@layer utilities { .stack [data-part="icon"] { @include paint; } }`,
		},
		{
			description: "scopes nested in rules of no component's: a global element, a utility, :global()",
			code: `
				main { @scope (section) { p { color: red; } } }
				@layer utilities { .stack { @scope (&) { p { color: red; } } } }
				:global(.wrapper) { @scope (&) { p { color: red; } } }
			`,
		},
		{
			description: "a state on a part reached from the root block with >",
			code: `.field:has(> :where([data-part="input"]):disabled) { opacity: 0.6; }`,
		},
	],
	reject: [
		{
			description: "a scope written from a class, with no root block in the file",
			code: `@scope (.tabs) to ([data-component]) { [data-part="list"] { display: flex; } }`,
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 37,
				},
			],
		},
		// The README's Reported cases.
		{
			description: "the Button's icon outside its scope",
			code: `.button [data-part="icon"] { inline-size: 1em; }`,
			warnings: [
				{
					message: `Unexpected part "icon" outside its component's scope. Move it into "${scope(".button")}".`,
					line: 1,
					column: 9,
					endLine: 1,
					endColumn: 27,
				},
			],
		},
		{
			description: "a scope whose limit is written through :global(), which only an Astro <style> needs",
			code: `
				.card { color: red; }
				@scope (.card) to (:global([data-component])) { [data-part="title"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected ":global()" in the limit "to (:global([data-component]))" on the scope of ".card". Only an Astro <style> needs it. Limit it with "to ([data-component])".`,
					line: 2,
					column: 16,
				},
			],
		},
		{
			description: "a scope limited by any class",
			code: `
				.card { }
				@scope (.card) to ([class]) {
					[data-part="title"] { font-weight: 600; }
				}
			`,
			warnings: [
				{
					message: `Unexpected limit "to ([class])" on the scope of ".card". Limit it with "to ([data-component])".`,
					line: 2,
					column: 16,
					endLine: 2,
					endColumn: 28,
				},
			],
		},
		{
			description: "a scope nested in the root block",
			code: `
				.button {
					@scope (&) to ([data-component]) { [data-part="icon"] { inline-size: 1em; } }
				}
			`,
			warnings: [
				{
					message: `Unexpected "@scope" inside a rule. Write "${scope(".button")}" after the root block.`,
					line: 2,
					column: 9,
					endLine: 2,
					endColumn: 34,
				},
			],
		},
		{
			description: "a root state written inside the scope",
			code: `
				.button { --s-opacity: 1; opacity: var(--s-opacity); &:disabled { --s-opacity: 0.5; } }
				@scope (.button) to ([data-component]) {
					:scope:hover { --s-opacity: 0.9; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":hover" on the scope's root. Write the root's variants and states in its root block.`,
					line: 3,
					column: 8,
					endLine: 3,
					endColumn: 14,
				},
			],
		},
		// The checks the README lists without a case.
		{
			description: "a scope with no limit, and one limited by parts",
			code: `
				.card { color: red; }
				@scope (.card) { [data-part="title"] { font-weight: 600; } }
				@scope (.card) to ([data-part]) { [data-part="body"] { margin: 0; } }
			`,
			warnings: [
				{
					message: `Expected a limit on the scope of ".card". Add "to ([data-component])" after its root.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 15,
				},
				{
					message: `Unexpected limit "to ([data-part])" on the scope of ".card". Limit it with "to ([data-component])".`,
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 32,
				},
			],
		},
		{
			description: "a nested scope without a root, and one whose root isn't the rule's own element",
			code: `
				.button { color: red; @scope to ([data-component]) { [data-part="icon"] { inline-size: 1em; } } }
				.card { color: red; @scope (.title) to ([data-component]) { p { margin: 0; } } }
			`,
			warnings: [
				{
					message: `Unexpected "@scope" inside a rule. Write the component's scope after its root block.`,
					line: 1,
					column: 30,
					endLine: 1,
					endColumn: 51,
				},
				{
					message: `Unexpected "@scope" inside a rule. Write the component's scope after its root block.`,
					line: 2,
					column: 28,
					endLine: 2,
					endColumn: 58,
				},
			],
		},
		{
			description: "the scope written before the root block",
			code: `
				@scope (.card) to ([data-component]) { [data-part="title"] { font-weight: 600; } }
				.card { color: red; }
			`,
			warnings: [
				{
					message: `Unexpected scope of ".card" before its root block. Move it after the root block.`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 37,
				},
			],
		},
		{
			description: "& > inside a scope",
			code: `
				.button { }
				@scope (.button) to ([data-component]) { & > [data-part="icon"] { inline-size: 1em; } }
			`,
			warnings: [
				{
					message: `Expected ":scope >" instead of "& >" inside a scope. Change it by hand, then check which rules it now beats.`,
					line: 2,
					column: 42,
					endLine: 2,
					endColumn: 43,
				},
			],
		},
		// Either rewrite can change which rule wins, so both are the author's to make.
		{
			description: ":scope before a part and & > before a class rule they compete with",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					:scope p { color: red; }
					.caption { color: blue; }
					& > [data-part="title"] { color: blue; }
					.heading { color: red; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 8,
				},
				{
					message: `Expected ":scope >" instead of "& >" inside a scope. Change it by hand, then check which rules it now beats.`,
					line: 5,
					column: 2,
					endLine: 5,
					endColumn: 3,
				},
			],
		},
		// A sibling of the root, and a pseudo-element of the root.
		{
			description: "a part after :scope + or & ~, a sibling of the root",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					:scope + [data-part="icon"] { color: red; }
					& ~ [data-part="icon"] { color: blue; }
					:scope ~[data-part="label"] { color: blue; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope +" inside a scope: it selects a sibling of the component root, outside the scope. Select a part inside the root instead.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 10,
				},
				{
					message: `Unexpected "& ~" inside a scope: it selects a sibling of the component root, outside the scope. Select a part inside the root instead.`,
					line: 4,
					column: 2,
					endLine: 4,
					endColumn: 5,
				},
				{
					message: `Unexpected ":scope ~" inside a scope: it selects a sibling of the component root, outside the scope. Select a part inside the root instead.`,
					line: 5,
					column: 2,
					endLine: 5,
					endColumn: 10,
				},
			],
		},
		{
			description: "a pseudo-element of the root written with :scope inside a scope",
			code: `
				.card { color: red; }
				@scope (.card) to ([data-component]) {
					:scope::after { content: "new"; }
					:scope::BEFORE { content: "old"; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope::after" inside a scope. Move the whole rule into the root block, as "&::after".`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 15,
				},
				{
					message: `Unexpected ":scope::BEFORE" inside a scope. Move the whole rule into the root block, as "&::BEFORE".`,
					line: 4,
					column: 2,
					endLine: 4,
					endColumn: 16,
				},
			],
		},
		{
			description: "& before a part inside a scope",
			code: `
				.button { }
				@scope (.button) to ([data-component]) {
					& [data-part="icon"] { inline-size: 1em; }
					[data-part="badge"], &  /* note */  [data-part="label"] { color: red; }
				}
			`,
			warnings: [
				{
					message: `Unexpected "&" before a descendant inside a scope. Remove "& " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 3,
				},
				{
					message: `Unexpected "&" before a descendant inside a scope. Remove "& " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 4,
					column: 23,
					endLine: 4,
					endColumn: 24,
				},
			],
		},
		{
			description: ":scope with a space before a part, and before content",
			code: `
				.button { }
				@scope (.button) to ([data-component]) {
					:scope [data-part="icon"] { inline-size: 1em; }
					:scope [data-part="label"]:hover { color: red; }
					:scope p { margin: 0; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 8,
				},
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 4,
					column: 2,
					endLine: 4,
					endColumn: 8,
				},
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 5,
					column: 2,
					endLine: 5,
					endColumn: 8,
				},
			],
		},
		{
			description: ":scope before a part that :where() wraps",
			code: `
				.button { }
				@scope (.button) to ([data-component]) { :scope :where([data-part="icon"]) { inline-size: 1em; } }
			`,
			warnings: [
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 2,
					column: 42,
					endLine: 2,
					endColumn: 48,
				},
			],
		},
		{
			description: ":scope with an attribute, a variant selecting a part",
			code: `
				.button { }
				@scope (.button) to ([data-component]) {
					:scope[data-size="small"] [data-part="icon"] { inline-size: 12px; }
				}
			`,
			warnings: [
				{
					message: `Unexpected "[data-size="small"]" on the scope's root, selecting inside it. Write "[data-size="small"]" in the root block, setting part variables that the parts read.`,
					line: 3,
					column: 8,
					endLine: 3,
					endColumn: 27,
				},
			],
		},
		{
			description: "a state in the scope's own root, selecting every part inside it, reported once",
			code: `
				.button { color: red; }
				@scope (.button:hover) to ([data-component]) {
					[data-part="icon"] { opacity: 0.9; }
					:scope > [data-part="label"] { color: blue; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":hover" on the scope's root, selecting inside it. Write ":hover" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 16,
					endLine: 2,
					endColumn: 22,
				},
			],
		},
		{
			description: "a variant in the scope's own root",
			code: `
				.button { color: red; }
				@scope (.button[data-size="small"]) to ([data-component]) { [data-part="icon"] { inline-size: 12px; } }
			`,
			warnings: [
				{
					message: `Unexpected "[data-size="small"]" on the scope's root, selecting inside it. Write "[data-size="small"]" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 16,
					endLine: 2,
					endColumn: 35,
				},
			],
		},
		{
			description: "a root variant, and a state of the root's pseudo-element, written inside the scope",
			code: `
				.button { }
				@scope (.button) to ([data-component]) {
					:scope[data-size="small"] { gap: 0; }
					:scope:hover::after { opacity: 1; }
					:scope { @media (width > 40rem) { &:focus-visible { outline: 0; } } }
				}
			`,
			warnings: [
				{
					message: `Unexpected "[data-size="small"]" on the scope's root. Write the root's variants and states in its root block.`,
					line: 3,
					column: 8,
					endLine: 3,
					endColumn: 27,
				},
				{
					message: `Unexpected ":hover" on the scope's root. Write the root's variants and states in its root block.`,
					line: 4,
					column: 8,
					endLine: 4,
					endColumn: 14,
				},
				{
					message: `Unexpected ":focus-visible" on the scope's root. Write the root's variants and states in its root block.`,
					line: 5,
					column: 37,
					endLine: 5,
					endColumn: 51,
				},
			],
		},
		{
			description: "the root written bare inside the scope, which beats a root block that comes later",
			code: `
				@scope (.card) to ([data-component]) {
					:scope { color: red; }
				}
				.card { color: blue; }
			`,
			warnings: [
				{
					message: `Unexpected scope of ".card" before its root block. Move it after the root block.`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 37,
				},
				{
					message: `Unexpected ":scope" without ">" inside a scope. Move its declarations to the root block.`,
					line: 2,
					column: 2,
					endLine: 2,
					endColumn: 8,
				},
			],
		},
		{
			description: "the root's pseudo-element, and declarations written directly in the scope",
			code: `
				.card { color: blue; }
				@scope (.card) to ([data-component]) {
					:scope::after { content: ""; }
					padding: 0;
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope::after" inside a scope. Move the whole rule into the root block, as "&::after".`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 15,
				},
				{
					message: "Unexpected declarations directly inside a scope. Move them to the root block.",
					line: 4,
					column: 2,
					endLine: 4,
					endColumn: 13,
				},
			],
		},
		{
			description: "a part attribute on a component root's own compound",
			code: `.tab[data-part="tab"] { color: red; }`,
			warnings: [
				{
					message: `Unexpected part "tab" on the component root ".tab". An element is a component or a part, so remove one of the two.`,
					line: 1,
					column: 5,
					endLine: 1,
					endColumn: 22,
				},
			],
		},
		{
			description: "a part selected from the root block, and by a variant of the root",
			code: `
				.button {
					& [data-part="icon"] { inline-size: 1em; }
					&[data-size="small"] { & [data-part="icon"] { inline-size: 12px; } }
				}
			`,
			warnings: [
				{
					message: `Unexpected part "icon" outside its component's scope. Move it into "${scope(".button")}".`,
					line: 2,
					column: 4,
					endLine: 2,
					endColumn: 22,
				},
				{
					message: `Unexpected part "icon" outside its component's scope. Move it into "${scope(".button")}".`,
					line: 3,
					column: 27,
					endLine: 3,
					endColumn: 45,
				},
			],
		},
		{
			description: "a part selected with no component: on its own, from a global element, in a global scope",
			code: `
				[data-part="title"] { }
				main [data-part="title"] { color: red; }
				@scope (main) { [data-part="title"] { @include paint; } }
			`,
			warnings: [
				{
					message: `Unexpected part "title" outside a component's scope. Move it into the scope of the component it belongs to.`,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 20,
				},
				{
					message: `Unexpected part "title" outside a component's scope. Move it into the scope of the component it belongs to.`,
					line: 2,
					column: 6,
					endLine: 2,
					endColumn: 25,
				},
				{
					message: `Unexpected part "title" outside a component's scope. Move it into the scope of the component it belongs to.`,
					line: 3,
					column: 17,
					endLine: 3,
					endColumn: 36,
				},
			],
		},
		{
			description: "a part that names no one part, with no component",
			code: `main > [data-part] { color: red; }`,
			warnings: [
				{
					message: `Unexpected "[data-part]" outside a component's scope. Move it into the scope of the component it belongs to.`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 19,
				},
			],
		},
		{
			description: "the same class selecting a part outside the utilities layer, where it's a component",
			code: `
				.stack [data-part="icon"] { inline-size: 1em; }
				.stack [data-part="label"] { @include paint; }
			`,
			warnings: [
				{
					message: `Unexpected part "icon" outside its component's scope. Move it into "${scope(".stack")}".`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 26,
				},
				{
					message: `Unexpected part "label" outside its component's scope. Move it into "${scope(".stack")}".`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 27,
				},
			],
		},
		{
			description: "a part under a selector list that names two components, reported once, naming both",
			code: `
				.card, .button { & [data-part="icon"] { inline-size: 1em; } }
				.card, .button { &[data-part="x"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected part "icon" outside its components' scopes. Write it in each of "${scope(".card")}" and "${scope(".button")}".`,
					line: 1,
					column: 20,
					endLine: 1,
					endColumn: 38,
				},
				{
					message: `Unexpected part "x" on the component roots ".card" and ".button". An element is a component or a part, so remove one of the two.`,
					line: 2,
					column: 19,
					endLine: 2,
					endColumn: 34,
				},
			],
		},
		{
			description: "a placement path that doesn't step with >",
			code: `.card { & [data-part="footer"] [data-slot="action"] { justify-self: end; } }`,
			warnings: [
				{
					message: `Unexpected part "footer" on a placement path that doesn't step through parts with ">". Step from the root through parts, each with ">", into the slot.`,
					line: 1,
					column: 11,
					endLine: 1,
					endColumn: 31,
				},
			],
		},
		{
			description:
				"a placement path through a plain element, and one through a sibling, each where it goes wrong",
			code: `
				.card {
					& > div > [data-part="footer"] > [data-slot="action"] { justify-self: end; }
					& > [data-part="header"] + [data-part="body"] > [data-slot="action"] { justify-self: start; }
				}
			`,
			warnings: [
				{
					message: `Unexpected "div" on a placement path that doesn't step through parts with ">". Step from the root through parts, each with ">", into the slot.`,
					line: 2,
					column: 6,
					endLine: 2,
					endColumn: 9,
				},
				{
					message: `Unexpected part "header" on a placement path that doesn't step through parts with ">". Step from the root through parts, each with ">", into the slot.`,
					line: 3,
					column: 6,
					endLine: 3,
					endColumn: 26,
				},
			],
		},
		{
			description: "a placement path through two parts that reaches the slot without >, reported once",
			code: `.card { & > [data-part="body"] > [data-part="footer"] [data-slot="action"] { justify-self: end; } }`,
			warnings: [
				{
					message: `Unexpected slot "action" on a placement path that doesn't step through parts with ">". Step from the root through parts, each with ">", into the slot.`,
					line: 1,
					column: 55,
					endLine: 1,
					endColumn: 75,
				},
			],
		},
		{
			description: "a placement path that ends on the slot's pseudo-element",
			code: `.card { & > [data-part="footer"] > [data-slot="action"]::after { color: red; } }`,
			warnings: [
				{
					message: `Unexpected "::after" at the end of a placement path. The path ends on slot "action" itself, so style its "::after" in the component's scope.`,
					line: 1,
					column: 56,
					endLine: 1,
					endColumn: 63,
				},
			],
		},
		{
			description: "a part named in :has() on the root, reached as a sibling",
			code: `
				.field:has(+ :where([data-part="input"]):disabled) { opacity: 0.6; }
				.field:has(~ [data-part="input"]) { opacity: 0.6; }
			`,
			warnings: [
				{
					message: `Unexpected part "input" reached with "+" inside ":has()" on the component root. That's a sibling of the root, so reach a part inside it, as a descendant or with ">".`,
					line: 1,
					column: 21,
					endLine: 1,
					endColumn: 40,
				},
				{
					message: `Unexpected part "input" reached with "~" inside ":has()" on the component root. That's a sibling of the root, so reach a part inside it, as a descendant or with ">".`,
					line: 2,
					column: 14,
					endLine: 2,
					endColumn: 33,
				},
			],
		},
		{
			description: "a part named in :has() on a rule that styles the root's pseudo-element",
			code: `.field:has(:where([data-part="input"]):disabled)::after { opacity: 0.6; }`,
			warnings: [
				{
					message: `Unexpected part "input" inside ":has()" on a rule that styles "::after". Write the state on the root, setting a part variable that "::after" reads.`,
					line: 1,
					column: 19,
					endLine: 1,
					endColumn: 38,
				},
			],
		},
		// A condition of any kind, and all of it, with no fix.
		{
			description: "a condition core can't classify on the scope's root, in the scope and in its prelude",
			code: `
				.card { } .button { }
				@scope (.card) to ([data-component]) { &:not(.quiet) > [data-part="icon"] { color: red; } }
				@scope (.button:not(.quiet)) to ([data-component]) { [data-part="icon"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected ":not(.quiet)" on the scope's root, selecting inside it. Write ":not(.quiet)" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 41,
					endLine: 2,
					endColumn: 53,
				},
				{
					message: `Unexpected ":not(.quiet)" on the scope's root, selecting inside it. Write ":not(.quiet)" in the root block, setting part variables that the parts read.`,
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 28,
				},
			],
		},
		{
			description: "two conditions on the scope's root, quoted whole, in the scope and in its prelude",
			code: `
				.card { } .button { }
				@scope (.card) to ([data-component]) { :scope[data-tone="muted"]:hover [data-part="icon"] { color: red; } }
				@scope (.button[data-tone="muted"]:hover) to ([data-component]) { [data-part="icon"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected "[data-tone="muted"]:hover" on the scope's root, selecting inside it. Write "[data-tone="muted"]:hover" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 46,
					endLine: 2,
					endColumn: 71,
				},
				{
					message: `Unexpected "[data-tone="muted"]:hover" on the scope's root, selecting inside it. Write "[data-tone="muted"]:hover" in the root block, setting part variables that the parts read.`,
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 41,
				},
			],
		},
		// The condition quoted with every bracket it opens closed; the unwrapped control is above.
		{
			description: "a condition inside :where() after a state, quoted with its brackets closed",
			code: `
				.card { } .button { }
				@scope (.card) to ([data-component]) { :scope:hover:where(:not(:disabled, [inert])) > [data-part="icon"] { color: red; } }
				@scope (.button:hover:where(:not(:disabled, [inert]))) to ([data-component]) { [data-part="icon"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected ":hover:where(:not(:disabled, [inert]))" on the scope's root, selecting inside it. Write ":hover:where(:not(:disabled, [inert]))" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 46,
					endLine: 2,
					endColumn: 84,
				},
				{
					message: `Unexpected ":hover:where(:not(:disabled, [inert]))" on the scope's root, selecting inside it. Write ":hover:where(:not(:disabled, [inert]))" in the root block, setting part variables that the parts read.`,
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 54,
				},
			],
		},
		{
			description: "a condition inside :where() before a state, quoted from the start of :where(",
			code: `
				.card { } .button { }
				@scope (.card) to ([data-component]) { :scope:where(:not(:disabled, [inert])):hover > [data-part="icon"] { color: red; } }
				@scope (.button:where(:not(:disabled, [inert])):hover) to ([data-component]) { [data-part="icon"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected ":where(:not(:disabled, [inert])):hover" on the scope's root, selecting inside it. Write ":where(:not(:disabled, [inert])):hover" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 46,
					endLine: 2,
					endColumn: 84,
				},
				{
					message: `Unexpected ":where(:not(:disabled, [inert])):hover" on the scope's root, selecting inside it. Write ":where(:not(:disabled, [inert])):hover" in the root block, setting part variables that the parts read.`,
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 54,
				},
			],
		},
		// The selector is checked, not the body.
		{
			description: "a condition in the scope's own root, over a rule that holds only an @include",
			code: `
				.card { }
				@scope (.card:hover) to ([data-component]) { [data-part="icon"] { @include paint; } }
			`,
			warnings: [
				{
					message: `Unexpected ":hover" on the scope's root, selecting inside it. Write ":hover" in the root block, setting part variables that the parts read.`,
					line: 2,
					column: 14,
					endLine: 2,
					endColumn: 20,
				},
			],
		},
		{
			description: ":scope before a part, with only an @include, and with nothing",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					:scope [data-part="icon"] { @include paint; }
					:scope [data-part="label"] { }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 8,
				},
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 4,
					column: 2,
					endLine: 4,
					endColumn: 8,
				},
			],
		},
		{
			description: "a placement path through a plain element, with only an @include",
			code: `.card { & > div > [data-part="footer"] > [data-slot="action"] { @include place; } }`,
			warnings: [
				{
					message: `Unexpected "div" on a placement path that doesn't step through parts with ">". Step from the root through parts, each with ">", into the slot.`,
					line: 1,
					column: 13,
					endLine: 1,
					endColumn: 16,
				},
			],
		},
		// Comments and an outer rule's "&" change nothing: each is reported, and --fix leaves every one.
		{
			description: "a comment between :scope and the part, and one after &",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					:scope /* keep */ [data-part="icon"] { color: red; }
					& /* keep */ > [data-part="tab"] { color: red; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 8,
				},
				{
					message: `Expected ":scope >" instead of "& >" inside a scope. Change it by hand, then check which rules it now beats.`,
					line: 4,
					column: 2,
					endLine: 4,
					endColumn: 3,
				},
			],
		},
		{
			description: "a line comment between :scope and the part",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					:scope // keep
					[data-part="icon"] { color: red; }
				}
			`,
			skip: { css: "a line comment is SCSS", vue: "a line comment is SCSS" },
			warnings: [
				{
					message: `Unexpected ":scope" before a descendant inside a scope. Remove ":scope " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 8,
				},
			],
		},
		{
			description: "an & written in an outer rule",
			code: `
				.card { }
				@scope (.card) to ([data-component]) {
					& { & [data-part="icon"] { color: red; } & > [data-part="tab"] { color: red; } }
				}
			`,
			warnings: [
				{
					message: `Unexpected "&" before a descendant inside a scope. Remove "& " and select the descendant on its own, then check it still beats the rules it did.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 3,
				},
				{
					message: `Expected ":scope >" instead of "& >" inside a scope. Change it by hand, then check which rules it now beats.`,
					line: 3,
					column: 2,
					endLine: 3,
					endColumn: 3,
				},
			],
		},
		{
			description: "each selector of a list in a scope, in either order",
			code: `
				.card { color: red; }
				@scope (.card) to ([data-component]) {
					[data-part="x"], :scope:hover { color: red; }
					:scope:focus, [data-part="y"] { color: red; }
				}
			`,
			warnings: [
				{
					message: `Unexpected ":hover" on the scope's root. Write the root's variants and states in its root block.`,
					line: 3,
					column: 25,
					endLine: 3,
					endColumn: 31,
				},
				{
					message: `Unexpected ":focus" on the scope's root. Write the root's variants and states in its root block.`,
					line: 4,
					column: 8,
					endLine: 4,
					endColumn: 14,
				},
			],
		},
	],
});

testRule(partsInScope, {
	settings: { componentAttribute: "data-ui", partAttribute: "data-piece", componentRoot: "class" },
	accept: [
		{
			description: "the project's own attribute names",
			code: `
				.tabs { }
				@scope (.tabs) to ([data-ui]) { [data-piece="list"] { display: flex; } }
			`,
		},
	],
	reject: [
		{
			description: "the scope to move into, written with the project's attribute names",
			code: `
				.tabs { color: red; }
				.tabs > [data-piece="list"] { display: flex; }
				@scope (.tabs) to ([data-component]) { [data-piece="tab"] { color: red; } }
			`,
			warnings: [
				{
					message: `Unexpected part "list" outside its component's scope. Move it into "@scope (.tabs) to ([data-ui])".`,
					line: 2,
					column: 9,
					endLine: 2,
					endColumn: 28,
				},
				{
					message: `Unexpected limit "to ([data-component])" on the scope of ".tabs". Limit it with "to ([data-ui])".`,
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 37,
				},
			],
		},
	],
});

// The root's form follows the componentRoot setting: the component attribute by default.
testRule(partsInScope, {
	accept: [
		{
			description: "a root block and scope written from the attribute",
			code: `
				[data-component="pager"] { display: flex; }
				@scope ([data-component="pager"]) to ([data-component]) { [data-part="link"] { padding: 0; } }
			`,
		},
		{
			description: "a root block inside a query, before the scope",
			code: `
				@media (width > 40rem) { [data-component="tabs"] { display: grid; } }
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
		},
		{
			description: "an @include outside any block, which may write the root block",
			code: `
				@include tabs-root;
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
		},
		{
			description: "a rule whose selector core can't read, which may be the root block",
			code: `
				#{$tabs} { display: grid; }
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			skip: { css: "interpolation is SCSS", vue: "interpolation is SCSS" },
		},
		{
			description: "a utility class, and a class inside the scope",
			code: `
				@layer utilities { .visually-hidden { position: absolute; } }
				[data-component="article"] { color: black; }
				@scope ([data-component="article"]) to ([data-component]) { .hljs-keyword { color: purple; } }
			`,
		},
		{
			description: "a class on the document element, which is no component",
			code: `:root.dark { color-scheme: dark; }`,
		},
		{
			description: "a class beside the attribute that's a condition, not the component's name",
			code: `[data-component="card"] { display: none; } [data-component="card"].is-open { display: grid; }`,
		},
		{
			description: "the attribute's spelling inside another attribute's quoted value",
			code: `.hint[data-example="[data-component=hint]"] { color: red; }`,
		},
		{
			description: "a lone class with plain declarations, which may be a utility imported into its layer",
			code: `
				.visually-hidden { position: absolute; clip-path: inset(50%); }
				.frame { display: block; }
				.frame img { inline-size: 100%; }
				.link:hover { text-decoration: underline; }
			`,
		},
	],
	reject: [
		{
			description: "a scope for a component whose root block isn't in the file",
			code: `@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }`,
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 55,
				},
			],
		},
		{
			description: "an @include inside the scope, which can't write the root block",
			code: `@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { @include row; } }`,
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 55,
				},
			],
		},
		{
			description: "a CSS Modules @value, which writes no rule",
			code: `
				@value ink: navy;
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "a Sass @use, which writes no rule",
			code: `
				@use "sass:math";
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			skip: { css: "Sass modules are SCSS", vue: "Sass modules are SCSS" },
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "a Sass @forward, which writes no rule",
			code: `
				@forward "tokens";
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			skip: { css: "Sass modules are SCSS", vue: "Sass modules are SCSS" },
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "a Sass @mixin, which writes its rules only where it's included",
			code: `
				@mixin pad { padding: 1rem; }
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			skip: { css: "a mixin is SCSS", vue: "a mixin is SCSS" },
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "a Sass @function, which writes no rule",
			code: `
				@function double($n) { @return $n * 2; }
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			skip: { css: "a function is SCSS", vue: "a function is SCSS" },
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "another scope whose root core can't read, which can't hold a root block",
			code: `
				@scope (#{$other}) { aside { color: red; } }
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			skip: { css: "interpolation is SCSS", vue: "interpolation is SCSS" },
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "a root block for another component only",
			code: `
				[data-component="tab"] { display: grid; }
				@scope ([data-component="tabs"]) to ([data-component]) { [data-part="list"] { display: flex; } }
			`,
			warnings: [
				{
					message: `Style the parts of "tabs" in the file that holds its root block. To style it from here, make this a component of its own in a slot, or set its component variables.`,
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 55,
				},
			],
		},
		{
			description: "a class root block and a class scope, each reported where it's written",
			code: `
				.pager { display: flex; &:hover { color: gray; } }
				@scope (.pager) to ([data-component]) { [data-part="link"] { padding: 0; } }
			`,
			warnings: [
				{
					message: `Unexpected class root ".pager". The componentRoot setting is "attribute", so write "[data-component="pager"]" and check the root's markup has it. If it's a utility, move it into the "utilities" layer instead.`,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 7,
				},
				{
					message: `Unexpected class ".pager" as the scope's root. The componentRoot setting is "attribute", so write "[data-component="pager"]".`,
					line: 2,
					column: 9,
					endLine: 2,
					endColumn: 15,
				},
			],
		},
		{
			description: "the suggestion takes the component's name: the tag, else the class in kebab-case",
			code: `
				.DocsPager { --s-gap: 0; gap: var(--s-gap); }
				/** @component tabs */
				.TabsRoot { display: grid; }
			`,
			warnings: [
				{
					message: `Unexpected class root ".DocsPager". The componentRoot setting is "attribute", so write "[data-component="docs-pager"]" and check the root's markup has it. If it's a utility, move it into the "utilities" layer instead.`,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 11,
				},
				{
					message: `Unexpected class root ".TabsRoot". The componentRoot setting is "attribute", so write "[data-component="tabs"]" and check the root's markup has it. If it's a utility, move it into the "utilities" layer instead.`,
					line: 3,
					column: 1,
					endLine: 3,
					endColumn: 10,
				},
			],
		},
		{
			description: "a class root that shows it's a component by a part, a slot or a state variable",
			code: `
				.card { & > [data-part="footer"] > [data-slot="action"] { justify-self: end; } }
				.button { --s-opacity: 1; opacity: var(--s-opacity); }
			`,
			warnings: [
				{
					message: `Unexpected class root ".card". The componentRoot setting is "attribute", so write "[data-component="card"]" and check the root's markup has it. If it's a utility, move it into the "utilities" layer instead.`,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 6,
				},
				{
					message: `Unexpected class root ".button". The componentRoot setting is "attribute", so write "[data-component="button"]" and check the root's markup has it. If it's a utility, move it into the "utilities" layer instead.`,
					line: 2,
					column: 1,
					endLine: 2,
					endColumn: 8,
				},
			],
		},
		{
			description: "a class written beside the attribute",
			code: `[data-component="tabs"].tabs { display: grid; }`,
			warnings: [
				{
					message: `Unexpected class root ".tabs" beside "[data-component="tabs"]". The componentRoot setting is "attribute", so remove ".tabs".`,
					line: 1,
					column: 24,
					endLine: 1,
					endColumn: 29,
				},
			],
		},
		{
			description: "a part outside the scope of a component named by its attribute",
			code: `[data-component="tabs"] > [data-part="list"] { display: flex; }`,
			warnings: [
				{
					message: `Unexpected part "list" outside its component's scope. Move it into "${scope('[data-component="tabs"]')}".`,
					line: 1,
					column: 27,
					endLine: 1,
					endColumn: 45,
				},
			],
		},
	],
});

testRule(partsInScope, {
	settings: { componentRoot: "class" },
	accept: [
		{
			description: "a class root with the attribute beside it",
			code: `
				.pager[data-component="pager"] { display: flex; }
				@scope (.pager) to ([data-component]) { [data-part="link"] { padding: 0; } }
			`,
		},
	],
	reject: [
		{
			description: "an attribute root block and scope",
			code: `
				[data-component="pager"] { display: flex; }
				@scope ([data-component="pager"]) to ([data-component]) { [data-part="link"] { padding: 0; } }
			`,
			warnings: [
				{
					message: `Unexpected attribute root "[data-component="pager"]". The componentRoot setting is "class", so write ".pager" and give the root that class.`,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 25,
				},
				{
					message: `Unexpected "[data-component="pager"]" as the scope's root. The componentRoot setting is "class", so write ".pager".`,
					line: 2,
					column: 9,
					endLine: 2,
					endColumn: 33,
				},
			],
		},
		{
			description: "a name that can't be written as a class without escapes",
			code: `[data-component="2col"] { display: grid; }`,
			warnings: [
				{
					message: `Unexpected attribute root "[data-component="2col"]". The componentRoot setting is "class", so name the root by a class and give the root that class.`,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 24,
				},
			],
		},
	],
});

// Placing another component by its class, from a root block: a warning.
const classPlacement = (written: string, name: string) =>
	`Unexpected "${written}" selected from a root block: it's the root of the component "${name}". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="${name}" and write "& > [data-slot="${name}"]".`;

testRule(partsInScope, {
	settings: { componentRoot: "class" },
	accept: [
		{
			description: "placing through a slot, and a class that isn't a component here",
			code: `
				.docs { display: grid; & > [data-slot="sidebar"] { grid-area: sidebar; } & > .hint { margin: 0; } }
				.sidebar { display: block; }
			`,
		},
		{
			description: "a child class the file styles with no sign it's a component",
			code: `.story { & > .hint { margin: 0; } } .hint { font-style: italic; }`,
		},
		{
			description: "a component selecting its own class in a variant",
			code: `.docs { display: grid; &.docs-wide { gap: 0; } }`,
		},
	],
	reject: [
		{
			description: "another component's root selected by its class",
			code: `
				.docs { display: grid; & > .sidebar { grid-area: sidebar; } }
				/** @component sidebar */
				.sidebar { display: block; }
			`,
			warnings: [
				{
					message: classPlacement(".sidebar", "sidebar"),
					line: 1,
					column: 28,
					endLine: 1,
					endColumn: 36,
					severity: "warning",
				},
			],
		},
		{
			description: "the advice keeps the parts on the path, and the part on the way isn't reported again",
			code: `
				.layout { & > [data-part="footer"] > .pager { margin: 0; } }
				/** @component pager */
				.pager { display: block; }
			`,
			warnings: [
				{
					message: `Unexpected ".pager" selected from a root block: it's the root of the component "pager". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="pager" and write "& > [data-part="footer"] > [data-slot="pager"]".`,
					line: 1,
					column: 38,
					endLine: 1,
					endColumn: 44,
					severity: "warning",
				},
			],
		},
		{
			description: "the advice keeps a condition on a part along the path",
			code: `
				.layout { & > [data-part="footer"]:first-child > .pager { margin: 0; } }
				/** @component pager */
				.pager { display: block; }
			`,
			warnings: [
				{
					message: `Unexpected ".pager" selected from a root block: it's the root of the component "pager". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="pager" and write "& > [data-part="footer"]:first-child > [data-slot="pager"]".`,
					line: 1,
					column: 50,
					endLine: 1,
					endColumn: 56,
					severity: "warning",
				},
			],
		},
		{
			description: "a descendant step gets the way to a placement path, not a selector",
			code: `
				.layout { & .pager { margin: 0; } }
				/** @component pager */
				.pager { display: block; }
			`,
			warnings: [
				{
					message: `Unexpected ".pager" selected from a root block: it's the root of the component "pager". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="pager", and step from the root through parts, each with ">", into "[data-slot="pager"]".`,
					line: 1,
					column: 13,
					endLine: 1,
					endColumn: 19,
					severity: "warning",
				},
			],
		},
	],
});

// Conditions along a placement, and rules that style inside the placed component.
testRule(partsInScope, {
	settings: { componentRoot: "class" },
	reject: [
		{
			description: "the advice keeps the root's and the placed component's conditions",
			code: `.layout { &[data-open] > [data-part="footer"] > .pager:hover { margin: 0; } }
				/** @component pager */
				.pager { display: block; }
			`,
			warnings: [
				{
					message: `Unexpected ".pager" selected from a root block: it's the root of the component "pager". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="pager" and write "&[data-open] > [data-part="footer"] > [data-slot="pager"]:hover".`,
					line: 1,
					column: 49,
					endLine: 1,
					endColumn: 55,
					severity: "warning",
				},
			],
		},
		{
			description: "a rule styling inside the placed component belongs in its own file",
			code: `.layout { & > [data-part="footer"] > .pager > span { margin: 0; } }
				/** @component pager */
				.pager { display: block; }
			`,
			warnings: [
				{
					message: `Unexpected ".pager" selected from a root block, styling inside the component "pager". What's inside a component is styled in its own file, so move this rule there; place the component itself through a slot: give its root data-slot="pager" and select it with "[data-slot="pager"]".`,
					line: 1,
					column: 38,
					endLine: 1,
					endColumn: 44,
					severity: "warning",
				},
			],
		},
		{
			description: "a descendant step after a part: the part isn't also sent into the scope",
			code: `.layout { & > [data-part="footer"] .pager { margin: 0; } }
				/** @component pager */
				.pager { display: block; }
			`,
			warnings: [
				{
					message: `Unexpected ".pager" selected from a root block: it's the root of the component "pager". Selecting a component by its class stops working when it moves to its own file or under CSS Modules, so place it through a slot: give its root data-slot="pager", and step from the root through parts, each with ">", into "[data-slot="pager"]".`,
					line: 1,
					column: 36,
					endLine: 1,
					endColumn: 42,
					severity: "warning",
				},
			],
		},
	],
});

// A class beside the attribute is read across pseudo-classes and their brackets.
testRule(partsInScope, {
	reject: [
		{
			description: "a class root beside the attribute across a pseudo-class",
			code: `/** @component tabs */ [data-component="tabs"]:not([hidden]).tabs { display: flex; }`,
			warnings: [
				{
					message: `Unexpected class root ".tabs" beside "[data-component="tabs"]". The componentRoot setting is "attribute", so remove ".tabs".`,
					line: 1,
					column: 61,
					endLine: 1,
					endColumn: 66,
				},
			],
		},
	],
	accept: [
		{
			description: "the attribute inside :not() or as one alternative of :is() isn't beside the class",
			code: `
				.tabs:not([data-component="tabs"]) { display: flex; }
				.tabs:is([data-component="tabs"], [hidden]) { display: flex; }
			`,
		},
		{
			description: "a class that's the only argument of a function beside the attribute",
			code: `
				[data-component="tabs"]:where(.tabs) { display: flex; }
				[data-component="tabs"]:is(.tabs) { display: flex; }
			`,
		},
	],
});
