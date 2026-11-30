import type { Declaration, Rule } from "postcss";
import { describe, expect, it } from "vitest";

import { lineUp, rangeIn, writtenRange } from "./positions.js";
import { parseIn, type Syntax } from "./testing/syntaxes.js";

/** The first rule in a file, and the file's text its offsets count in. */
function firstRule(syntax: Syntax, css: string): { rule: Rule; text: string } {
	const root = parseIn(syntax, css);
	let rule: Rule | undefined;
	root.walkRules((found) => {
		rule ??= found;
	});
	if (!rule) throw new Error("no rule");
	const input = rule.source?.input as { css: string; document?: string } | undefined;
	return { rule, text: input?.document ?? input?.css ?? "" };
}

/** The text a range covers in the file. */
function writtenText(
	rule: Rule | Declaration,
	text: string,
	range: { index: number; endIndex: number },
): string {
	const start = rule.source?.start?.offset ?? 0;
	return text.slice(start + range.index, start + range.endIndex);
}

describe("writtenRange", () => {
	for (const syntax of ["css", "scss", "vue"] as const) {
		it(`finds a selector's piece in the file (${syntax})`, () => {
			const { rule, text } = firstRule(syntax, `.card [data-part="title"] { color: red; }`);
			const index = rule.selector.indexOf("[");
			const range = writtenRange({ node: rule, index, endIndex: rule.selector.length });
			expect(range && writtenText(rule, text, range)).toBe(`[data-part="title"]`);
		});
	}

	it("skips a comment PostCSS left out of the selector", () => {
		const { rule, text } = firstRule("css", `.card /* the title */ .title { color: red; }`);
		const index = rule.selector.indexOf(".title");
		const range = writtenRange({ node: rule, index, endIndex: index + ".title".length });
		expect(range && writtenText(rule, text, range)).toBe(".title");
	});

	it("lines up an SCSS line comment", () => {
		const { rule, text } = firstRule("scss", `.card, // the card\n.title { color: red; }`);
		const index = rule.selector.indexOf(".title");
		const range = writtenRange({ node: rule, index, endIndex: index + ".title".length });
		expect(range && writtenText(rule, text, range)).toBe(".title");
	});

	it("finds either side of a declaration", () => {
		const { rule, text } = firstRule("css", `.card { color :  red /* why */; }`);
		const declaration = rule.first as Declaration;
		const property = writtenRange({ node: declaration, part: "property" });
		const value = writtenRange({ node: declaration, part: "value" });
		expect(property && writtenText(declaration, text, property)).toBe("color");
		expect(value && writtenText(declaration, text, value)).toBe("red /* why */");
	});

	it("gives nothing when the tree no longer matches the file", () => {
		const { rule } = firstRule("css", `.card { color: red; }`);
		rule.selector = ".changed";
		expect(writtenRange({ node: rule, index: 0, endIndex: 3 })).toBeUndefined();
	});
});

describe("lineUp and rangeIn", () => {
	it("map a range in the cleaned-up text to the written text", () => {
		const lined = lineUp(".a  .b", ".a /* x */ .b");
		expect(lined && rangeIn(lined, 4, 6)).toEqual([11, 13]);
	});

	it("give nothing for texts that don't line up", () => {
		expect(lineUp(".a", ".b")).toBeUndefined();
	});
});
