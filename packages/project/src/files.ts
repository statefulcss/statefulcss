// Which files make up a project: those under its folder that `files` matches and `ignoreFiles` doesn't, leaving out
// node_modules, folders whose name starts with a dot, and nested projects.
import { access, glob, readFile, realpath } from "node:fs/promises";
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
	const realFolder = await realpath(folder);
	const exclude = (entry: string | { readonly name: string }): boolean => {
		const name = path.basename(typeof entry === "string" ? entry : entry.name);
		return name === "node_modules" || (name.startsWith(".") && name !== "." && name !== "..");
	};
	// Globs match paths from the config's folder, however they're written.
	const fromFolder = (pattern: string): string => globFromFolder(folder, pattern);
	const ignored = settings.ignoreFiles.map(fromFolder);
	const listed = new Set<string>();
	for await (const entry of glob(settings.files.map(fromFolder), {
		cwd: folder,
		exclude,
		withFileTypes: true,
	})) {
		if (!entry.isFile()) continue;
		const file = path.join(entry.parentPath, entry.name);
		const relative = relativePath(folder, file);
		// A glob that reaches out of the folder (`../*.css`) reads nothing from another project.
		if (relative.startsWith("../") || path.isAbsolute(relative)) continue;
		if (ignored.some((pattern) => path.matchesGlob(relative, pattern))) continue;
		listed.add(relative);
	}

	const boundaries = new Map<string, Promise<boolean>>();
	const files: string[] = [];
	for (const relative of [...listed].sort()) {
		const file = path.join(folder, relative);
		if (await inNestedProject(folder, relative, boundaries)) continue;
		// A folder on the way may be a link; the file is read only at its own path.
		const real = await realpath(file).catch(() => undefined);
		if (real !== path.join(realFolder, relative)) continue;
		files.push(file);
	}
	return files;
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
