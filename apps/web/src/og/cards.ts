// Which pages get an Open Graph image, and what each image shows.
//
// Every image is a card: a page at /og-card/…/ that the build opens in a browser and saves as a PNG at
// /og/….png (see integrations/og-images.ts). Pages link the PNG with getOgImagePath().

import { getCollection } from "astro:content";

import { siteConfig } from "@config/site";
import { getRulePath } from "@loaders/lint-rules";
import { getDocs, getDocsPath, isBuilt } from "@utils/content";

export const ogImageWidth = 1200;
export const ogImageHeight = 630;

/** "home" shows the name and the tagline; "page" shows one page's title. */
export type OgCardVariant = "home" | "page";

/** Fixed steps the card's CSS sizes the title by, so a long title stays on one line. */
export type OgTitleLength = "short" | "medium" | "long";

export interface OgCard {
	/** Where the PNG is served, such as /og/docs/introduction.png. */
	imagePath: string;
	variant: OgCardVariant;
	title: string;
	tagline?: string;
}

/** The longest title, in characters, that each step holds. Anything longer is "long". */
const titleLengthSteps: [OgTitleLength, number][] = [
	["short", 30],
	["medium", 40],
];

export function getOgTitleLength(title: string): OgTitleLength {
	return titleLengthSteps.find(([, max]) => title.length <= max)?.[0] ?? "long";
}

/** The PNG for a page. An index page (one with pages under it) gets its own "index" file. */
export function getOgImagePath(path: string, options: { index?: boolean } = {}): string {
	const pathname = getPathname(path).replace(/^\/|\/$/g, "");
	const slug = pathname || "index";

	return `/og/${options.index && pathname ? `${slug}/index` : slug}.png`;
}

/** The card page an image is made from: /og/docs/introduction.png comes from /og-card/docs/introduction/. */
export function getOgCardPath(imagePath: string): string {
	return `/og-card/${getOgCardSlug(imagePath)}/`;
}

export function getOgCardSlug(imagePath: string): string {
	return imagePath.replace(/^\/og\//, "").replace(/\.png$/, "");
}

function getPathname(path: string): string {
	if (/^[a-z][a-z\d+.-]*:\/\//i.test(path)) {
		return new URL(path).pathname;
	}

	return `/${path.replace(/^\//, "")}`.split(/[?#]/)[0] ?? "/";
}

function page(path: string, title: string, options: { index?: boolean } = {}): OgCard {
	return { imagePath: getOgImagePath(path, options), variant: "page", title };
}

/** Every card the site links as an og:image. */
export async function getOgCards(): Promise<OgCard[]> {
	const cards: OgCard[] = [
		{
			imagePath: getOgImagePath("/", { index: true }),
			variant: "home",
			title: siteConfig.name,
			tagline: siteConfig.tagline,
		},
		page("/changelog/", "Changelog", { index: true }),
		page("/docs/lint-rules/", "Lint Rules", { index: true }),
	];

	for (const entry of (await getDocs()).filter(isBuilt)) {
		cards.push(page(getDocsPath(entry.id), entry.data.title));
	}
	for (const rule of await getCollection("lintRules")) {
		cards.push(page(getRulePath(rule.id), rule.data.title));
	}

	return cards;
}

/** Cards that only the preview shows, in development: the edge cases of each step. */
export const ogPreviewSamples: (OgCard & { label: string })[] = [
	{ label: "Shortest", title: "FAQ" },
	{ label: "Short, at its limit", title: "Markup Defines State" },
	{ label: "Medium, longest rule name", title: "no-undeclared-state-variables" },
	{ label: "Medium, at its limit", title: "Thinking in Systems, Not Pages" },
	{ label: "Long", title: "Why Stateful CSS Puts States Before Properties" },
].map(({ label, title }, index) => ({
	label,
	title,
	variant: "page",
	imagePath: `/og/__samples/${index + 1}.png`,
}));
