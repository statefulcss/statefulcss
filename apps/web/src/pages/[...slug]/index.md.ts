import type { APIRoute } from "astro";
import { getMarkdownPages, type MarkdownPage } from "@utils/markdown-pages";
import { exportBody } from "../../markdown/export";

export async function getStaticPaths() {
	return Array.from((await getMarkdownPages()).values(), (page) => ({
		params: { slug: page.path.slice(1, -1) || undefined },
		props: page,
	}));
}

export const GET: APIRoute<MarkdownPage> = ({ props }) => {
	const { title, summary, url, body, mdx } = props;
	const content = `# ${title}\n\n${summary}\n\n[Source](${url})\n\n${exportBody(body, url, mdx)}`;
	return new Response(content, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
};
