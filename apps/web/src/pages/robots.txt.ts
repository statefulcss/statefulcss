import type { APIRoute } from "astro";

import { isProductionSite, legalPaths, siteConfig, toAbsoluteUrl } from "@config/site";

export const GET: APIRoute = () => {
	const body = [
		"User-agent: *",
		...(isProductionSite
			? [
					"Allow: /",
					"",
					// Keep search crawlers free to read noindex. Restrict training and archival crawlers separately.
					...[
						"GPTBot",
						"ClaudeBot",
						"Google-Extended",
						"CCBot",
						"meta-externalagent",
						"Applebot-Extended",
						"Bytespider",
						"Amazonbot",
						"ia_archiver",
						"archive.org_bot",
					].map((bot) => `User-agent: ${bot}`),
					...legalPaths.map((path) => `Disallow: ${path.slice(0, -1)}`),
				]
			: ["Disallow: /"]),
		"",
		`Sitemap: ${toAbsoluteUrl(siteConfig.sitemapPath).href}`,
		"",
	].join("\n");

	return new Response(body, {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
		},
	});
};
