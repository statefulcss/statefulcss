import type { AstroIntegration } from "astro";
import { appendFile } from "node:fs/promises";
import { isProductionSite, legalPaths, legalRobots } from "../src/config/site";

export const methodologySignal = isProductionSite
	? "  Content-Signal: search=yes, ai-input=yes, ai-train=yes"
	: "";

/** Scope permission to methodology content, never the entire origin. */
export default function contentPolicy(): AstroIntegration {
	return {
		name: "content-policy",
		hooks: {
			"astro:build:done": async ({ dir }) => {
				const rules = legalPaths.map(
					(path) => `
${path}*
  Cache-Control: private, no-store
  X-Robots-Tag: ${legalRobots}
  Content-Signal: search=no, ai-input=no, ai-train=no
`,
				);
				if (isProductionSite) {
					for (const path of ["/", "/docs/*"]) {
						rules.push(`
${path}
${methodologySignal}
`);
					}
				}
				await appendFile(new URL("_headers", dir), rules.join(""));
			},
		},
	};
}
