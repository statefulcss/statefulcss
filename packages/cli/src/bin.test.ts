import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// The built command, as a person runs it.
const bin = fileURLToPath(new URL("../dist/bin.js", import.meta.url));
const fixture = fileURLToPath(
	new URL("../../project/fixtures/component-names/different-names/", import.meta.url),
);

describe("the statefulcss command", () => {
	it("ends a clean run with 0 when the reader closes the pipe early", async () => {
		const child = spawn(process.execPath, [bin, "check"], {
			cwd: fixture,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let error = "";
		child.stderr.on("data", (chunk: Buffer) => (error += chunk.toString()));
		// The reader goes away before the command writes anything.
		child.stdout.destroy();
		const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
		expect(error).toBe("");
		expect(code).toBe(0);
	});

	it("stops watching on Ctrl+C, and exits with 0", async () => {
		const child = spawn(process.execPath, [bin, "check", "--watch"], {
			cwd: fixture,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let error = "";
		child.stderr.on("data", (chunk: Buffer) => (error += chunk.toString()));
		const closed = new Promise<number | null>((resolve) => child.on("close", resolve));
		while (!error.includes("Watching for changes")) {
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		child.kill("SIGINT");
		expect(await closed).toBe(0);
	});
});
