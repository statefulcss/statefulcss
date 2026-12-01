export { checkComponentNames, componentNames } from "./checks/component-names.js";
export { checkComponentVariableOwners, componentVariableOwners } from "./checks/component-variable-owners.js";
export { checkQueryVariableOwners, queryVariableOwners } from "./checks/query-variable-owners.js";
export type { Finding } from "./checks/finding.js";
export {
	type AttributeFacts,
	type Cause,
	type ComponentFacts,
	type ComponentVariableRead,
	type ComponentVariableWrite,
	type ContainerFacts,
	type DocFacts,
	type ElementRef,
	factsOf,
	type FileFacts,
	type Isolation,
	type Location,
	type RootBlock,
	type RootIdentity,
	type SlotFacts,
	type TokenFacts,
	type NotRead,
	type PartFacts,
	type PseudoStateFacts,
	type QueryValue,
	type QueryVariableFacts,
	type QueryWrite,
	type StyleQueryFacts,
} from "./facts.js";
export { listFiles } from "./files.js";
export {
	componentAt,
	type ComponentRef,
	isDefinition,
	joinGraph,
	namesComponent,
	type ProjectComponent,
	type ProjectGraph,
	type Use,
} from "./graph.js";
export { parseFile } from "./parse.js";
export { factsFromText, openProject, type OpenOptions, type Project } from "./project.js";
