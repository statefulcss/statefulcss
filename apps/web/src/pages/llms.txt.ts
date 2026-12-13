import type { APIRoute } from "astro";
import { siteConfig } from "@config/site";
import { getMarkdownPages } from "@utils/markdown-pages";

export const GET: APIRoute = async () => {
	const pages = await getMarkdownPages();
	const lines = [`# ${siteConfig.name}`, "", `> ${siteConfig.description}`];
	for (const [section, entries] of Map.groupBy(pages.values(), (page) => page.section)) {
		lines.push("", `## ${section}`, "");
		for (const page of entries) {
			const summary = page.path === "/" ? siteConfig.tagline : page.summary;
			lines.push(`- [${page.title}](${page.markdownUrl}): ${summary.replace(/\s+/g, " ")}`);
		}
	}
	return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
