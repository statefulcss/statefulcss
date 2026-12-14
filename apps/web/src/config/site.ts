export const siteConfig = {
	name: "Stateful CSS",
	titleTemplate: "%s - Stateful CSS",
	tagline: "Styling is state management.",
	description:
		"Stateful CSS is a CSS methodology that organizes styles around state. Declare state in markup, resolve it through variables, and keep changes traceable.",
	heroDescription:
		"Write component CSS as a state system: declare state in markup, resolve it through variables, and keep every change traceable.",
	url: "https://statefulcss.com",
	locale: "en_US",
	language: "en",
	twitter: { site: "@statefulcss", creator: "@omerbalyali" },
	author: {
		name: "Ömer Balyalı",
		url: "https://omerbalyali.com/",
		github: "https://github.com/omerbalyali",
	},
	studio: { name: "Human Interface Studio", url: "https://humaninterface.studio/" },
	github: {
		organization: "https://github.com/statefulcss",
		repository: "https://github.com/statefulcss/statefulcss",
	},
	// The base theme's page background in each scheme. The head ships these for the first paint;
	// a script then reads the live theme's color.
	themeColor: { light: "#fcfcfc", dark: "#0d0d0d" },
	robots: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
	rssPath: "/changelog/rss.xml",
	sitemapPath: "/sitemap-index.xml",
} as const;

/** These pages disclose contact details and must remain accessible from the footer. */
export const legalPaths = ["/legal-notice/", "/privacy-policy/"];
export const legalRobots = "noindex, noarchive, nosnippet";

const fileExtensionPattern = /\.[a-z0-9]+$/i;

export function getSiteUrl(): string {
	return new URL(process.env.PUBLIC_SITE_URL ?? siteConfig.url).origin;
}

/** False for preview and other non-production deployments, which should stay out of search results. */
export const isProductionSite = getSiteUrl() === new URL(siteConfig.url).origin;

export function getPageRobots(robots: string = siteConfig.robots): string {
	return isProductionSite ? robots : "noindex, nofollow, noarchive";
}

/** Only set in the production deploy (GitHub `web-production` environment), so previews, local builds, and forks don't report. */
export const webAnalyticsToken = isProductionSite ? process.env.PUBLIC_CF_WEB_ANALYTICS_TOKEN : undefined;

export function formatPageTitle(title?: string): string {
	if (!title) return `${siteConfig.name} — ${siteConfig.tagline}`;
	if (title === siteConfig.name) {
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
