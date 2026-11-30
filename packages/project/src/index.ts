export { checkComponentNames, componentNames } from "./checks/component-names.js";
export type { Finding } from "./checks/finding.js";
export {
	type ComponentFacts,
	factsOf,
	type FileFacts,
	type Isolation,
	type Location,
	type RootBlock,
	type RootIdentity,
	type NotRead,
} from "./facts.js";
export { listFiles } from "./files.js";
export {
	componentAt,
	type ComponentRef,
	joinGraph,
	namesComponent,
	type ProjectComponent,
	type ProjectGraph,
} from "./graph.js";
export { parseFile } from "./parse.js";
export { factsFromText, openProject, type OpenOptions, type Project } from "./project.js";
