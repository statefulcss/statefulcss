import { testRule } from "../../testing/test-rule.js";
import noUnchangedStateVariables from "./index.js";

const unchanged = (name: string, element: string) =>
	`Unexpected "${name}" on ${element} that no variant, state or query changes. Write its value on the property instead, or change it where a variant or state needs it.`;

testRule(noUnchangedStateVariables, {
	accept: [
		{
			description: "changed by a variant, a state and a query",
			code: `
				[data-component="card"] {
					--s-gap: 0;
					--s-color: black;
					--s-padding: 0;
					gap: var(--s-gap);
					color: var(--s-color);
					padding: var(--s-padding);
					&[data-size="small"] { --s-gap: 1px; }
					&:hover { --s-color: gray; }
					@media (width > 40rem) { --s-padding: 1rem; }
				}
			`,
		},
		{
			description: "changed under @supports, directly or through a private it reads",
			code: `
				[data-component="card"] {
					--s-gap: 0;
					--_inset: 0;
					--s-padding: var(--_inset);
					gap: var(--s-gap);
					padding: var(--s-padding);
					@supports (display: grid) { --s-gap: 1rem; --_inset: 1rem; }
				}
			`,
		},
		{
			description: "changed through a private it reads",
			code: `
				[data-component="button"] {
					--_tone: black;
					--s-color: var(--_tone);
					color: var(--s-color);
					&[data-intent="danger"] { --_tone: red; }
				}
			`,
		},
		{
			description: "a global element changed by a state",
			code: `
				html {
					--s-scroll-padding-block-start: 0;
					scroll-padding-block-start: var(--s-scroll-padding-block-start);
					&:has([data-component="app-header"][data-sticky]) { --s-scroll-padding-block-start: 4rem; }
				}
			`,
		},
		{
			description: "an unknown on the element may change it",
			code: `[data-component="card"] { --s-gap: 0; gap: var(--s-gap); &:hover { @include lift; } }`,
			skip: { css: "@include is SCSS", vue: "@include is SCSS" },
		},
		{
			description: "a write in a block core can't classify, on an attribute root",
			code: `[data-component="card"] { --s-gap: 0; gap: var(--s-gap); &:not(.quiet) { --s-gap: 1px; } }`,
		},
		{
			description: "a write in a block core can't classify",
			code: `.card { --s-gap: 0; gap: var(--s-gap); &.is-open { --s-gap: 1px; } }`,
		},
	],
	reject: [
		{
			description: "declared and bound, but nothing changes it",
			code: `html { --s-scroll-padding-block-start: 0; scroll-padding-block-start: var(--s-scroll-padding-block-start); }`,
			warnings: [
				{
					message: unchanged("--s-scroll-padding-block-start", `"html"`),
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 38,
				},
			],
		},
		{
			description: "a component's, reading only an unchanging variable",
			code: `[data-component="card"] { --_space: 1rem; --s-gap: var(--_space); gap: var(--s-gap); }`,
			warnings: [
				{
					message: unchanged("--s-gap", `"[data-component="card"]"`),
					line: 1,
					column: 43,
					endLine: 1,
					endColumn: 50,
				},
			],
		},
		{
			description: "one finding for a selector list's declaration",
			code: `[data-component="card"], [data-component="panel"] { --s-gap: 0; gap: var(--s-gap); }`,
			warnings: [
				{
					message: unchanged("--s-gap", `"[data-component="card"]" and "[data-component="panel"]"`),
					line: 1,
					column: 53,
					endLine: 1,
					endColumn: 60,
				},
			],
		},
	],
});
