import { expect, type Page, test } from "@playwright/test";

const SIDEBAR = '[data-component="docs-sidebar"]';
const LINKS = `${SIDEBAR} a[href]`;

// Short enough that the sidebar scrolls, even with only a few pages.
test.use({ viewport: { width: 1280, height: 300 } });

const START = "/docs/introduction/";

// Whether the current link sits inside the sidebar's visible area, outside both fades.
function currentLinkIsClear(page: Page): Promise<boolean> {
	return page.evaluate((selector) => {
		const sidebar = document.querySelector(selector);
		const link = sidebar?.querySelector("a[aria-current]");
		if (!sidebar || !link) return false;
		const style = getComputedStyle(sidebar);
		const view = sidebar.getBoundingClientRect();
		const box = link.getBoundingClientRect();
		return (
			box.top >= view.top + parseFloat(style.scrollPaddingBlockStart) - 1 &&
			box.bottom <= view.bottom - parseFloat(style.scrollPaddingBlockEnd) + 1
		);
	}, SIDEBAR);
}

test.describe("docs sidebar", () => {
	test("scrolls to the current link on a direct visit", async ({ page }) => {
		await page.goto(START);
		const href = await page.locator(LINKS).last().getAttribute("href");

		await page.goto(href ?? "");

		expect(await page.locator(SIDEBAR).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
		await expect.poll(() => currentLinkIsClear(page)).toBe(true);
	});

	test("scrolls to the current link after a navigation", async ({ page }) => {
		await page.goto(START);
		await page.goto((await page.locator(LINKS).first().getAttribute("href")) ?? "");
		const last = page.locator(LINKS).last();

		// A DOM click: Playwright's own click would scroll the link into view first.
		await last.evaluate((link: HTMLElement) => link.click());

		await expect(last).toHaveAttribute("aria-current", /.+/);
		await expect.poll(() => currentLinkIsClear(page)).toBe(true);
	});
});
