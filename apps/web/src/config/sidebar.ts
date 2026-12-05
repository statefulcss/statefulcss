/**
 * The docs sidebar's pages, in reading order. Each page is the path of its file in
 * src/content/docs, without the extension. A page without a file isn't shown, so the sidebar can
 * list pages before they're written. Previous and next links follow this order.
 */
export interface SidebarGroup {
	/** Omitted for the pages at the top, which belong to no section. */
	label?: string;
	/** A docs page's file, or a page the site builds from elsewhere, with its title and path. */
	pages: (string | SidebarLink)[];
}

export interface SidebarLink {
	id: string;
	title: string;
	href: string;
}

export const sidebar: SidebarGroup[] = [
	{ label: "Get Started", pages: ["introduction"] },
	{
		label: "Principles",
		pages: ["markup-defines-state", "bind-properties-once", "style-what-you-own", "thinking-in-states"],
	},
	{
		label: "Building Components",
		pages: ["anatomy", "states-and-variants", "variables"],
	},
	{
		label: "Connecting Components",
		pages: ["slots-and-placement", "customization-hooks", "context-and-queries", "sharing-styles"],
	},
	{ label: "Design Systems", pages: ["tokens", "theming", "layouts", "component-apis"] },
	{ label: "Guides", pages: ["project-setup", "frameworks", "names-and-scoping", "adopting", "tutorial"] },
	{ label: "Tooling", pages: ["linting", "ai-assistance"] },
	{
		label: "Reference",
		pages: [
			"css-refresher",
			"conformance",
			{ id: "lint-rules", title: "Lint Rules", href: "/docs/lint-rules/" },
			"glossary",
			"faq",
		],
	},
];
