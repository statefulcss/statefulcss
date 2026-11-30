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

	describe("global CSS in the component's <style>", () => {
		/** Each component's name, sheet kind, root blocks (where they start) and scope count. */
		const read = (css: string) => {
			const model = analyze(
				parseSvelte(`<div data-component="tabs"></div>\n<style>\n${css}\n</style>`),
				defaults,
			);
			return model.components.map((component) => ({
				name: component.name,
				kind: model.sheets[component.sheet]?.kind,
				rootBlocks: component.rootBlocks.map((identity) => identity.at.node.toString().slice(0, 40)),
				scopes: component.scopes.length,
			}));
		};

		it("reads a :global { } block as global CSS, @scope and nesting included", () => {
			expect(
				read(`:global {
	[data-component="tabs"] { color: red; &:hover { color: blue; } }
	@scope ([data-component="tabs"]) to ([data-component]) { [data-part="tab"] { margin: 0; } }
}`),
			).toEqual([{ name: "tabs", kind: "plain", rootBlocks: [expect.any(String)], scopes: 1 }]);
		});

		it("reads :global(root) and :global root as global CSS, with the root's place kept", () => {
			const model = analyze(
				parseSvelte(
					`<div></div>\n<style>\n:global([data-component="tabs"]:hover) { color: red; }\n:global [data-component="card"] [data-part="title"] { color: red; }\n</style>`,
				),
				defaults,
			);
			expect(
				model.components.map((component) => [component.name, model.sheets[component.sheet]?.kind]),
			).toEqual([
				["tabs", "plain"],
				["card", "plain"],
			]);
			const tabs = model.components[0]?.rootBlocks[0]?.at;
			expect(tabs && tabs.node.toString().slice(tabs.index, tabs.endIndex)).toBe('[data-component="tabs"]');
		});

		it("splits the file into scoped and global CSS, as Vue's two blocks", () => {
			expect(
				read(`[data-component="tabs"] { color: red; }
:global { @scope ([data-component="tabs"]) to ([data-component]) { [data-part="tab"] { margin: 0; } } }`),
			).toEqual([
				{ name: "tabs", kind: "scoped", rootBlocks: [expect.any(String)], scopes: 0 },
				{ name: "tabs", kind: "plain", rootBlocks: [], scopes: 1 },
			]);
		});

		it("reads what follows or nests in :global(X) as scoped, as Svelte adds the class there", () => {
			// What a `:global()` ancestor leads to is skipped, as before: an escape.
			expect(read(`:global(body) [data-component="tabs"] { color: red; }`)).toEqual([]);
			expect(
				read(`:global(body) { [data-component="tabs"] { color: red; } }`).map(({ kind }) => kind),
			).toEqual(["scoped"]);
			// `&` stays on the global root (`&:hover`), in `@media` too.
			expect(
				read(
					`:global([data-component="tabs"]) { &:hover { color: red; } @media (width > 1px) { &[data-open] { color: red; } } }`,
				).map(({ kind }) => kind),
			).toEqual(["plain"]);
			// `:global ` with a space makes what's nested in it global too.
			expect(
				read(`:global body { [data-component="tabs"] { color: red; } }`).map(({ kind }) => kind),
			).toEqual(["plain"]);
		});

		it("reads :global only in lowercase, as Svelte does", () => {
			expect(read(`:GLOBAL([data-component="tabs"]) { color: red; }`)).toEqual([]);
		});

		it("keeps the escapes: :global() inside a rule, a scope, a list or part of a compound", () => {
			const css = `[data-component="tabs"] :global([data-part="x"]) { color: red; }
[data-component="tabs"] { :global { [data-part="y"] { color: red; } } }
@scope ([data-component="tabs"]) to ([data-component]) { :global([data-part="z"]) { color: red; } }
:global([data-component="tabs"]), [data-part="tab"] { color: red; }
:global([data-component="tabs"]):hover { color: red; }`;
			expect(read(css).map(({ name, kind }) => [name, kind])).toEqual([["tabs", "scoped"]]);
		});
	});
});
