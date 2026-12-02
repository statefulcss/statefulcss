import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { Location } from "../facts.js";
import { openProject } from "../project.js";
import { componentVariableOwners } from "./component-variable-owners.js";
import { queryVariableOwners } from "./query-variable-owners.js";

// One folder for each case, each a project with its own config.
const fixtures = fileURLToPath(new URL("../../fixtures/variable-owners/", import.meta.url));

const place = (at: Location): string => `${at.file}:${at.line}:${at.column}`;

/** One check's findings in a project, short: place, and the other places. */
async function findingsIn(fixture: string, check: string): Promise<string[]> {
	const project = await openProject({ folder: path.join(fixtures, fixture) });
	return project
		.findings()
		.filter((finding) => finding.check === check)
		.map((finding) => [place(finding.at), ...finding.related.map((other) => place(other.at))].join(" "));
}

describe("component-variable-owners", () => {
	it.each([
		// `tab` reads the name that starts with `tab-list`.
		["c-two-readers", ["tab-list.css:2:2 tab.css:2:2"]],
		// Scoped blocks keep the styles apart, but a variable is global.
		["c-scoped-same-name", ["a/Card.astro:4:3 b/Card.astro:4:3"]],
		// One finding for the pair, with every name it shares.
		["c-several-names", ["a.css:2:2 b.css:2:2 b.css:3:2"]],
		// One finding for each pair.
		["c-three-readers", ["a.css:2:2 b.css:2:2", "a.css:2:2 c.css:2:2", "b.css:2:2 c.css:2:2"]],
		// A CSS Module hashes the class, not the variable.
		["c-hashed-class-roots", ["a.module.css:2:2 b.module.css:2:2"]],
		["c-two-components-in-one-file", ["a.css:2:2 a.css:6:2"]],
		// A SCSS fallback doesn't hide the name written whole before it.
		["c-scss-fallback", ["tab-list.scss:2:2 tab.scss:3:2"]],
		// A tag above the class's scope names its rules too.
		["c-tag-above-class-scope", ["badge.css:2:2 card.css:8:2"]],
		// A tag on the class's first rule names its scope too.
		["c-tagged-class-scope", ["badge.css:2:2 button.css:10:3"]],
		// An ordinary comment between the tag and the class doesn't hide the tag.
		["c-tag-above-comment", ["a.css:4:2 b.css:2:2"]],
	])("reports %s", async (fixture, expected) => {
		expect(await findingsIn(fixture, componentVariableOwners)).toEqual(expected);
	});

	it.each([
		// Setting another component's variable is what writing is for.
		"c-two-writers",
		// Blocks of one file with one name are one component.
		"c-one-component-many-reads",
		// A file that styles another file's component's parts isn't a second component.
		"c-scope-without-root-block",
		// Under attribute roots, an untagged class is no component.
		"c-utility-class",
		// Even in the component's own file, beside its root block.
		"c-untagged-class-beside-root",
		// What :global() selects belongs to no component.
		"c-global-selection",
		// Nor does a scope whose root is an untagged class.
		"c-untagged-class-scope",
	])("doesn't report %s", async (fixture) => {
		expect(await findingsIn(fixture, componentVariableOwners)).toEqual([]);
	});

	it("names the two components and the shared names, and says the fix", async () => {
		const project = await openProject({ folder: path.join(fixtures, "c-several-names") });
		const [finding] = project.findings();
		expect(finding?.severity).toBe("error");
		expect(finding?.message).toBe(
			'The components "card" and "panel" both read --c-card-gap and --c-card-padding. A component variable belongs to one component, so setting one changes both. Rename them in the component they don\'t belong to.',
		);
		expect(finding?.related.map((one) => one.message)).toEqual([
			'Also read by "panel".',
			'Also read by "panel".',
		]);
	});

	it("asks to rename a component when both have the same name", async () => {
		const project = await openProject({ folder: path.join(fixtures, "c-scoped-same-name") });
		const finding = project.findings().find((one) => one.check === componentVariableOwners);
		expect(finding?.message).toMatch(
			/^Two components named "card" both read --c-card-gap\..* Rename one of the components, and this variable with it\.$/,
		);
	});
});

describe("query-variable-owners", () => {
	it.each([
		["q-two-writers", ["tab.css:2:2 tabs.css:2:2"]],
		["q-component-and-global", ["page.css:2:2 tabs.css:2:2"]],
		// Every file a global element writes it in is named, the first owner's too.
		["q-global-files-first", ["a.css:2:2 b.css:2:2 c.css:2:2"]],
		// An untagged class first in a list doesn't hide the component after it.
		["q-untagged-class-first-in-list", ["a.css:3:2 b.css:2:2"]],
		["c-tagged-class-scope", ["badge.css:3:2 button.css:11:3"]],
		["c-tag-above-class-scope", ["badge.css:3:2 card.css:9:2"]],
	])("reports %s", async (fixture, expected) => {
		expect(await findingsIn(fixture, queryVariableOwners)).toEqual(expected);
	});

	it.each([
		// Any number of components may ask about it.
		"q-many-readers",
		// One component writes it on its root and on a part.
		"q-root-and-part",
		// Global elements alone are the page's own settings.
		"q-only-global",
		// Under attribute roots, an untagged class is no component, even beside the component's root block.
		"q-untagged-class-beside-root",
	])("doesn't report %s", async (fixture) => {
		expect(await findingsIn(fixture, queryVariableOwners)).toEqual([]);
	});

	it("names every writer and says the fix", async () => {
		const project = await openProject({ folder: path.join(fixtures, "q-component-and-global") });
		const [finding] = project.findings();
		expect(finding?.message).toBe(
			'A global element and "tabs" both write --q-tabs-blocked. A query variable inherits, so an element can get its answer from the wrong one. Only the component it belongs to should write it.',
		);
		expect(finding?.related.map((one) => one.message)).toEqual(['Also written by "tabs".']);
	});
});

describe("the checks setting", () => {
	it('runs no "off" check, makes a "warning" check\'s findings warnings, and keeps an "error" check\'s', async () => {
		const project = await openProject({
			folder: fileURLToPath(new URL("../../fixtures/checks-setting/", import.meta.url)),
		});
		expect(project.findings().map((finding) => [finding.check, finding.severity])).toEqual([
			["component-variable-owners", "warning"],
			["query-variable-owners", "error"],
		]);
	});
});
