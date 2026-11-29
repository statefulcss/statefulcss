import { testRule } from "../../testing/test-rule.js";
import componentVariablesReadOnly from "./index.js";

const own = (variable: string, component: string) =>
	`Unexpected "${variable}" written in "${component}", its own component. The outside sets a component variable, so read it with a fallback instead: "var(${variable}, …)". If a variant or state changes it, give a state variable that default.`;

testRule(componentVariablesReadOnly, {
	accept: [
		{
			description: "reading its own component variable with a fallback",
			code: `[data-component="button"] { border-radius: var(--c-button-border-radius, var(--t-radius-medium)); }`,
		},
		{
			description: "a state variable whose default reads it",
			code: `
				[data-component="button"] {
					--s-border-radius: var(--c-button-border-radius, var(--t-radius-medium));
					border-radius: var(--s-border-radius);
					&[data-shape="pill"] { --s-border-radius: 999px; }
				}
			`,
		},
		{
			description: "setting another component's variable, also in a variant",
			code: `
				[data-component="dialog"] { --c-button-border-radius: var(--t-radius-large); }
				[data-component="toolbar"][data-density="compact"] { --c-button-border-radius: var(--t-radius-small); }
			`,
		},
		{
			description: "setting a variable for a component placed in a slot",
			code: `[data-component="card"] { & > [data-slot="action"] { --c-card-action-gap: 0; } }`,
		},
		{
			description: "a variable of a component in the same file whose name is longer",
			code: `
				[data-component="card"] { --c-card-header-padding: 0; }
				[data-component="card-header"] { padding: var(--c-card-header-padding, var(--t-space-2)); }
			`,
		},
		{
			description: "a write the component never reads, which may be for a nested component in another file",
			code: `[data-component="card"] { --c-card-header-gap: 2rem; }`,
		},
		{
			description: "a global element setting a component's variable",
			code: `:root { --c-button-border-radius: 0; }`,
		},
	],
	reject: [
		{
			description: "the Button sets its own variable",
			code: `
				/**
				 * Button
				 * @component button
				 */
				.button {
					--c-button-border-radius: var(--t-radius-medium);
					border-radius: var(--c-button-border-radius);
				}
			`,
			warnings: [
				{ message: own("--c-button-border-radius", "button"), line: 6, column: 2, endLine: 6, endColumn: 26 },
			],
		},
		{
			description: "a variant, and a part in its scope",
			code: `
				[data-component="button"] { gap: var(--c-button-gap, 0); &[data-size="small"] { --c-button-gap: 0; } }
				@scope ([data-component="button"]) to ([data-component]) {
					[data-part="icon"] { --c-button-icon-size: 1em; inline-size: var(--c-button-icon-size); }
				}
			`,
			warnings: [
				{ message: own("--c-button-gap", "button"), line: 1, column: 81, endLine: 1, endColumn: 95 },
				{ message: own("--c-button-icon-size", "button"), line: 3, column: 23, endLine: 3, endColumn: 43 },
			],
		},
		{
			description: "one finding for a selector list's declaration",
			code: `[data-component="tabs"] { gap: var(--c-tabs-gap, 1px); } [data-component="tabs"]:hover, [data-component="tabs"]:focus-visible { --c-tabs-gap: 0; }`,
			warnings: [{ message: own("--c-tabs-gap", "tabs"), line: 1, column: 129, endLine: 1, endColumn: 141 }],
		},
	],
});
