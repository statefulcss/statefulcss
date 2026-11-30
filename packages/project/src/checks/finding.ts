import type { checkIds } from "@statefulcss/config";

import type { Location } from "../facts.js";

/** One problem: a check's id, a severity, a message, a place, and the other places involved. */
export interface Finding {
	readonly check: (typeof checkIds)[number];
	readonly severity: "error" | "warning";
	readonly message: string;
	readonly at: Location;
	/** The other places involved, in the shape editors use for a diagnostic's related information. */
	readonly related: readonly { readonly message: string; readonly at: Location }[];
}
