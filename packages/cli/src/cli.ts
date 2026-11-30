import { readFileSync } from "node:fs";

import { Command, CommanderError, InvalidArgumentError, Option } from "commander";

import { type CheckOptions, exitCodes, formats, type Io, runCheck } from "./check.js";
import { watchCheck } from "./watch.js";

type PackageJson = {
	version?: unknown;
};

export function readPackageVersion(): string {
	const packageJsonUrl = new URL("../package.json", import.meta.url);
	const packageJson = JSON.parse(readFileSync(packageJsonUrl, "utf8")) as PackageJson;

	if (typeof packageJson.version !== "string" || packageJson.version.length === 0) {
		return "0.0.0";
	}

	return packageJson.version;
}

let listening = false;

/** The process's own streams and folder. */
export function processIo(): Io {
	if (!listening) {
		// When the reader of a pipe closes it (`statefulcss check | head`), the rest of the output has nowhere to go.
		// That's no failure of the run, so the exit code stays the run's own.
		process.stdout.on("error", (error: NodeJS.ErrnoException) => {
			if (error.code !== "EPIPE") throw error;
		});
		listening = true;
	}
	return {
		cwd: process.cwd(),
		out: (text) => process.stdout.write(text),
		error: (text) => process.stderr.write(text),
		// Off when the output isn't a terminal, or NO_COLOR is set.
		color: process.stdout.hasColors?.() ?? false,
	};
}

/** The program. A command's exit code is kept in `result.code`, so tests can run it without exiting. */
export function createProgram(
	version = readPackageVersion(),
	io: Io = processIo(),
	result: { code: number } = { code: 0 },
): Command {
	const program = new Command();

	program
		.name("statefulcss")
		.description("Command line tools for Stateful CSS")
		.version(version, "-v, --version", "Print the current version.")
		.helpOption("-h, --help", "Print command help.")
		.showHelpAfterError()
		.exitOverride()
		.configureOutput({ writeOut: io.out, writeErr: io.error });

	program
		.command("check")
		.description(
			"Check what spans the project's files, which a linter that reads one file at a time can't: a component name used twice, a component variable read by two components, a query variable written by two.",
		)
		.option(
			"--project <folder>",
			"The project's folder. Default: where the nearest config is, from the working directory.",
		)
		.addOption(
			new Option("--format <name>", "stylish for people, or json for tools.")
				.choices(formats)
				.default("stylish"),
		)
		.option("--max-warnings <n>", "Fail when there are more warnings than this.", nonNegativeInteger)
		.option("--quiet", "Print errors only. Warnings don't count toward --max-warnings.")
		.option("--verbose", "Also list the files that weren't read, and why.")
		.option(
			"--watch",
			"Check again as files change, printing only when the findings change. Ctrl+C stops it.",
		)
		.action(async (options: CheckOptions) => {
			result.code = options.watch ? await watchUntilStopped(options, io) : await runCheck(options, io);
		});

	return program;
}

/** Watches until the run's signal aborts, or else until Ctrl+C or SIGTERM, which end it with 0. */
async function watchUntilStopped(options: CheckOptions, io: Io): Promise<number> {
	if (io.signal) return watchCheck(options, io, io.signal);
	const controller = new AbortController();
	const stop = (): void => controller.abort();
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
	try {
		return await watchCheck(options, io, controller.signal);
	} finally {
		process.off("SIGINT", stop);
		process.off("SIGTERM", stop);
	}
}

function nonNegativeInteger(value: string): number {
	if (!/^\d+$/.test(value)) throw new InvalidArgumentError("Give a whole number, 0 or more.");
	return Number(value);
}

/** Runs the program on arguments and gives its exit code: 2 for a bad option, as for any failed run. */
export async function run(argv: readonly string[], io: Io = processIo(), version?: string): Promise<number> {
	const result = { code: 0 };
	const program = createProgram(version, io, result);
	try {
		await program.parseAsync([...argv]);
		return result.code;
	} catch (error) {
		if (error instanceof CommanderError) {
			return error.code === "commander.helpDisplayed" ||
				error.code === "commander.version" ||
				error.exitCode === 0
				? exitCodes.clean
				: exitCodes.failed;
		}
		// A fault of the command's own: its message, without the stack, which says nothing to the person running it.
		io.error(`statefulcss: ${error instanceof Error ? error.message : String(error)}\n`);
		return exitCodes.failed;
	}
}
