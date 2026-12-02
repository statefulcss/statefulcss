// Keeps the browser's theme color in step with the page's theme.
//
// A <meta name="theme-color"> can't read CSS, so this script resolves the theme's color and copies
// it into the tags. It reads --t-color-browser-ui when a theme sets one, and the page background
// otherwise. A hidden probe resolves the variable, because the variable's own value is the raw
// text (a light-dark() call, for example), not a color. The head ships static light and dark
// values for the first paint and for visitors without JavaScript; this replaces both with the
// resolved color.
//
// It runs again when the theme or the color scheme changes on <html>, when the system scheme
// changes, and after every <ClientRouter /> page swap, which brings the static tags back.

const META = 'meta[name="theme-color"]';
const SOURCE = "var(--t-color-browser-ui, var(--t-color-background-base, Canvas))";

let context: CanvasRenderingContext2D | null | undefined;

/** Any CSS color as #rrggbb, so browsers that don't parse newer color syntax still read it. */
function toHex(color: string): string | undefined {
	context ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!context) return undefined;

	context.clearRect(0, 0, 1, 1);
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
	if (alpha === 0) return undefined;

	return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function resolveThemeColor(): string | undefined {
	const probe = document.createElement("span");
	probe.hidden = true;
	probe.style.backgroundColor = SOURCE;
	document.body.append(probe);
	const color = getComputedStyle(probe).backgroundColor;
	probe.remove();

	return toHex(color);
}

function update() {
	const color = resolveThemeColor();
	if (!color) return;
	for (const meta of document.querySelectorAll<HTMLMetaElement>(META)) meta.content = color;
}

update();
new MutationObserver(update).observe(document.documentElement, {
	attributes: true,
	attributeFilter: ["data-theme", "data-scheme"],
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", update);
document.addEventListener("astro:after-swap", update);
