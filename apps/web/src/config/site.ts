export type JsonLdSchema = Record<string, unknown>;

export const siteConfig = {
	name: "Stateful CSS",
	titleTemplate: "%s - Stateful CSS",
	tagline: "Styling is state management.",
	description:
		"Write component CSS as a state system: markup declares the state, variables resolve it, and a linter checks the rules.",
	url: "https://statefulcss.com",
	locale: "en_US",
	language: "en",
	twitter: { site: "@statefulcss", creator: "@omerbalyali" },
	author: {
		name: "Stateful CSS",
		url: "https://statefulcss.com",
	},
	// The base theme's page background in each scheme. The head ships these for the first paint;
	// a script then reads the live theme's color.
	themeColor: { light: "#fcfcfc", dark: "#0d0d0d" },
	robots: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
	rssPath: "/changelog/rss.xml",
	sitemapPath: "/sitemap-index.xml",
} as const;

const fileExtensionPattern = /\.[a-z0-9]+$/i;

export function getSiteUrl(): string {
	return new URL(process.env.PUBLIC_SITE_URL ?? siteConfig.url).origin;
}

/** False for preview and other non-production deployments, which should stay out of search results. */
export const isProductionSite = getSiteUrl() === new URL(siteConfig.url).origin;

/** Only set in the production deploy (GitHub `web-production` environment), so previews, local builds, and forks don't report. */
export const webAnalyticsToken = isProductionSite ? process.env.PUBLIC_CF_WEB_ANALYTICS_TOKEN : undefined;

export function formatPageTitle(title?: string): string {
	if (!title || title === siteConfig.name) {
		return siteConfig.name;
	}

	return siteConfig.titleTemplate.replace("%s", title);
}

export function toAbsoluteUrl(pathOrUrl: string | URL): URL {
	return new URL(pathOrUrl, getSiteUrl());
}

export function toCanonicalUrl(pathOrUrl: string | URL): string {
	const url = toAbsoluteUrl(pathOrUrl);

	if (url.pathname !== "/" && !url.pathname.endsWith("/") && !fileExtensionPattern.test(url.pathname)) {
		url.pathname = `${url.pathname}/`;
	}

	url.hash = "";
	url.search = "";

	return url.toString();
}
