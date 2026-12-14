import { globSync } from "node:fs";
import { ruleNames } from "@statefulcss/stylelint-plugin/rule-names";
import { expect, test } from "@playwright/test";

import { guides, legalRoutes, routes, sitemapUrls, SITE_URL } from "./_fixtures";

test.describe("crawler files", () => {
	test("robots.txt allows crawling and points to the sitemap", async ({ request }) => {
		const response = await request.get("/robots.txt");
		const body = await response.text();

		expect(response.status()).toBe(200);
		expect(body).toContain("Allow: /");
		const [general, restricted] = body.split("\n\n");
		expect(general).toBe("User-agent: *\nAllow: /");
		expect(body).not.toContain("ai-train=yes");
		for (const bot of ["GPTBot", "Google-Extended", "ClaudeBot", "CCBot"])
			expect(restricted).toContain("User-agent: " + bot);
		for (const path of legalRoutes) expect(restricted).toContain("Disallow: " + path.slice(0, -1));
		expect(body).toContain(`Sitemap: ${SITE_URL}/sitemap-index.xml`);
	});

	test("sitemap matches built pages and published docs, including placeholders", () => {
		const built = globSync("**/index.html", { cwd: "dist" }).map(
			(file) => SITE_URL + "/" + file.slice(0, -"index.html".length),
		);
		expect(routes.map((route) => SITE_URL + route)).toEqual(built.sort());
		for (const path of legalRoutes) expect(sitemapUrls).not.toContain(SITE_URL + path);
		const published = guides.filter((guide) => guide.published);
		for (const guide of published) expect(guide.hasBody, guide.path).toBe(true);
		const expected = [
			"/",
			"/accessibility/",
			"/changelog/",
			...legalRoutes,
			...published.map((guide) => guide.path),
			"/docs/lint-rules/",
			...ruleNames.map((name) => "/docs/lint-rules/" + name.replace(/^statefulcss\//, "") + "/"),
		];
		expect(routes).toEqual(expected.sort());
	});

	test("the sitemap index references the sitemap", async ({ request }) => {
		const response = await request.get("/sitemap-index.xml");

		expect(response.status()).toBe(200);
		expect(await response.text()).toContain(`${SITE_URL}/sitemap-0.xml`);
	});

	test("the RSS feed is valid XML with absolute item links", async ({ page, request }) => {
		const response = await request.get("/changelog/rss.xml");
		expect(response.status()).toBe(200);
		expect(response.headers()["content-type"]).toMatch(/xml/);

		const xml = await response.text();
		const parsed = await page.evaluate((source) => {
			const document = new DOMParser().parseFromString(source, "application/xml");
			return {
				error: document.querySelector("parsererror")?.textContent ?? null,
				links: Array.from(document.querySelectorAll("item > link"), (link) => link.textContent ?? ""),
			};
		}, xml);

		expect(parsed.error).toBeNull();
		// The Changelog may have no entries yet; every entry it has links absolutely.
		for (const link of parsed.links) expect(link).toMatch(new RegExp(`^${SITE_URL}/`));
	});
});

test("homepage uses the tagline as its title and a separate description for search and sharing", async ({
	page,
}) => {
	await page.goto("/");
	const title = "Stateful CSS — Styling is state management.";
	const description =
		"Stateful CSS is a CSS methodology that organizes styles around state. Declare state in markup, resolve it through variables, and keep changes traceable.";
	await expect(page.locator('[data-component="home-hero"] [data-part="description"]')).toHaveText(
		"Write component CSS as a state system: declare state in markup, resolve it through variables, and keep every change traceable.",
	);
	await expect(page).toHaveTitle(title);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Styling is state management.");
	await expect(page.getByRole("link", { name: "Read the introduction" })).toHaveAttribute(
		"href",
		"/docs/introduction/",
	);
	for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
		await expect(page.locator(selector)).toHaveAttribute("content", title);
	}
	for (const selector of [
		'meta[name="description"]',
		'meta[property="og:description"]',
		'meta[name="twitter:description"]',
	]) {
		await expect(page.locator(selector)).toHaveAttribute("content", description);
	}
	const schemas = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText())["@graph"];
	expect(schemas).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ "@type": "WebSite", name: "Stateful CSS", description }),
			expect.objectContaining({ "@type": "WebPage", name: title, description }),
			expect.objectContaining({
				"@type": "Project",
				sameAs: expect.arrayContaining(["https://x.com/statefulcss"]),
			}),
		]),
	);
});

for (const path of ["/", "/docs/lint-rules/bind-once/"]) {
	test(`${path} attributes the X card to the site and creator`, async ({ page }) => {
		await page.goto(path);
		await expect(page.locator('meta[name="twitter:site"]')).toHaveAttribute("content", "@statefulcss");
		await expect(page.locator('meta[name="twitter:creator"]')).toHaveAttribute("content", "@omerbalyali");
	});
}
