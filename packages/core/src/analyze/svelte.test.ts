import { defaults } from "@statefulcss/config";
import html from "postcss-html";
import { describe, expect, it } from "vitest";

import { analyze } from "../index.js";

// A Svelte component's stylesheet is its top-level `<style>`. The compiler adds the file's class to its selectors,
// except those written in `:global()` or a `:global { }` block. It leaves an `@scope` prelude and limit as written,
// so a limit is `to ([data-component])`, as in Vue's scoped blocks. A `<style>` inside an element or a block ships
// as a plain tag.
function parseSvelte(markup: string) {
	const parseHTML = html.parse;
	if (!parseHTML) throw new Error("postcss-html has no parser");
	return parseHTML(`<script>\n\tlet { title } = $props();\n</script>\n${markup}`, {
		from: "/project/src/lib/Card.svelte",
	});
}

const sheetsOf = (markup: string) => analyze(parseSvelte(markup), defaults).sheets.map((sheet) => sheet.kind);

describe("Svelte files", () => {
	it("reads the top-level <style> as a scoped sheet that leaves @scope limits as written", () => {
		const model = analyze(
			parseSvelte(`<div data-component="card"></div>
				<style>
					[data-component="card"] { color: red; }
					@scope ([data-component="card"]) to ([data-component]) { [data-part="title"] { margin: 0; } }
				</style>`),
			defaults,
		);
		expect(model.sheets).toEqual([{ kind: "scoped", scopesLimits: false }]);
		expect(model.scopes.map((scope) => [scope.sheet, scope.limitIsComponents])).toEqual([[0, true]]);
		expect(model.components.map((component) => component.sheet)).toEqual([0]);
	});

	it("reads the top-level <style> as scoped whatever its attributes", () => {
		expect(sheetsOf(`<div></div><style lang="scss">.card { color: red; }</style>`)).toEqual(["scoped"]);
		// Svelte ignores `module`; it still adds the file's class.
		expect(sheetsOf(`<div></div><style module>.card { color: red; }</style>`)).toEqual(["scoped"]);
	});

	it("reads a <style> inside an element or a block as plain", () => {
		expect(sheetsOf(`<div></div><svelte:head><style>.card { color: red; }</style></svelte:head>`)).toEqual([
			"plain",
		]);
		expect(sheetsOf(`<div class="card"><style>.card { color: red; }</style></div>`)).toEqual(["plain"]);
		expect(sheetsOf(`{#if open}<style>.card { color: red; }</style>{/if}`)).toEqual(["plain"]);
	});

	it("tells the top-level <style> from a nested one in the same file", () => {
		expect(
			sheetsOf(`<svelte:head><style>.page { color: red; }</style></svelte:head>
				<div class="card"></div>
				<style>.card { color: red; }</style>`),
		).toEqual(["plain", "scoped"]);
	});

	it("reads markup that only looks open as the top level", () => {
		// Nothing after the <style> closes the `<p>`. Svelte rejects the file, but core doesn't guess a nesting.
		expect(sheetsOf(`<p>Intro<style>.card { color: red; }</style>`)).toEqual(["scoped"]);
		// A `>` or a `<` inside a `{…}` value isn't a tag.
		expect(
			sheetsOf(`<button onclick={() => count > 1 && reset()}>{a < b ? "<div>" : ""}</button>
				<style>.card { color: red; }</style>`),
		).toEqual(["scoped"]);
		// Void and self-closed elements open nothing.
		expect(sheetsOf(`<img src="a.png"><Icon name="x" /><br><style>.card { color: red; }</style>`)).toEqual([
			"scoped",
		]);
	});
});
