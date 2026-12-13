import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { visit } from "unist-util-visit";

const markdown = unified().use(remarkParse).use(remarkGfm);
const mdx = markdown().use(remarkMdx);
const writer = unified().use(remarkGfm).use(remarkStringify, { bullet: "-", fences: true });

/** Parse source, not highlighted HTML. Leave fenced examples and inline code untouched. */
export function exportBody(source: string, url: string, isMdx = false): string {
	const tree = (isMdx ? mdx : markdown).parse(source);
	visit(tree, (node, index, parent) => {
		if (node.type === "link" || node.type === "image" || node.type === "definition") {
			node.url = new URL(node.url, url).href;
		}
		if (parent && index !== undefined && node.type.startsWith("mdx")) {
			// Keep prose inside components. Never ship imports, props or expressions.
			const children = "children" in node ? node.children : [];
			parent.children.splice(index, 1, ...children);
			return ["skip", index];
		}
	});
	return writer.stringify(tree);
}
