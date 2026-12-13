import { expect, it } from "vitest";
import { exportBody } from "../../src/markdown/export";

const url = "https://example.com/docs/guide/";

it("resolves links, images and references without rewriting examples", () => {
	const example = "```css\n/* [example](/untouched) */\n.button { color: red; }\n```";
	const body = exportBody(
		`[link](../other/#part) ![image](/logo.svg) [here](#part) [ref][id]

[id]: ./file.txt

${example}`,
		url,
	);
	expect(body).toContain("(https://example.com/docs/other/#part)");
	expect(body).toContain("(https://example.com/logo.svg)");
	expect(body).toContain(`(${url}#part)`);
	expect(body).toContain(`[id]: ${url}file.txt`);
	expect(body).toContain(example);
});

it("keeps nested MDX prose, GFM tables and inline code without executable source", () => {
	const result = exportBody(
		`import Note from "./Note.astro"

<Note title="internal">
  **Read** <Badge>[the docs](/docs/)</Badge> {expression}
</Note>

| Example |
| ------- |
| \`<Test />\` |`,
		url,
		true,
	);
	expect(result).toContain("**Read** [the docs](https://example.com/docs/)");
	expect(result).toContain("| Example");
	expect(result).toContain("`<Test />`");
	expect(result).not.toMatch(/Note|Badge|expression|internal/);
});
