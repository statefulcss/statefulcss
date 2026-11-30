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
});
