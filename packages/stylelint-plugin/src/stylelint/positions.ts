// Core's places, turned into what Stylelint reports with: a node, and an index and end index inside that node's
// source text. The node is one of the copy core read, which is the code Stylelint parsed for this run of the rules.
import { writtenRange } from "@statefulcss/core";
import type { Node } from "postcss";

import type { Place } from "../rules/rule.js";

/** Where Stylelint reports: a node, and the offsets in its source text. Without offsets, the whole node. */
export interface Span {
	readonly node: Node;
	readonly index?: number;
	readonly endIndex?: number;
}

export function spanOf(place: Place): Span {
	const node: Node = place.node;
	const written =
		"index" in place
			? place
			: "part" in place && place.part !== undefined && place.node.type === "decl"
				? { node: place.node, part: place.part }
				: undefined;
	// A place the file's own text can't confirm is reported on its whole node.
	const range = written && writtenRange(written);
	return range ? { node, ...range } : { node };
}
