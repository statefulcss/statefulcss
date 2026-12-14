import { siteConfig, toAbsoluteUrl, toCanonicalUrl } from "@config/site";

export interface PageMetadata {
	kind?: "page" | "article" | "collection";
	breadcrumbs?: { name: string; path: string }[];
}

interface SchemaOptions extends PageMetadata {
	url: string;
	pageTitle: string;
	title?: string;
	description: string;
	image: string;
}

export function getPageGraph({
	url,
	pageTitle,
	title,
	description,
	image,
	kind,
	breadcrumbs,
}: SchemaOptions) {
	const home = toCanonicalUrl("/");
	const person = { "@id": home + "#author" };
	const studio = { "@id": home + "#studio" };
	const project = { "@id": home + "#project" };
	const website = { "@id": home + "#website" };
	const page = { "@id": url + "#webpage" };
	const article = { "@id": url + "#techarticle" };
	const trail = { "@id": url + "#breadcrumb" };
	const { author, twitter, github } = siteConfig;
	const publication = { inLanguage: siteConfig.language, publisher: person };
	const details = { ...publication, url, description };
	const graph: Record<string, unknown>[] = [
		{
			...person,
			"@type": "Person",
			name: author.name,
			url: author.url,
			sameAs: [author.github, `https://x.com/${twitter.creator.slice(1)}`],
			brand: studio,
		},
		{
			...studio,
			"@type": "Brand",
			...siteConfig.studio,
		},
		{
			...project,
			"@type": "Project",
			name: siteConfig.name,
			url: home,
			founder: person,
			logo: toAbsoluteUrl("/android-chrome-512x512.png").href,
			sameAs: [github.organization, github.repository, `https://x.com/${twitter.site.slice(1)}`],
		},
		{
			...website,
			"@type": "WebSite",
			...publication,
			name: siteConfig.name,
			url: home,
			description: siteConfig.description,
			about: project,
			creator: person,
			maintainer: person,
		},
		{
			...page,
			"@type": kind === "collection" ? "CollectionPage" : "WebPage",
			...details,
			name: pageTitle,
			isPartOf: website,
			breadcrumb: breadcrumbs?.length ? trail : undefined,
			mainEntity: kind === "article" ? article : url === home ? project : undefined,
		},
	];
	if (kind === "article") {
		graph.push({
			...article,
			"@type": "TechArticle",
			...details,
			headline: title,
			image,
			mainEntityOfPage: page,
			author: person,
			about: project,
		});
	}
	if (breadcrumbs?.length) {
		graph.push({
			...trail,
			"@type": "BreadcrumbList",
			itemListElement: [{ name: "Home", path: "/" }, ...breadcrumbs].map(({ name, path }, index) => ({
				"@type": "ListItem",
				position: index + 1,
				name,
				item: toCanonicalUrl(path),
			})),
		});
	}
	return { "@context": "https://schema.org", "@graph": graph };
}
