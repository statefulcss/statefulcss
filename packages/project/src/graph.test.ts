import { defaults } from "@statefulcss/config";
import { describe, expect, it } from "vitest";

import { joinGraph } from "./graph.js";
import { factsFromText } from "./project.js";

const graphOf = async (files: Record<string, string>) =>
	joinGraph(
		"/project",
		defaults,
		await Promise.all(
			Object.entries(files).map(([file, text]) =>
				factsFromText("/project", `/project/${file}`, text, defaults),
			),
		),
	);

describe("joinGraph, variables", () => {
	it("indexes every --c-* with the components that read it and write it", async () => {
		const graph = await graphOf({
			"card.css": '[data-component="card"] { --c-button-padding: 2rem; gap: var(--c-card-gap); }',
			"button.css": '[data-component="button"] { padding: var(--c-button-padding, 1rem); }',
		});
		expect(graph.componentVariables).toEqual([
			{
				name: "--c-button-padding",
				readers: [{ component: { file: "button.css", index: 0 }, at: expect.objectContaining({ line: 1 }) }],
				writers: [{ component: { file: "card.css", index: 0 }, at: expect.objectContaining({ line: 1 }) }],
			},
			{
				name: "--c-card-gap",
				readers: [{ component: { file: "card.css", index: 0 }, at: expect.objectContaining({ line: 1 }) }],
				writers: [],
			},
		]);
	});

	it("indexes every --q-* with who writes it, a global element included, and who queries it", async () => {
		const graph = await graphOf({
			"tabs.css": '[data-component="tabs"] { --q-tabs-blocked: false; }',
			"page.css": ":root { --q-tabs-blocked: true; }",
			"tab.css": '[data-component="tab"] { @container style(--q-tabs-blocked: true) { opacity: 0.5; } }',
		});
		const [blocked] = graph.queryVariables;
		expect(graph.queryVariables).toHaveLength(1);
		expect(blocked?.writers.map((use) => use.component)).toEqual([undefined, { file: "tabs.css", index: 0 }]);
		expect(blocked?.readers.map((use) => use.component)).toEqual([{ file: "tab.css", index: 0 }]);
	});

	it("lists who names a --q-* under @queries, and leaves out an untagged class's comment", async () => {
		const tab = [
			"/**",
			" * Tab",
			" * @queries --q-tabs-blocked --q-tabs-open --t-color",
			" */",
			'[data-component="tab"] { opacity: 1; }',
		].join("\n");
		const graph = await graphOf({
			"tab.css": tab,
			"note.css": "/**\n * Note\n * @queries --q-tabs-blocked\n */\n.note { opacity: 1; }",
		});
		expect(
			graph.queryVariables.map((variable) => [
				variable.name,
				variable.writers,
				variable.listedBy.map((use) => [use.component, use.at.line, use.at.endLine]),
			]),
		).toEqual([
			["--q-tabs-blocked", [], [[{ file: "tab.css", index: 0 }, 1, 4]]],
			["--q-tabs-open", [], [[{ file: "tab.css", index: 0 }, 1, 4]]],
		]);
	});

	it("decides whether a doc comment counts by the rule right after it", async () => {
		const listed = async (text: string) =>
			(await graphOf({ "card.css": text })).queryVariables
				.filter((variable) => variable.listedBy.length > 0)
				.map((variable) => variable.name);
		// Under attribute roots, a comment above an untagged class names no component, even when a later tag does.
		expect(
			await listed(
				"/** Card\n * @queries --q-x\n */\n.card { color: red; }\n/** Tagged\n * @component card\n * @queries --q-y\n */\n.card { color: red; }",
			),
		).toEqual([]);
		// A comment right above an attribute root counts, whatever the component's other blocks are.
		expect(
			await listed(
				'.card { color: red; }\n/** Card\n * @queries --q-x\n */\n[data-component="card"] { color: red; }',
			),
		).toEqual(["--q-x"]);
	});

	it("indexes every container with who declares it, and every token with its places", async () => {
		const graph = await graphOf({
			"page-columns.css": '[data-component="page-columns"] { container: page-columns / inline-size; }',
			"layout.css": "main { container-name: page-columns; }",
			"tokens.css":
				':root { --t-space-1: 4px; }\n[data-theme="dark"] { --t-space-1: 5px; }\n[data-theme="a"], [data-theme="b"] { --t-space-1: 6px; }',
		});
		expect(
			graph.containers.map((one) => [one.name, one.declaredBy.map((use) => [use.component, use.at.file])]),
		).toEqual([
			[
				"page-columns",
				[
					[undefined, "layout.css"],
					[{ file: "page-columns.css", index: 0 }, "page-columns.css"],
				],
			],
		]);
		expect(
			graph.tokens.map((one) => [one.name, one.declaredAt.map((at) => `${at.file}:${at.line}`)]),
		).toEqual([["--t-space-1", ["tokens.css:1", "tokens.css:2", "tokens.css:3"]]]);
	});

	it("keeps a component's own doc and identity beside an untagged class of its name", async () => {
		const graph = await graphOf({
			"card.css": [
				"/** Helper */",
				".card { display: flex; }",
				"/**",
				" * Card",
				" * @queries --q-layout-wide",
				" */",
				'[data-component="card"] { display: grid; }',
			].join("\n"),
		});
		const card = graph.components.find((one) => one.name === "card")?.whole;
		expect([card?.identity, card?.nameFrom, card?.doc?.title]).toEqual([
			{ kind: "attribute", value: "card" },
			"attribute",
			"Card",
		]);
		expect(graph.queryVariables.map((one) => [one.name, one.listedBy.length])).toEqual([
			["--q-layout-wide", 1],
		]);
	});
});
