import { testRule } from "../../testing/test-rule.js";
import stateVariableNames from "./index.js";

const name = (variable: string, property: string, expected: string, noun = "state variable") =>
	`Unexpected "${variable}" read by "${property}". A ${noun} is named after the property that reads it, so name it "${expected}".`;
const slot = (variable: string, property: string, noun = "state variable") =>
	`Unexpected "${variable}" in a slot of "${property}", which has no such longhand. A ${noun} in a shorthand fills its own longhand's slot, so name it after one of "${property}"'s longhands, or read it alone from its own property.`;
const inFunction = (variable: string, fn: string, property: string, expected: string) =>
	`Unexpected "${variable}" inside "${fn}" in "${property}". A state variable holds the property's whole value, so move the whole value of "${property}" into each value of "${expected}" and write "${property}: var(${expected})".`;

testRule(stateVariableNames, {
	accept: [
		{
			description: "a state variable named after its property, read alone",
			code: `[data-component="card"] { --s-padding-inline: var(--t-space-4); padding-inline: var(--s-padding-inline); }`,
		},
		{
			description: "the calculation in the default",
			code: `[data-component="card"] { --s-margin-block: calc(var(--t-space-4) / 2); margin-block: var(--s-margin-block); }`,
		},
		{
			description: "longhands in their own slots of a shorthand",
			code: `
				[data-component="card"] {
					--s-border-width: 1px;
					--s-border-color: black;
					--s-outline-color: blue;
					--s-padding-top: 0;
					border: var(--s-border-width) solid var(--s-border-color);
					outline: 2px solid var(--s-outline-color);
					padding: var(--s-padding-top) 0;
				}
			`,
		},
		{
			description: "a state variable reading another in its default",
			code: `
				[data-component="button"] {
					--s-background-color: black;
					--s-color: contrast-color(var(--s-background-color));
					background-color: var(--s-background-color);
					color: var(--s-color);
				}
			`,
		},
		{
			description: "a fallback and a read in another variable's fallback",
			code: `[data-component="button"] { --s-color: red; color: var(--s-color, black); fill: var(--t-fill, var(--s-fill)); }`,
		},
		{
			description: "a part variable named after its part and property",
			code: `
				[data-component="button"] {
					--p-icon-inline-size: 16px;
					&[data-size="small"] { --p-icon-inline-size: 12px; }
				}
				@scope ([data-component="button"]) to ([data-component]) {
					[data-part="icon"] { inline-size: var(--p-icon-inline-size); }
				}
			`,
		},
		{
			description: "a part's pseudo-element variable",
			code: `
				[data-component="tabs"] { --p-tab-after-opacity: 0; }
				@scope ([data-component="tabs"]) to ([data-component]) {
					[data-part="tab"]::after { opacity: var(--p-tab-after-opacity); }
				}
			`,
		},
		{
			description: "a part's own variable for its pseudo-element",
			code: `
				@scope ([data-component="tabs"]) to ([data-component]) {
					[data-part="tab"] {
						--p-after-block-size: 0;
						&[aria-selected="true"] { --p-after-block-size: 2px; }
						&::after { block-size: var(--p-after-block-size); }
					}
				}
			`,
		},
		{
			description: "a word in a property the shorthand table doesn't list, left alone",
			code: `[data-component="card"] { --s-shadow-color: black; box-shadow: 0 0 4px var(--s-shadow-color); }`,
		},
		{
			description: "a vendor's property read by the unprefixed name",
			code: `[data-component="card"] { --s-line-clamp: 2; -webkit-line-clamp: var(--s-line-clamp); }`,
		},
		{
			description: "privates and component variables, which other rules name",
			code: `[data-component="card"] { --_gap: 1rem; padding: var(--_gap); color: var(--c-card-color); }`,
		},
		{
			description: "content under a part, and its pseudo-element, reading the part's variables",
			code: `
				[data-component="code-block"] { --p-code-line-gutter: none; --p-code-line-gutter-size: 1ch; }
				@scope ([data-component="code-block"]) to ([data-component]) {
					[data-part="code"] {
						.line::before { content: var(--p-code-line-gutter); min-inline-size: var(--p-code-line-gutter-size); }
					}
				}
			`,
		},
		{
			description: "a part variable whose part can't be told, which part-variables reports",
			code: `
				[data-component="button"] { --p-glyph-size: 1em; }
				@scope ([data-component="button"]) to ([data-component]) {
					[data-part="icon"] { inline-size: var(--p-glyph-size); }
				}
			`,
		},
	],
	reject: [
		{
			description: "named after a different property",
			code: `[data-component="card"] { --s-gap: var(--t-space-4); padding-inline: var(--s-gap); }`,
			warnings: [
				{
					message: name("--s-gap", "padding-inline", "--s-padding-inline"),
					line: 1,
					column: 70,
					endLine: 1,
					endColumn: 82,
				},
			],
		},
		{
			description: "a name that isn't a property, with a prefix inside",
			code: `
				[data-component="button"] {
					--s-text-color: red;
					--s-parts-background-color: white;
					color: var(--s-text-color);
					background-color: var(--s-parts-background-color);
				}
			`,
			warnings: [
				{
					message: name("--s-text-color", "color", "--s-color"),
					line: 4,
					column: 9,
					endLine: 4,
					endColumn: 28,
				},
				{
					message: name("--s-parts-background-color", "background-color", "--s-background-color"),
					line: 5,
					column: 20,
					endLine: 5,
					endColumn: 51,
				},
			],
		},
		{
			description: "wrapped in a calculation at the binding",
			code: `[data-component="card"] { --s-margin-block: var(--t-space-4); margin-block: calc(var(--s-margin-block) / 2); }`,
			warnings: [
				{
					message: inFunction("--s-margin-block", "calc()", "margin-block", "--s-margin-block"),
					line: 1,
					column: 77,
					endLine: 1,
					endColumn: 108,
				},
			],
		},
		{
			description: "inside a function, and not a property name",
			code: `[data-component="toggle"] { --s-scale: 0; transform: scaleX(var(--s-scale)); }`,
			warnings: [
				{
					message: inFunction("--s-scale", "scaleX()", "transform", "--s-transform"),
					line: 1,
					column: 54,
					endLine: 1,
					endColumn: 76,
				},
			],
		},
		{
			description: "logical names in a physical shorthand's slots",
			code: `[data-component="card"] { --s-padding-block: 0; --s-padding-inline: 0; padding: var(--s-padding-block) var(--s-padding-inline); }`,
			warnings: [
				{ message: slot("--s-padding-block", "padding"), line: 1, column: 81, endLine: 1, endColumn: 127 },
				{ message: slot("--s-padding-inline", "padding"), line: 1, column: 81, endLine: 1, endColumn: 127 },
			],
		},
		{
			description: "a part variable named after another property",
			code: `
				[data-component="button"] {
					--p-icon-size: 16px;
					&[data-size="small"] { --p-icon-size: 12px; }
				}
				@scope ([data-component="button"]) to ([data-component]) {
					[data-part="icon"] { inline-size: var(--p-icon-size); }
				}
			`,
			warnings: [
				{
					message: name("--p-icon-size", "inline-size", "--p-icon-inline-size", "part variable"),
					line: 6,
					column: 36,
					endLine: 6,
					endColumn: 54,
				},
			],
		},
		{
			description: "one finding for a selector list's declaration",
			code: `[data-component="card"], [data-component="panel"] { --s-gap: 0; padding: var(--s-gap); }`,
			warnings: [
				{
					message: name("--s-gap", "padding", "--s-padding"),
					line: 1,
					column: 74,
					endLine: 1,
					endColumn: 86,
				},
			],
		},
		{
			description: "a part's own variable for its pseudo-element, named after another property",
			code: `
				@scope ([data-component="tabs"]) to ([data-component]) {
					[data-part="tab"] {
						--p-after-size: 0;
						&[aria-selected="true"] { --p-after-size: 2px; }
						&::after { block-size: var(--p-after-size); }
					}
				}
			`,
			warnings: [
				{
					message: name("--p-after-size", "block-size", "--p-after-block-size", "part variable"),
					line: 5,
					column: 26,
					endLine: 5,
					endColumn: 45,
				},
			],
		},
	],
});
