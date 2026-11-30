import { expect, type Page, test } from "@playwright/test";

// A long page with many sections, some of them short, and a last heading that can't scroll up to
// the reading line. The tests check the order of the outline's links, not their names, so editing
// the page's content doesn't break them.
const ROUTE = "/docs/lint-rules/bind-once/";
// A short page whose first sections are all on screen at the top.
const SHORT_ROUTE = "/privacy-policy/";
const LINKS = '[data-component="outline"] a[href^="#"]';

test.use({ viewport: { width: 1280, height: 720 } });

// The outline updates on the animation frame after a scroll.
async function settle(page: Page) {
	await page.evaluate(
		() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
	);
}

// A wheel scroll in Chromium animates, so wait until the position stops changing.
async function scrollEnd(page: Page) {
	let last = -1;
	await expect
		.poll(async () => {
			const y = await page.evaluate(() => scrollY);
			const still = y === last;
			last = y;
			return still;
		})
		.toBe(true);
	await settle(page);
}

function currentIndex(page: Page): Promise<number> {
	return page.evaluate((selector) => {
		const links = [...document.querySelectorAll(selector)];
		return links.findIndex((link) => link.hasAttribute("aria-current"));
	}, LINKS);
}

function linkCount(page: Page): Promise<number> {
	return page.locator(LINKS).count();
}

// The first link followed by a deeper one: after a jump to it, the reading line already holds the
// deeper heading, so only the click keeps it current.
function parentIndex(page: Page): Promise<number> {
	return page.evaluate((selector) => {
		const depths = [...document.querySelectorAll(selector)].map((link) =>
			Number(link.closest("li")?.dataset.depth),
		);
		return depths.findIndex((depth, index) => index > 0 && depth < (depths[index + 1] ?? 0));
	}, LINKS);
}

test.describe("outline", () => {
	for (const route of [ROUTE, SHORT_ROUTE]) {
		test(`makes every section of ${route} current once, in order, while scrolling down`, async ({ page }) => {
			await page.goto(route);
			const count = await linkCount(page);

			const seen = await page.evaluate(async (selector) => {
				const links = [...document.querySelectorAll(selector)];
				const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
				const max = document.documentElement.scrollHeight - innerHeight;
				const order: number[] = [];
				for (let y = 0; y <= max + 10; y += 10) {
					scrollTo({ top: Math.min(y, max), behavior: "instant" });
					await frame();
					await frame();
					const index = links.findIndex((link) => link.hasAttribute("aria-current"));
					if (order.at(-1) !== index) order.push(index);
				}
				return order;
			}, LINKS);

			expect(seen[0]).toBe(0);
			expect(seen.at(-1)).toBe(count - 1);
			for (let index = 1; index < seen.length; index++) {
				expect(seen[index]).toBe((seen[index - 1] ?? 0) + 1);
			}
		});
	}

	test("keeps a clicked section current until the visitor scrolls", async ({ page }) => {
		await page.goto(ROUTE);
		const parent = await parentIndex(page);
		expect(parent).toBeGreaterThan(0);

		await page.locator(LINKS).nth(parent).click();
		await settle(page);
		expect(await currentIndex(page)).toBe(parent);

		await page.mouse.move(640, 400);
		await page.mouse.wheel(0, -10);
		await settle(page);
		expect(await currentIndex(page)).toBe(parent);

		await page.mouse.wheel(0, 400);
		await expect.poll(() => currentIndex(page)).toBeGreaterThan(parent);
	});

	test("drops the hash once the visitor scrolls away", async ({ page }) => {
		await page.goto(ROUTE);
		await page.locator(LINKS).nth(2).click();
		await expect(page).toHaveURL(/#/);

		await page.mouse.move(640, 400);
		await page.mouse.wheel(0, 1500);
		await expect(page).not.toHaveURL(/#/);
	});

	test("ignores a stale hash after a refresh", async ({ page }) => {
		await page.goto(ROUTE);
		await page.mouse.move(640, 400);
		await page.mouse.wheel(0, 2500);
		await scrollEnd(page);

		// A hash far from the scroll position, as find-in-page can leave: it scrolls without any
		// input the script sees.
		const hash = await page.locator(LINKS).nth(2).getAttribute("href");
		await page.evaluate((hash) => history.replaceState(history.state, "", hash), hash);
		await page.reload();
		await settle(page);

		expect(await page.evaluate(() => scrollY)).toBeGreaterThan(1000);
		expect(await currentIndex(page)).toBeGreaterThan(2);
	});

	test("makes the section in the URL current on arrival", async ({ page }) => {
		await page.goto(ROUTE);
		const hash = await page.locator(LINKS).nth(3).getAttribute("href");

		await page.goto(`${ROUTE}${hash}`);
		await settle(page);

		expect(await currentIndex(page)).toBe(3);
	});

	test("makes the last section current on arrival, though it can't reach the line", async ({ page }) => {
		await page.goto(ROUTE);
		const count = await linkCount(page);
		const hash = await page.locator(LINKS).last().getAttribute("href");

		await page.goto(`${ROUTE}${hash}`);
		await settle(page);

		expect(await currentIndex(page)).toBe(count - 1);
	});

	test("keeps the title current when scrolling up at the top", async ({ page }) => {
		await page.goto(ROUTE);

		await page.locator(LINKS).first().click();
		await settle(page);
		expect(await currentIndex(page)).toBe(0);

		await page.mouse.move(640, 400);
		await page.mouse.wheel(0, -200);
		await settle(page);

		expect(await currentIndex(page)).toBe(0);
	});

	test("keeps the title current through a bounce at the top", async ({ page }) => {
		await page.goto(ROUTE);
		await page.locator(LINKS).first().click();
		await settle(page);
		expect(await currentIndex(page)).toBe(0);

		// Safari's bounce: a wheel, then scroll events while the page stays at the top.
		await page.evaluate(() => {
			dispatchEvent(new WheelEvent("wheel"));
			dispatchEvent(new Event("scroll"));
		});
		await settle(page);

		expect(await currentIndex(page)).toBe(0);
	});
});
