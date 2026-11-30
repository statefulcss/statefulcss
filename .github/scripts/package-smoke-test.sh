#!/usr/bin/env bash
# Installs the packed packages into an empty project with npm, the way users do,
# and checks they work on the current Node version.
# Usage: package-smoke-test.sh <directory with packed .tgz files>
set -euo pipefail

packs="$(cd "${1:?usage: package-smoke-test.sh <packs-dir>}" && pwd)"
work="$(mktemp -d)"
cd "$work"

echo "Node $(node --version), npm $(npm --version)"
npm init -y >/dev/null

# Exits 0 when the current Node is at least the given version (major.minor or major.minor.patch).
node_at_least() {
	node -e '
		const have = process.versions.node.split(".").map(Number);
		const want = process.argv[1].split(".").map(Number);
		for (let i = 0; i < 3; i++) {
			const [a, b] = [have[i] ?? 0, want[i] ?? 0];
			if (a !== b) process.exit(a > b ? 0 : 1);
		}
		process.exit(0);
	' "$1"
}

check_plugin() {
	local version
	version="$(npx --no-install stylelint --version)"
	if ! output="$(npx --no-install stylelint fixture.css 2>&1)"; then
		echo "Expected Stylelint $version to pass fixture.css with the recommended config, but it failed:"
		echo "$output"
		exit 1
	fi
	# A wrong component must fail with exactly the rules it breaks, so a plugin whose rules don't run fails here.
	output="$(npx --no-install stylelint wrong.css --formatter json 2>&1 || true)"
	if ! node -e '
		const [result] = JSON.parse(process.argv[1]);
		const rules = [...new Set(result.warnings.map((warning) => warning.rule))].sort();
		const expected = ["statefulcss/bind-once", "statefulcss/blocking-states-win"];
		if (JSON.stringify(rules) !== JSON.stringify(expected)) {
			console.error(`Expected wrong.css to fail with ${expected.join(", ")}, got ${rules.join(", ") || "nothing"}`);
			process.exit(1);
		}
	' "$output"; then
		echo "$output"
		exit 1
	fi
	echo "Stylelint plugin with Stylelint $version: ok"
}

# Exits 0 when the current Node is one Stylelint 18, and so the plugin, supports: ^22.22.2 || ^24.15.0 || >=26.0.0.
supports_stylelint_18() {
	node_at_least 26.0.0 ||
		{ node_at_least 24.15.0 && ! node_at_least 25.0.0; } ||
		{ node_at_least 22.22.2 && ! node_at_least 23.0.0; }
}

# Config and core (>=22.18.0, the first Node 22 that strips types from .ts configs).
if node_at_least 22.18; then
	npm install --no-audit --no-fund \
		"$packs"/statefulcss-config-*.tgz \
		"$packs"/statefulcss-core-*.tgz

	node --input-type=module -e '
		await import("@statefulcss/config");
		await import("@statefulcss/core");
		import.meta.resolve("@statefulcss/config/schema.json");
	'
	echo "Config and core: ok"

	# The config as users write it: a .ts config that imports defineConfig, then configs that are wrong on purpose.
	# Each is in its own folder, the nearest config for the file there.
	mkdir config-ts config-commonjs config-broken
	printf '{ "type": "module" }\n' >config-ts/package.json
	printf 'import { defineConfig } from "@statefulcss/config";\n\nexport default defineConfig({ strict: true });\n' \
		>config-ts/statefulcss.config.ts
	printf '{ "type": "commonjs" }\n' >config-commonjs/package.json # what npm 11's npm init writes
	cp config-ts/statefulcss.config.ts config-commonjs/
	printf '{ "blockingState": [":disabled"] }\n' >config-broken/statefulcss.config.json
	node --input-type=module -e '
		import { ConfigError, loadConfig } from "@statefulcss/config";

		const settings = await loadConfig("config-ts/fixture.css");
		if (settings.strict !== true) {
			throw new Error(`Expected strict: true from config-ts/statefulcss.config.ts, got ${JSON.stringify(settings)}`);
		}
		console.log("A .ts config with defineConfig: ok");

		async function expectError(file, kind, text) {
			try {
				await loadConfig(file);
			} catch (error) {
				if (error instanceof ConfigError && error.kind === kind && error.message.includes(text)) {
					console.log(`The ${kind} error: ok\n  ${error.message}`);
					return;
				}
				throw error;
			}
			throw new Error(`Expected a ${kind} error for ${file}`);
		}
		await expectError("config-broken/fixture.css", "unknown-key", "Did you mean \"blockingStates\"?");
		await expectError("config-commonjs/fixture.css", "unreadable", "set \"type\": \"module\" in package.json");
	'
