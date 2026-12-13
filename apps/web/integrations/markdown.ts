import type { AstroIntegration } from "astro";
import { appendFile } from "node:fs/promises";

/** Static response headers come from Workers _headers, not the Astro endpoint's Response.
 * Capture nested slugs in one rule to stay below Cloudflare's 100-rule limit. */
export default function markdownHeaders(origin: string): AstroIntegration {
	return {
		name: "markdown-headers",
		hooks: {
			"astro:build:done": async ({ dir }) => {
				await appendFile(
					new URL("_headers", dir),
					`
/llms.txt
  Content-Type: text/plain; charset=utf-8

/index.md
  Content-Type: text/markdown; charset=utf-8
  Link: <${origin}/>; rel="canonical"

/docs/*/index.md
  Content-Type: text/markdown; charset=utf-8
  Link: <${origin}/docs/:splat/>; rel="canonical"
`,
				);
			},
		},
	};
}
