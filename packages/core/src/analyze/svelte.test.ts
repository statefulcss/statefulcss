import { defaults } from "@statefulcss/config";
import html from "postcss-html";
import { describe, expect, it } from "vitest";

import { analyze } from "../index.js";

// Svelte scopes a component's `<style>` to the elements written in its file: its compiler adds the file's class to
// every selector. It leaves an `@scope` prelude and limit as written, so a limit is `to ([data-component])`, as in
// Vue's scoped blocks.
function parseSvelte(styles: string) {
	const parseHTML = html.parse;
	if (!parseHTML) throw new Error("postcss-html has no parser");
	return parseHTML(
		`<script>\n\tlet { title } = $props();\n</script>\n<div data-component="card"></div>\n${styles}`,
		{
			from: "/project/src/lib/Card.svelte",
		},
	);
}

describe("Svelte files", () => {
	it("reads a <style> block as a scoped sheet that leaves @scope limits as written", () => {
		const model = analyze(
			parseSvelte(`<style>
				[data-component="card"] { color: red; }
				@scope ([data-component="card"]) to ([data-component]) { [data-part="title"] { margin: 0; } }
			</style>`),
			defaults,
		);
		expect(model.sheets).toEqual([{ kind: "scoped", scopesLimits: false }]);
		expect(model.scopes.map((scope) => [scope.sheet, scope.limitIsComponents])).toEqual([[0, true]]);
		expect(model.components.map((component) => component.sheet)).toEqual([0]);
	});

	it('reads a <style lang="scss"> block as scoped too', () => {
		const model = analyze(
			parseSvelte(`<style lang="scss">[data-component="card"] { color: red; }</style>`),
			defaults,
		);
		expect(model.sheets).toEqual([{ kind: "scoped", scopesLimits: false }]);
	});
});
