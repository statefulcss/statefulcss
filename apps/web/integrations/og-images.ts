// Turns every Open Graph card page into the PNG the site links, after the build.
//
// Each card is a page at /og-card/…/ (src/pages/og-card), styled with the site's own CSS and fonts. This opens the
// built pages in Chromium, saves each one as /og/….png, and then deletes the card pages, so they're never deployed.
// It runs before the CSP integration, so the deleted pages add nothing to the policy.
import { createReadStream } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, extname, join, normalize, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import type { AstroIntegration } from "astro";

const CARD_FOLDER = "og-card";
const IMAGE_FOLDER = "og";
const WIDTH = 1200;
const HEIGHT = 630;
/** Pages rendered at once. */
const CONCURRENCY = 4;

const contentTypes: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".js": "text/javascript",
	".svg": "image/svg+xml",
	".png": "image/png",
	".woff2": "font/woff2",
};

export default function ogImages(): AstroIntegration {
	return {
		name: "og-images",
		hooks: {
			"astro:build:done": async ({ dir, logger }) => {
				const outDir = fileURLToPath(dir);
				const cardDir = join(outDir, CARD_FOLDER);
				const cards = await findCards(cardDir);
				if (cards.length === 0) return;

				const started = performance.now();
				const server = await serve(outDir);
				const browser = await chromium.launch();

				try {
					const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
					const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
					const queue = [...cards];

					await Promise.all(
						Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
							const page = await context.newPage();
							for (let slug = queue.shift(); slug !== undefined; slug = queue.shift()) {
								await page.goto(`${origin}/${CARD_FOLDER}/${slug}/`, { waitUntil: "load" });
								// A card saved before its fonts load would show a fallback font. Each font the card's text
								// asks for first must have loaded. Fallback faces may fail: Astro's size-matched fallbacks
								// read local fonts, such as Arial, that a Linux machine doesn't have.
								const missing = await page.evaluate(async () => {
									await document.fonts.ready;
									const unquote = (family: string) => family.trim().replace(/^["']|["']$/g, "");
									const loaded = new Set(
										[...document.fonts]
											.filter((font) => font.status === "loaded")
											.map((font) => unquote(font.family)),
									);
									const card = document.querySelector('[data-component="og-card"]');
									const used = new Set(
										[...(card?.querySelectorAll("*") ?? [])]
											.filter((element) => element.textContent?.trim())
											.map((element) => unquote(getComputedStyle(element).fontFamily.split(",")[0] ?? "")),
									);
									return [...used].filter((family) => !loaded.has(family));
								});
								if (missing.length > 0) throw new Error(`${slug}: fonts didn't load: ${missing.join(", ")}`);

								// The image is the viewport, so the card must fill it exactly, with nothing to scroll.
								const size = await page.evaluate(() => {
									const card = document.querySelector('[data-component="og-card"]')?.getBoundingClientRect();
									const root = document.documentElement;
									// A reserved scrollbar gutter covers the edge without changing these sizes, so the
									// card must also be what each corner shows.
									const corners = [
										[0, 0],
										[innerWidth - 1, 0],
										[0, innerHeight - 1],
										[innerWidth - 1, innerHeight - 1],
									].every(([x = 0, y = 0]) =>
										document.elementFromPoint(x, y)?.closest('[data-component="og-card"]'),
									);
									return {
										card: card && [card.x, card.y, card.width, card.height],
										page: [root.scrollWidth, root.scrollHeight, root.clientWidth, root.clientHeight],
										corners,
									};
								});
								const expected = JSON.stringify({
									card: [0, 0, WIDTH, HEIGHT],
									page: [WIDTH, HEIGHT, WIDTH, HEIGHT],
									corners: true,
								});
								if (JSON.stringify(size) !== expected) {
									throw new Error(
										`${slug}: the card doesn't fill the ${WIDTH}×${HEIGHT} image: ${JSON.stringify(size)}`,
									);
								}

								const path = join(outDir, IMAGE_FOLDER, `${slug}.png`);
								await mkdir(dirname(path), { recursive: true });
								await page.screenshot({ path, type: "png" });
							}
							await page.close();
						}),
					);
				} finally {
					await browser.close();
					server.close();
				}

				await rm(cardDir, { recursive: true });
				logger.info(`${cards.length} images in ${Math.round(performance.now() - started)}ms`);
			},
		},
	};
}

/** Each card's slug, from the folders that hold an index.html: docs/introduction, index… */
async function findCards(cardDir: string): Promise<string[]> {
	const entries = await readdir(cardDir, { recursive: true }).catch(() => []);
	return entries
		.filter((entry) => entry.endsWith(`${sep}index.html`) || entry === "index.html")
		.map((entry) => dirname(entry).split(sep).join("/"))
		.filter((slug) => slug !== ".")
		.sort();
}

/** A static server for the build output, so pages load their CSS, fonts and images by absolute path. */
function serve(root: string): Promise<Server> {
	const server = createServer(async (request, response) => {
		const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
		let path = normalize(join(root, pathname));
		if (relative(root, path).startsWith("..")) {
			response.writeHead(403).end();
			return;
		}

		const stats = await stat(path).catch(() => undefined);
		if (stats?.isDirectory()) path = join(path, "index.html");
		const file = await stat(path).catch(() => undefined);
		if (!file?.isFile()) {
			response.writeHead(404).end();
			return;
		}

		response.writeHead(200, { "Content-Type": contentTypes[extname(path)] ?? "application/octet-stream" });
		createReadStream(path).pipe(response);
	});

	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}
