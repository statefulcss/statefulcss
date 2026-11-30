// Which files make up a project: those under its folder that `files` matches and `ignoreFiles` doesn't, leaving out
// node_modules, folders whose name starts with a dot, and nested projects.
import { glob } from "node:fs/promises";
import path from "node:path";

import { ConfigError, findConfig, type Settings } from "@statefulcss/config";

/** A path from the project's folder, with `/` between folders, as globs and places write it. */
export function relativePath(folder: string, file: string): string {
	return path.relative(folder, file).split(path.sep).join("/");
}

/**
 * The project's files, as absolute paths in a stable order. `configFile` is the project's own config, undefined with
 * none: a file whose nearest config is another one belongs to that other project.
 */
export async function listFiles(
	folder: string,
	settings: Settings,
	configFile: string | undefined,
): Promise<string[]> {
	const listed: string[] = [];
	const exclude = (entry: string | { readonly name: string }): boolean => {
		const name = path.basename(typeof entry === "string" ? entry : entry.name);
		return name === "node_modules" || (name.startsWith(".") && name !== "." && name !== "..");
	};
	for await (const entry of glob([...settings.files], { cwd: folder, exclude })) {
		const relative = entry.split(path.sep).join("/");
		if (settings.ignoreFiles.some((pattern) => path.matchesGlob(relative, pattern))) continue;
		listed.push(relative);
	}

	const files: string[] = [];
	for (const relative of [...new Set(listed)].sort()) {
		const file = path.join(folder, relative);
		if (await belongsTo(file, configFile)) files.push(file);
	}
	return files;
}

/** Whether a file's nearest config is the project's, as the plugin decides which config a file follows. */
async function belongsTo(file: string, configFile: string | undefined): Promise<boolean> {
	try {
		return (await findConfig(file)).file === configFile;
	} catch (error) {
		// A config that can't be read, below the project's own, starts another project.
		if (error instanceof ConfigError) return false;
		throw error;
	}
}