else
	echo "Config and core: skipped (require Node >=22.18.0)"
fi

# Stylelint plugin, on the Node versions Stylelint 18 supports.
# It installs with config and core: the plugin's tarball depends on the exact versions of the other two.
if supports_stylelint_18; then
	npm install --no-audit --no-fund \
		"$packs"/statefulcss-config-*.tgz \
		"$packs"/statefulcss-core-*.tgz \
		"$packs"/statefulcss-stylelint-plugin-*.tgz \
		stylelint@18

	printf '[data-component="button"] {\n\tcolor: red;\n}\n' >fixture.css
	# The hover repeats "opacity" instead of setting its state variable, and isn't guarded against :disabled.
	cat >wrong.css <<'CSS'
[data-component="button"] {
	--s-opacity: 1;
	opacity: var(--s-opacity);

	&:hover {
		opacity: 0.9;
	}
	&:disabled {
		--s-opacity: 0.5;
	}
}
CSS
	# The package README's quick start, in a project npm made CommonJS.
	printf 'export default { extends: ["@statefulcss/stylelint-plugin/recommended"] };\n' >stylelint.config.mjs

	# The latest Stylelint 18, then the lowest version the plugin's peer range allows.
	check_plugin
	npm install --no-audit --no-fund stylelint@18.0.0
	check_plugin
else
	echo "Stylelint plugin: skipped (requires Node ^22.22.2, ^24.15.0 or >=26)"
fi

# CLI (>=22.18.0, as config and core, which it loads). It installs with config, core and project: its tarball
# depends on their exact versions.
if node_at_least 22.18; then
	npm install --no-audit --no-fund \
		"$packs"/statefulcss-config-*.tgz \
		"$packs"/statefulcss-core-*.tgz \
		"$packs"/statefulcss-project-*.tgz \
		"$packs"/statefulcss-[0-9]*.tgz
	npx --no-install statefulcss --version

	# Two projects: one whose names are unique, and one with the same root in two files.
	mkdir -p check-clean check-clash
	printf '{}\n' >check-clean/statefulcss.config.json
	printf '[data-component="card"] {\n\tcolor: red;\n}\n' >check-clean/card.css
	printf '[data-component="dialog"] {\n\tcolor: red;\n}\n' >check-clean/dialog.css
	cp check-clean/statefulcss.config.json check-clean/card.css check-clash/
	cp check-clean/card.css check-clash/other.css
	npx --no-install statefulcss check --project check-clean
	# Exit code 1 means findings; 2 would mean the run failed. The report must hold the error itself.
	status=0
	output="$(npx --no-install statefulcss check --project check-clash)" || status=$?
	if [ "$status" -ne 1 ] || ! grep -qE '^  1:1 +error +.*component-names$' <<<"$output"; then
		echo "Expected statefulcss check to exit with 1 and a component-names error on check-clash, got $status:"
		echo "$output"
		exit 1
	fi

	# Watch mode: a clash written while it watches is printed, and Ctrl+C ends it with 0. Recursive fs.watch is
	# the system's own, so this runs it on Linux.
	mkdir -p check-watch/src
	cp check-clean/statefulcss.config.json check-clean/card.css check-watch/
	node_modules/.bin/statefulcss check --watch --project check-watch >watch.out 2>watch.err &
	watcher=$!
	# Whatever fails below, no watcher is left running.
	trap 'kill -KILL "$watcher" 2>/dev/null || true' EXIT
	fail_watch() {
		echo "statefulcss check --watch: $1"
		cat watch.out watch.err
		exit 1
	}
	wait_for() {
		for _ in $(seq 100); do
			grep -q "$1" "$2" && return 0
			sleep 0.1
		done
		fail_watch "never printed \"$1\""
	}
	wait_for "Watching for changes" watch.err
	cp check-clean/card.css check-watch/src/other.css
	wait_for "1 error" watch.out
	kill -INT "$watcher"
	for _ in $(seq 50); do
		kill -0 "$watcher" 2>/dev/null || break
		sleep 0.1
	done
	kill -0 "$watcher" 2>/dev/null && fail_watch "still running 5 seconds after Ctrl+C"
	status=0
	wait "$watcher" || status=$?
	[ "$status" -eq 0 ] || fail_watch "expected exit code 0 on Ctrl+C, got $status"
	# One report at the start and one for the clash, which names the new file.
	[ "$(grep -c "Findings changed" watch.out)" -eq 1 ] || fail_watch "expected the report to print again once"
	grep -q "also at check-watch/src/other.css" watch.out || fail_watch "the clash doesn't name src/other.css"
	trap - EXIT
	echo "CLI: ok"
else
	echo "CLI: skipped (requires Node >=22.18.0)"
fi
