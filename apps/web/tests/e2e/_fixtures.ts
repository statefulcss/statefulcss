import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseFrontmatter } from "@astrojs/markdown-remark";

const SITEMAP_PATH = resolve(process.cwd(), "dist/sitemap-0.xml");

function loadSitemap(): string[] {
	let xml: string;
	try {
		xml = readFileSync(SITEMAP_PATH, "utf8");
	} catch (error) {
		throw new Error(`Could not read ${SITEMAP_PATH}. Run \`pnpm build\` before running e2e tests.`, {
			cause: error,
		});
	}
	return Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1] ?? "").sort();
}

/** The production origin the default build is made for. */
export const SITE_URL = "https://statefulcss.com";

/** Public, indexable routes from the built sitemap. */
export const sitemapUrls = loadSitemap();
export const legalRoutes = ["/legal-notice/", "/privacy-policy/"];
// Keep non-indexable pages in the accessibility, layout and link checks.
export const routes = [...sitemapUrls.map((url) => new URL(url).pathname), ...legalRoutes].sort();

/** Read the source independently of the sitemap so a missing guide still fails tests. */
export const guides = globSync("**/*.{md,mdx}", { cwd: "src/content/docs" }).map((file) => {
	const { frontmatter, content } = parseFrontmatter(readFileSync(resolve("src/content/docs", file), "utf8"));
	return {
		path: "/docs/" + file.replace(/\.mdx?$/, "") + "/",
		published: frontmatter.status === "published",
		placeholder: frontmatter.placeholder === true,
		hasBody: Boolean(content.trim()),
	};
});

export const placeholders = new Set(guides.filter((guide) => guide.placeholder).map((guide) => guide.path));

/** Any path that does not exist, to exercise the 404 page. */
export const missingRoute = "/this-page-does-not-exist/";
