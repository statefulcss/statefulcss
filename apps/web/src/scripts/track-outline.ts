import { revealInFade } from "./reveal-in-fade";

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

function landingLine(): number {
	return parseFloat(getComputedStyle(document.documentElement).scrollPaddingBlockStart) || 0;
}

function maxScroll(): number {
	return document.documentElement.scrollHeight - innerHeight;
}

// The middle of the visible area. Near either end of the page it slides to that edge, so the
// first and last sections each become current in turn.
function readingLine(): number | undefined {
	const max = maxScroll();
	if (max <= 0) return undefined;
	const top = landingLine();
	const middle = (top + innerHeight) / 2;
	const up = middle - top;
	const down = innerHeight - middle;
	// On a short page, the two slides share the scroll range.
	const scale = Math.min(1, max / (up + down));
	const y = scrollTop();
	const left = max - y;
	if (y < up * scale) return top + up * (y / (up * scale));
	if (left < down * scale) return innerHeight - down * (left / (down * scale));
	return middle;
}

function currentId(ids: string[]): string | undefined {
	const line = readingLine();
	// A page that doesn't scroll: only a lone title can be current.
	if (line === undefined) return ids.length === 1 ? ids[0] : undefined;
	let current: string | undefined;
	for (const id of ids) {
		const heading = document.getElementById(id);
		if (!heading) continue;
		if (heading.getBoundingClientRect().top > line + 1) break;
		current = id;
	}
	return current;
}

// False after a refresh that restored a scroll position away from the hash.
function landedOn(id: string): boolean {
	const heading = document.getElementById(id);
	if (!heading) return false;
	const line = landingLine();
	const top = heading.getBoundingClientRect().top;
	if (Math.abs(top - line) <= 2) return true;
	const atEnd = scrollY >= maxScroll() - 1;
	return atEnd && top > line && top < innerHeight;
}

// Safari reports positions past either end while the page bounces.
function scrollTop(): number {
	return Math.min(Math.max(scrollY, 0), Math.max(maxScroll(), 0));
}

function hashId(): string {
	return decodeURIComponent(location.hash.slice(1));
}

export function trackOutline(outline: Element): () => void {
	const links = [...outline.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
	const ids = links.map((link) => decodeURIComponent(link.hash.slice(1)));

	// A clicked or linked heading stays current until the visitor scrolls.
	let pinned = ids.includes(hashId()) && landedOn(hashId()) ? hashId() : undefined;
	let shown: string | undefined;
	let lastY = scrollTop();
	let resized = false;
	let frame = 0;

	const update = () => {
		frame = 0;
		const y = scrollTop();
		const direction = Math.sign(y - lastY);
		lastY = y;

		// A scroll event that didn't move the page, like Safari's bounce, changes nothing.
		if (!pinned && direction === 0 && !resized && shown !== undefined) return;
		resized = false;
		let id = pinned ?? currentId(ids);

		// Never move against the scroll: after a click, the rule can be one heading ahead.
		if (!pinned && id !== undefined && shown !== undefined) {
			const next = ids.indexOf(id);
			const now = ids.indexOf(shown);
			if ((direction < 0 && next > now) || (direction > 0 && next < now)) id = shown;
		}

		if (id === shown) return;
		shown = id;
		for (const [index, link] of links.entries()) {
			if (ids[index] === id) {
				link.setAttribute("aria-current", "true");
				revealInFade(outline, link);
			} else {
				link.removeAttribute("aria-current");
			}
		}
	};
	const schedule = () => {
		frame ||= requestAnimationFrame(update);
	};
	// Drop the stale hash. Keep history.state: the router stores the scroll position there.
	const onScroll = () => {
		if (!pinned && ids.includes(hashId())) {
			history.replaceState(history.state, "", location.pathname + location.search);
		}
		schedule();
	};
	// No update: wait for an actual scroll.
	const release = () => {
		pinned = undefined;
	};
	const onResize = () => {
		resized = true;
		schedule();
	};
	const releaseOnKey = (event: KeyboardEvent) => {
		if (SCROLL_KEYS.has(event.key)) release();
	};
	// Outline links and heading anchors. Pointerdown releases first, then this pins.
	const pinOnClick = (event: MouseEvent) => {
		if (!(event.target instanceof Element)) return;
		const link = event.target.closest<HTMLAnchorElement>('a[href*="#"]');
		if (!link || link.pathname !== location.pathname) return;
		const id = decodeURIComponent(link.hash.slice(1));
		if (!ids.includes(id)) return;
		pinned = id;
		update();
	};
	const pinOnHash = () => {
		if (!ids.includes(hashId())) return;
		pinned = hashId();
		update();
	};

	addEventListener("scroll", onScroll, { passive: true });
	addEventListener("resize", onResize);
	addEventListener("wheel", release, { passive: true });
	addEventListener("touchstart", release, { passive: true });
	addEventListener("pointerdown", release);
	addEventListener("keydown", releaseOnKey);
	addEventListener("hashchange", pinOnHash);
	document.addEventListener("click", pinOnClick);
	update();

	return () => {
		removeEventListener("scroll", onScroll);
		removeEventListener("resize", onResize);
		removeEventListener("wheel", release);
		removeEventListener("touchstart", release);
		removeEventListener("pointerdown", release);
		removeEventListener("keydown", releaseOnKey);
		removeEventListener("hashchange", pinOnHash);
		document.removeEventListener("click", pinOnClick);
		cancelAnimationFrame(frame);
	};
}
