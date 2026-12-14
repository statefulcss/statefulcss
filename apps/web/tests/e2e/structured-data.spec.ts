import { expect, test } from "@playwright/test";

import { placeholders, routes, SITE_URL } from "./_fixtures";

interface Node {
	"@type": string;
	"@id": string;
	itemListElement?: { item: string; position: number; name: string }[];
}

const home = SITE_URL + "/";
const author = { "@id": home + "#author" };
const project = { "@id": home + "#project" };
const website = { "@id": home + "#website" };

test("page identities and breadcrumbs agree across the site", async ({ request, page: browser }) => {
	const urls = new Set(routes.map((route) => SITE_URL + route));

	for (const route of routes) {
		const url = SITE_URL + route;
		const html = await (await request.get(route)).text();
		const { data, authorName, image } = await browser.evaluate((source) => {
			const doc = new DOMParser().parseFromString(source, "text/html");
			return {
				data: JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "null"),
				authorName: doc.querySelector('meta[name="author"]')?.getAttribute("content"),
				image: doc.querySelector('meta[property="og:image"]')?.getAttribute("content"),
			};
		}, html);
		expect(data?.["@context"], route).toBe("https://schema.org");
		const graph: Node[] = data["@graph"];
		const ids = new Set(graph.map((node) => node["@id"]));
		expect(ids.size, route).toBe(graph.length);
		for (const [, id] of JSON.stringify(graph).matchAll(/"@id":"([^"]+)"/g)) {
			expect(ids, route).toContain(id);
		}
		const find = (type: string) => graph.find((node) => node["@type"] === type);
		expect(find("Person")).toMatchObject({
			...author,
			name: "Ömer Balyalı",
			brand: { "@id": home + "#studio" },
			url: "https://omerbalyali.com/",
			sameAs: expect.arrayContaining(["https://github.com/omerbalyali", "https://x.com/omerbalyali"]),
		});
		expect(find("Brand")).toMatchObject({ "@id": home + "#studio", name: "Human Interface Studio" });
		expect(find("Project")).toMatchObject({
			...project,
			founder: author,
			sameAs: expect.arrayContaining([
				"https://github.com/statefulcss",
				"https://github.com/statefulcss/statefulcss",
				"https://x.com/statefulcss",
			]),
		});
		expect(find("WebSite")).toMatchObject({
			...website,
			about: project,
			publisher: author,
			maintainer: author,
		});
		expect(authorName).toBe("Ömer Balyalı");

		const collection = route === "/docs/lint-rules/" || route === "/changelog/";
		const page = find(collection ? "CollectionPage" : "WebPage");
		expect(graph.filter((node) => ["CollectionPage", "WebPage"].includes(node["@type"]))).toHaveLength(1);
		expect(page).toMatchObject({ "@id": url + "#webpage", url, isPartOf: website, publisher: author });
		if (route.startsWith("/docs/")) {
			const crumbs = find("BreadcrumbList")?.itemListElement ?? [];
			expect(page).toMatchObject({ breadcrumb: { "@id": url + "#breadcrumb" } });
			expect(crumbs[0]).toMatchObject({ item: home, name: "Home" });
			expect(crumbs.at(-1)?.item).toBe(url);
			for (const [i, crumb] of crumbs.entries()) {
				expect(crumb.position).toBe(i + 1);
				expect(urls).toContain(crumb.item);
			}
			if (route.startsWith("/docs/lint-rules/") && !collection) {
				expect(crumbs[1]?.item).toBe(SITE_URL + "/docs/lint-rules/");
			}
		}

		const article = find("TechArticle");
		if (!route.startsWith("/docs/") || collection || placeholders.has(route)) {
			expect(article, route).toBeUndefined();
			continue;
		}
		expect(page).toMatchObject({ mainEntity: { "@id": url + "#techarticle" } });
		expect(article).toMatchObject({
			url,
			mainEntityOfPage: { "@id": url + "#webpage" },
			author,
			publisher: author,
			about: project,
			image,
		});
	}
});

test("the project logo resolves to a public image", async ({ request }) => {
	const response = await request.get("/android-chrome-512x512.png");
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toMatch(/^image\//);
});
