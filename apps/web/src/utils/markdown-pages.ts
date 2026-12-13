import { getCollection } from "astro:content";
import { siteConfig, toCanonicalUrl } from "@config/site";
import { getRulePath } from "@loaders/lint-rules";
import { getDocs, getDocsPath, lintRulesIndex } from "./content";

interface Page {
	path: string;
	title: string;
	summary: string;
	section: "Overview" | "Documentation" | "Lint rules";
	body: string;
	mdx?: boolean;
}

/** One inventory for the static endpoints, HTML alternates and llms.txt. */
let inventory: ReturnType<typeof collectPages> | undefined;
export function getMarkdownPages() {
	// Keep edits live in development. A static build shares the inventory across all pages.
	// eslint-disable-next-line turbo/no-undeclared-env-vars -- Astro provides DEV.
	if (import.meta.env.DEV) return collectPages();
	return (inventory ??= collectPages());
}

async function collectPages() {
	const docs = (await getDocs()).filter(
		({ data, body }) => data.status === "published" && !data.placeholder && body?.trim(),
	);
	const rules = (await getCollection("lintRules")).sort((a, b) => a.data.order - b.data.order);
	const pages: Page[] = [
		{
			path: "/",
			title: siteConfig.name,
			summary: siteConfig.description,
			section: "Overview",
			body: `${siteConfig.tagline}\n\n${siteConfig.heroDescription}\n\n[Read the introduction](/docs/introduction/)`,
		},
	];
	for (const { id, data, body, filePath } of docs.sort((a, b) => a.id.localeCompare(b.id))) {
		pages.push({
			path: getDocsPath(id),
			title: data.title,
			summary: data.summary,
			section: "Documentation",
			body: body ?? "",
			mdx: filePath?.endsWith(".mdx"),
		});
	}
	pages.push({
		...lintRulesIndex,
		section: "Documentation",
		body: [
			"| Rule | Checks | Severity | Fixable |",
			"| --- | --- | --- | --- |",
			...rules.map(
				({ id, data }) =>
					`| [${data.title}](${getRulePath(id)}) | ${data.summary.replaceAll("|", "\\|")} | ${data.severity} | ${data.fixable ? "yes" : "no"} |`,
			),
		].join("\n"),
	});
	for (const { id, data, body } of rules) {
		pages.push({
			path: getRulePath(id),
			title: data.title,
			summary: data.summary,
			section: "Lint rules",
			body: `Severity: ${data.severityText}. Fixable: ${data.fixable ? "yes" : "no"}.\n\n${body ?? ""}`,
		});
	}
	const entries = pages.map((page) => {
		const url = toCanonicalUrl(page.path);
		return { ...page, url, markdownUrl: url + "index.md" };
	});
	const byUrl = new Map(entries.map((page) => [page.url, page]));
	if (byUrl.size !== entries.length) throw new Error("Duplicate Markdown export URL");
	return byUrl;
}

export type MarkdownPage = Page & { url: string; markdownUrl: string };
