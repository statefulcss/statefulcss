// The graph: every file's facts, joined by name. Joining is a few maps over small records, so it's redone whole
// whenever a file's facts change.
import type { Settings } from "@statefulcss/config";

import type { ComponentFacts, FileFacts, Location, RootBlock } from "./facts.js";

/**
 * Whether a root block names a component under the settings. With attribute roots, a class names a component only
 * when an `@component` tag says so: `.visually-hidden` in a utilities file is no component.
 */
export function namesComponent(block: RootBlock, settings: Settings): boolean {
	return !(settings.componentRoot === "attribute" && block.identity.kind === "class" && !block.tagged);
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

/** Someone using a name: a component, or a global element when `component` is undefined. */
export interface Use {
	readonly component: ComponentRef | undefined;
	readonly at: Location;
}

export interface ProjectGraph {
	/** Absolute. Every file's path is from here. */
	readonly folder: string;
	readonly settings: Settings;
	/** By path. */
	readonly files: readonly FileFacts[];
	/** By name. */
	readonly components: readonly ProjectComponent[];
	/** Every `--c-*` name, by name, with the components that read it and the components that write it. */
	readonly componentVariables: readonly {
		readonly name: string;
		readonly readers: readonly Use[];
		readonly writers: readonly Use[];
	}[];
	/**
	 * Every `--q-*` name, by name, with who writes it, who asks about it with a style query, and whose doc comment
	 * lists it under `@queries`.
	 */
	readonly queryVariables: readonly {
		readonly name: string;
		readonly writers: readonly Use[];
		readonly readers: readonly Use[];
		readonly listedBy: readonly Use[];
	}[];
	/** Every container name, by name, with who declares it: a component, or a global element. */
	readonly containers: readonly { readonly name: string; readonly declaredBy: readonly Use[] }[];
	/** Every `--t-*` name, by name, with every place a global element declares it, in any theme. */
	readonly tokens: readonly { readonly name: string; readonly declaredAt: readonly Location[] }[];
}

export function joinGraph(folder: string, settings: Settings, unsorted: readonly FileFacts[]): ProjectGraph {
	const files = [...unsorted].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	const byName = new Map<string, ComponentRef[]>();
	for (const facts of files) {
		facts.components.forEach((component, index) => {
			if (!component.rootBlocks.some((block) => namesComponent(block, settings))) return;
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
	const componentVariables = new Index(["readers", "writers"]);
	const queryVariables = new Index(["writers", "readers", "listedBy"]);
	const containers = new Index(["declaredBy"]);
	const tokens = new Map<string, Location[]>();
	// Under attribute roots, a class with no `@component` tag names no component: what it reads and writes is no one's.
	const named = (use: { untaggedClass?: true }) =>
		!(use.untaggedClass && settings.componentRoot === "attribute");
	for (const facts of files) {
		facts.components.forEach((component, index) => {
			const ref = { file: facts.path, index };
			for (const read of component.componentVariables.filter(named))
				componentVariables.add(read.name, "readers", ref, read.at);
			for (const write of component.componentVariableWrites.filter(named))
				componentVariables.add(write.name, "writers", ref, write.at);
			for (const variable of component.queryVariables)
				for (const write of variable.writes.filter(named))
					queryVariables.add(variable.name, "writers", ref, write.at);
			for (const query of component.styleQueries.filter(named))
				queryVariables.add(query.name, "readers", ref, query.at);
			if (component.doc && named(component.doc))
				// The index holds `--q-*` names only; another name listed there is still in the doc.
				for (const name of component.doc.queries.filter((one) => one.startsWith("--q-")))
					queryVariables.add(name, "listedBy", ref, component.doc.at);
		});
		for (const container of facts.containers) {
			const index = facts.components.findIndex((component) => component.name === container.component);
			containers.add(
				container.name,
				"declaredBy",
				index === -1 ? undefined : { file: facts.path, index },
				container.at,
			);
		}
		// One declaration for two themes is one place.
		for (const token of facts.tokens) {
			const places = tokens.get(token.name) ?? [];
			if (
				!places.some(
					(at) => at.file === token.at.file && at.line === token.at.line && at.column === token.at.column,
				)
			)
				places.push(token.at);
			tokens.set(token.name, places);
		}
		for (const variable of facts.globalQueryVariables)
			for (const write of variable.writes) queryVariables.add(variable.name, "writers", undefined, write.at);
	}
	return {
		folder,
		settings,
		files,
		components,
		componentVariables: componentVariables.entries() as ProjectGraph["componentVariables"],
		queryVariables: queryVariables.entries() as ProjectGraph["queryVariables"],
		containers: containers.entries() as ProjectGraph["containers"],
		tokens: [...tokens.entries()]
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([name, declaredAt]) => ({ name, declaredAt })),
	};
}

/** Uses of names, by name and by how they're used, in the order they're added. */
class Index<Kind extends string> {
	readonly #names = new Map<string, Record<Kind, Use[]>>();

	constructor(readonly kinds: readonly Kind[]) {}

	add(name: string, kind: Kind, component: ComponentRef | undefined, at: Location): void {
		let uses = this.#names.get(name);
		if (!uses) {
			uses = Object.fromEntries(this.kinds.map((one) => [one, []])) as unknown as Record<Kind, Use[]>;
			this.#names.set(name, uses);
		}
		uses[kind].push({ component, at });
	}

	entries(): ({ name: string } & Record<Kind, Use[]>)[] {
		return [...this.#names.entries()]
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([name, uses]) => ({ name, ...uses }));
	}
}

/**
 * Whether a component in a file defines a component: it has a root block that names one. A file that only styles
 * the parts of a component defined elsewhere, or a plain class under attribute roots, defines none.
 */
export function isDefinition(graph: ProjectGraph, ref: ComponentRef): boolean {
	const component = graph.files.find((facts) => facts.path === ref.file)?.components[ref.index];
	return component?.rootBlocks.some((block) => namesComponent(block, graph.settings)) ?? false;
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
