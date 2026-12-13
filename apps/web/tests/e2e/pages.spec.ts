import { expect, test } from "@playwright/test";

import { missingRoute, routes, SITE_URL } from "./_fixtures";

test.describe("pages", () => {
	for (const route of routes) {
		test(`${route} responds with 200 and complete metadata`, async ({ page, request }) => {
			const response = await page.goto(route);
			expect(response?.status()).toBe(200);

			await expect(page).toHaveTitle(/\S/);
			await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /\S/);
			await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
				"href",
				new URL(route, SITE_URL).toString(),
			);
			await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index, follow/);

			const ogImage = page.locator('meta[property="og:image"]');
			if ((await ogImage.count()) > 0) {
				const ogPath = new URL((await ogImage.getAttribute("content")) ?? "").pathname;
				const ogResponse = await request.get(ogPath);
				expect(ogResponse.status(), `og:image at ${ogPath} should resolve`).toBe(200);
				expect(ogResponse.headers()["content-type"]).toMatch(/^image\/png/);
				// A PNG stores its width and height at bytes 16 and 20.
				const png = await ogResponse.body();
				expect([png.readUInt32BE(16), png.readUInt32BE(20)], `${ogPath} size`).toEqual([1200, 630]);
			}
		});
	}

	test("every icon the head and the manifest link resolves to an image", async ({ page, request }) => {
		await page.goto("/");
		const links = page.locator('link[rel="icon"], link[rel="apple-touch-icon"]');
		const hrefs = await links.evaluateAll((elements) =>
			elements.map((element) => element.getAttribute("href") ?? ""),
		);
		const manifestHref = (await page.locator('link[rel="manifest"]').getAttribute("href")) ?? "";
		const manifest = (await (await request.get(manifestHref)).json()) as { icons: { src: string }[] };

		for (const href of [...hrefs, ...manifest.icons.map((icon) => icon.src)]) {
			const response = await request.get(href);
			expect(response.status(), `${href} should resolve`).toBe(200);
			expect(response.headers()["content-type"], href).toMatch(/^image\//);
		}
	});

	// Google Search shows a site's favicon only from a square image whose side is a multiple of 48px
	// (or an SVG, which it doesn't always pick). Without one, it keeps showing an old icon.
	test("the head links a PNG favicon that Google Search accepts", async ({ page, request }) => {
		await page.goto("/");
		const href =
			(await page.locator('link[rel="icon"][type="image/png"]').first().getAttribute("href")) ?? "";
		const declared = await page.locator(`link[rel="icon"][href="${href}"]`).getAttribute("sizes");
		const png = await (await request.get(href)).body();
		// A PNG stores its width and height as the first fields of its header chunk, at bytes 16 and 20.
		const width = png.readUInt32BE(16);
		const height = png.readUInt32BE(20);

		expect(width).toBe(height);
		expect(width % 48, `${href} is ${width}px wide`).toBe(0);
		expect(declared).toBe(`${width}x${height}`);
	});

	test("the pages OG images are made from aren't deployed", async ({ request }) => {
		expect((await request.get("/og-card/index/")).status()).toBe(404);
		expect((await request.get("/__og-preview/")).status()).toBe(404);
	});

	for (const path of ["/docs", "/docs/"]) {
		test(`${path} redirects directly to the Introduction until the docs have a home page`, async ({
			request,
		}) => {
			const response = await request.get(path, { maxRedirects: 0 });
			expect(response.status()).toBe(302);
			const destination = response.headers().location ?? "";
			expect(new URL(destination, SITE_URL).href).toBe(`${SITE_URL}/docs/introduction/`);
			expect((await request.get(destination, { maxRedirects: 0 })).status()).toBe(200);
		});
	}

	test("unknown paths serve the 404 page with a 404 status and noindex", async ({ page }) => {
		const response = await page.goto(missingRoute);

		expect(response?.status()).toBe(404);
		await expect(page).toHaveTitle(/Not Found/);
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
	});

	test("the footer links to the legal notice and privacy policy", async ({ page }) => {
		await page.goto("/");
		const footer = page.locator("footer");

		for (const [name, heading] of [
			["Legal Notice", "Legal Notice"],
			["Privacy Policy", "Privacy Policy"],
		]) {
			await footer.getByRole("link", { name }).click();
			await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
			await page.goBack();
		}
	});

	test("every internal link on every page resolves", async ({ page, request }) => {
		const links = new Set<string>();

		for (const route of routes) {
			await page.goto(route);
			const hrefs = await page
				.locator("a[href]")
				.evaluateAll((anchors) => anchors.map((anchor) => (anchor as HTMLAnchorElement).href));
			for (const href of hrefs) {
				const url = new URL(href);
				if (url.origin === new URL(page.url()).origin) links.add(url.pathname);
			}
		}

		const broken: string[] = [];
		for (const path of links) {
			const response = await request.get(path);
			if (response.status() !== 200) broken.push(`${path} (${response.status()})`);
		}
		expect(broken, `broken internal links:\n${broken.join("\n")}`).toEqual([]);
	});

	test("the theme color follows the page's scheme", async ({ page }) => {
		await page.goto("/");
		const themeColors = page.locator('meta[name="theme-color"]');
		const background = () =>
			page.evaluate(() => {
				const canvas = document.createElement("canvas").getContext("2d");
				if (!canvas) return "";
				canvas.fillStyle = getComputedStyle(document.body).backgroundColor;
				canvas.fillRect(0, 0, 1, 1);
				const [red = 0, green = 0, blue = 0] = canvas.getImageData(0, 0, 1, 1).data;
				return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
			});

		await expect(themeColors).toHaveCount(2);
		const light = await background();
		for (const meta of await themeColors.all()) await expect(meta).toHaveAttribute("content", light);

		await page.emulateMedia({ colorScheme: "dark" });
		const dark = await background();
		expect(dark).not.toBe(light);
		for (const meta of await themeColors.all()) await expect(meta).toHaveAttribute("content", dark);
	});
});
