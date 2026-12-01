// The site is the real project the Stateful CSS tools are built against. Its whole graph, as the CLI and later
// commands read it, is kept as a snapshot: a change in what the tools read from the site, or in the site's styles,
// shows up here as a diff to look at. After a style change that's meant, update it with `pnpm test -u`.
import { fileURLToPath } from "node:url";

import { openProject } from "@statefulcss/project";
import { expect, it } from "vitest";

const site = fileURLToPath(new URL("../..", import.meta.url));

it("reads the site's graph as the snapshot says", async () => {
	const project = await openProject({ folder: site });
	// The folder is where this checkout sits, which differs from machine to machine; every path inside is from it.
	const graph = { ...project.graph, folder: "." };
	await expect(`${JSON.stringify(graph, null, "\t")}\n`).toMatchFileSnapshot(
		"__snapshots__/statefulcss-graph.json",
	);
	expect(project.findings()).toEqual([]);
});
