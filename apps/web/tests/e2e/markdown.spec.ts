import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { guides, placeholders, routes, SITE_URL } from "./_fixtures";

test("llms.txt, HTML alternates and canonical Markdown responses agree", async ({ request }) => {
	const headers = readFileSync("dist/_headers", "utf8");
	expect(headers).toContain(`Link: <${SITE_URL}/>; rel="canonical"`);
	expect(headers).toContain(`Link: <${SITE_URL}/docs/:splat/>; rel="canonical"`);
	const index = await request.get("/llms.txt");
	expect(index.status()).toBe(200);
	expect(index.headers()["content-type"]).toMatch(/^text\/plain/i);
	const text = await index.text();
	expect(text).toMatch(/^# Stateful CSS\n\n> Stateful CSS/);
	const links = Array.from(text.matchAll(/^- \[.*?\]\((.+?)\):/gm), (match) => match[1]);
	const expected: string[] = [];
	for (const route of routes) {
		expect(route).not.toMatch(/\.md$|llms\.txt$/);
		const html = await (await request.get(route)).text();
		const alternate = html.match(/<link rel="alternate" type="text\/markdown" href="([^"]+)"/)?.[1];
		if (placeholders.has(route)) {
			expect(alternate).toBeUndefined();
			expect((await request.get(route + "index.md")).status()).toBe(404);
		}
		if (!alternate) continue;
		const canonical = SITE_URL + route;
		expect(alternate).toBe(canonical + "index.md");
		expected.push(alternate);
		const response = await request.get(route + "index.md", { maxRedirects: 0 });
		expect(response.status(), route).toBe(200);
		expect(response.headers()["content-type"]).toMatch(/^text\/markdown; charset=utf-8$/i);
		// Wrangler dev rewrites the configured custom domain to its local origin in Link headers.
		expect(response.headers().link).toBe(`<${new URL(route, response.url()).href}>; rel="canonical"`);
		const body = await response.text();
		expect(body).toMatch(/^# .+/);
		expect(body).toContain(`[Source](${canonical})`);
		if (route === "/docs/lint-rules/") expect(body).toMatch(/\| Rule +\| Checks +\| Severity +\| Fixable/);
		if (route === "/docs/lint-rules/bind-once/") expect(body).toContain("```css");
		if (route.startsWith("/docs/lint-rules/") && route !== "/docs/lint-rules/") {
			expect(body).toContain("Severity:");
			expect(body).toContain("Fixable:");
		}
	}
	expect(links.sort()).toEqual(expected.sort());
	for (const route of [
		"/",
		...guides.filter((guide) => guide.published && !guide.placeholder).map((guide) => guide.path),
		...routes.filter((route) => route.startsWith("/docs/lint-rules/")),
	]) {
		expect(links).toContain(SITE_URL + route + "index.md");
	}
});
