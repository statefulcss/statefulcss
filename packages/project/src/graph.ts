// The graph: every file's facts, joined by name. Joining is a few maps over small records, so it's redone whole
// whenever a file's facts change.
import type { Settings } from "@statefulcss/config";

import type { ComponentFacts, FileFacts, RootBlock } from "./facts.js";

/**
 * Whether a root block names a component under the settings. With attribute roots, a class names a component only
 * when an `@component` tag says so: `.visually-hidden` in a utilities file is no component.
 */
export function namesComponent(block: RootBlock, component: ComponentFacts, settings: Settings): boolean {
	return !(
		settings.componentRoot === "attribute" &&
		block.identity.kind === "class" &&
		component.nameFrom !== "tag"
	);
}

/** One component in one file: the file's path, and the component's index in its facts. */
export interface ComponentRef {
	readonly file: string;
	readonly index: number;
}

/** Everything the project's files say about one component name. */
export interface ProjectComponent {
	readonly name: string;
	/** The components with a root block for this name, one per file, by path. One, unless the name is used twice. */
	readonly definitions: readonly ComponentRef[];
	/** Its facts, from its one file. Only when there is exactly one definition: with two, the graph doesn't pick. */
	readonly whole: ComponentFacts | undefined;
}

export interface ProjectGraph {
	/** Absolute. Every file's path is from here. */
	readonly folder: string;
	readonly settings: Settings;
	/** By path. */
	readonly files: readonly FileFacts[];
	/** By name. */
	readonly components: readonly ProjectComponent[];
}

export function joinGraph(folder: string, settings: Settings, unsorted: readonly FileFacts[]): ProjectGraph {
	const files = [...unsorted].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	const byName = new Map<string, ComponentRef[]>();
	for (const facts of files) {
		facts.components.forEach((component, index) => {
			if (!component.rootBlocks.some((block) => namesComponent(block, component, settings))) return;
			const definitions = byName.get(component.name) ?? [];
			definitions.push({ file: facts.path, index });
			byName.set(component.name, definitions);
		});
	}
	const components = [...byName.entries()]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([name, definitions]): ProjectComponent => {
			const [only] = definitions;
			return {
				name,
				definitions,
				whole:
					definitions.length === 1 && only
						? files.find((facts) => facts.path === only.file)?.components[only.index]
						: undefined,
			};
		});
	return { folder, settings, files, components };
}

/** The facts a reference points at. */
export function componentAt(
	graph: ProjectGraph,
	ref: ComponentRef,
): { file: FileFacts; component: ComponentFacts } {
	const file = graph.files.find((facts) => facts.path === ref.file);
	const component = file?.components[ref.index];
	if (!file || !component) throw new Error(`No component at ${ref.file}:${ref.index}`);
	return { file, component };
}
