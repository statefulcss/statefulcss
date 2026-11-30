// Which files make up a project: those under its folder that `files` matches and `ignoreFiles` doesn't, leaving out
// node_modules, folders whose name starts with a dot, and nested projects.
import { access, glob, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

import { configFileNames, packageJsonKey, type Settings } from "@statefulcss/config";

/** A path from the project's folder, with `/` between folders, as globs and places write it. */
export function relativePath(folder: string, file: string): string {
	return path.relative(folder, file).split(path.sep).join("/");
}

/**
 * The project's files, as absolute paths in a stable order. Only regular files are listed, and only where they are:
 * a path through a symbolic link is left out, so no file is read twice and none from outside the folder gets in.
 */
export async function listFiles(folder: string, settings: Settings): Promise<string[]> {
	// Globs match paths from the config's folder, however they're written.
	const fromFolder = (pattern: string): string => globFromFolder(folder, pattern);
	const patterns = settings.files.map(fromFolder);
	const ignored = settings.ignoreFiles.map(fromFolder);
	const listed = new Set<string>();
	for await (const entry of glob(patterns, {
		cwd: folder,
		exclude: (entry) => excludedName(typeof entry === "string" ? path.basename(entry) : entry.name),
		withFileTypes: true,
	})) {
		if (!entry.isFile()) continue;
		const file = path.join(entry.parentPath, entry.name);
		const relative = relativePath(folder, file);
		// A glob that reaches out of the folder (`../*.css`) reads nothing from another project.
		if (outside(relative)) continue;
		// A path written whole in a glob (`.hidden/a.css`) gets past the walk's exclusion; the rule is the same for it.
		if (relative.split("/").some(excludedName)) continue;
		// The walk and `path.matchesGlob` differ on a few forms (`a.css/**` lists the file `a.css`). A file is the
		// project's only when both agree, so one file checked alone gives the same answer as the listing.
		if (!patterns.some((pattern) => path.matchesGlob(relative, pattern))) continue;
		if (ignored.some((pattern) => path.matchesGlob(relative, pattern))) continue;
		listed.add(relative);
	}

	const realFolder = await realpath(folder);
	const boundaries = new Map<string, Promise<boolean>>();
	const files: string[] = [];
	for (const relative of [...listed].sort()) {
		if (await atItsOwnPath(folder, realFolder, relative, boundaries)) files.push(path.join(folder, relative));
	}
	return files;
}

/**
 * Whether one path is a file of the project, by the same rules as `listFiles`: a regular file under the folder, at
 * its own path, matched by `files` and not by `ignoreFiles`, outside node_modules, dot folders and nested projects.
 * A file that doesn't exist isn't one.
 */
export async function isProjectFile(folder: string, settings: Settings, file: string): Promise<boolean> {
	const relative = relativePath(folder, path.resolve(folder, file));
	if (outside(relative) || relative === "") return false;
	if (relative.split("/").some(excludedName)) return false;
	const matches = (patterns: readonly string[]) =>
		patterns.some((pattern) => path.matchesGlob(relative, globFromFolder(folder, pattern)));
	if (!matches(settings.files) || matches(settings.ignoreFiles)) return false;
	const isFile = await stat(path.join(folder, relative)).then(
		(stats) => stats.isFile(),
		() => false,
	);
	if (!isFile) return false;
	const realFolder = await realpath(folder).catch(() => undefined);
	return realFolder !== undefined && (await atItsOwnPath(folder, realFolder, relative, new Map()));
}

/** node_modules, and a file or folder whose name starts with a dot, are never part of a project. */
function excludedName(name: string): boolean {
	return name === "node_modules" || (name.startsWith(".") && name !== "." && name !== "..");
}

/** A path from the folder that leads out of it. */
export function outside(relative: string): boolean {
	return relative.startsWith("../") || relative === ".." || path.isAbsolute(relative);
}

/** Not in a nested project, and not reached through a link: a folder on the way may be one. */
async function atItsOwnPath(
	folder: string,
	realFolder: string,
	relative: string,
	boundaries: Map<string, Promise<boolean>>,
): Promise<boolean> {
	if (await inNestedProject(folder, relative, boundaries)) return false;
	const real = await realpath(path.join(folder, relative)).catch(() => undefined);
	return real === path.join(realFolder, relative);
}

/**
 * A glob as a path from the project's folder: `./src/**` is `src/**`, and an absolute glob or one through `../` that
 * leads back into the folder is written from it. One that leads outside stays as written, and matches no file of the
 * project.
 */
function globFromFolder(folder: string, pattern: string): string {
	const plain = pattern.replace(/^(?:\.\/)+/, "");
	if (!path.isAbsolute(plain) && !plain.startsWith("../")) return plain;
	const relative = relativePath(folder, path.resolve(folder, plain));
	return relative.startsWith("../") || path.isAbsolute(relative) ? plain : relative;
}

/** Whether a folder between the file and the project's folder has a config of its own: that's another project. */
async function inNestedProject(
	folder: string,
	relative: string,
	boundaries: Map<string, Promise<boolean>>,
): Promise<boolean> {
	const parts = relative.split("/").slice(0, -1);
	for (let depth = 1; depth <= parts.length; depth++) {
		const directory = path.join(folder, ...parts.slice(0, depth));
		let boundary = boundaries.get(directory);
		if (!boundary) {
			boundary = hasConfig(directory);
			boundaries.set(directory, boundary);
		}
		if (await boundary) return true;
	}
	return false;
}

/**
 * Whether a folder has a config: one of the config files, or a `package.json` with the `"statefulcss"` key. The file
 * is never run: its name is enough. A `package.json` that isn't JSON may hold the key, so it counts.
 */
async function hasConfig(directory: string): Promise<boolean> {
	for (const name of configFileNames) {
		if (await exists(path.join(directory, name))) return true;
	}
	let text: string;
	try {
		text = await readFile(path.join(directory, "package.json"), "utf8");
	} catch {
		return false;
	}
	try {
		const manifest: unknown = JSON.parse(text);
		return typeof manifest === "object" && manifest !== null && packageJsonKey in manifest;
	} catch {
		return true;
	}
}

async function exists(file: string): Promise<boolean> {
	try {
		await access(file);
		return true;
	} catch {
		return false;
	}
}
