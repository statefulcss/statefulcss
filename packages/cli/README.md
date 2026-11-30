# Stateful CSS CLI

Command line tools for Stateful CSS.

## Installation

Run without installing globally:

```bash
pnpm dlx statefulcss --help
```

Or install globally:

```bash
npm install -g statefulcss
statefulcss --help
```

## Usage

```bash
statefulcss check
statefulcss --help
statefulcss --version
```

## `statefulcss check`

Checks what spans the project's files, which the Stylelint plugin can't see because it reads one file at a time. It doesn't run Stylelint, and it doesn't repeat the plugin's rules.

```bash
statefulcss check [options]
```

| Option               | What it does                                                     |
| -------------------- | ---------------------------------------------------------------- |
| `--project <folder>` | Where to look for the config. Default: the working directory.    |
| `--format <name>`    | `stylish` for people (the default), or `json` for tools.         |
| `--max-warnings <n>` | Fail when there are more warnings than this.                     |
| `--quiet`            | Print errors only. Warnings don't count toward `--max-warnings`. |
| `--verbose`          | Also list the files that weren't read, and why.                  |
| `--watch`            | Check again as files change. Ctrl+C stops it.                    |

**The project** is the folder of the nearest `statefulcss.config` (or `"statefulcss"` key in `package.json`), and every file in it that the `files` setting matches and `ignoreFiles` doesn't. With no config, it's the folder the search started from (the one `--project` names, or the one the command runs in), with the default settings. A folder below with its own config is another project. `check` takes no file names: a name is unique only against every file, so it always reads the whole project.

**What it checks:**

- **`component-names`:** a component is defined once. Two files with the same root selector, where the build keeps their styles apart nowhere, are an error: `[data-component="card"]` in two `.css` files, or in a `.css` file and an Astro `<style>`. Two components with the same name whose styles stay apart, as in Astro, Vue scoped or Svelte `<style>` blocks, get a warning. A class root in a CSS Module is left out, tagged or not: it ships under its own name in each file. With `componentRoot: "attribute"`, the default, a plain class is no component unless an `@component` tag names it.
- **`component-variable-owners`:** a `--c-*` name is read by one component. A component variable is global whatever the build does, so when two components read `--c-card-gap`, setting it changes both. It reports each pair of components that read the same names, scoped blocks and CSS Modules included. Any number of components may write it, to set it for the components inside them.
- **`query-variable-owners`:** a `--q-*` name is written by one component. A query variable inherits, so with two writers an element can get its answer from the wrong one. A component and a global element (`:root`, `html`) writing it are two writers too. Any number of components may ask about it with `@container style()`.

A file that only styles the parts of a component defined in another file, and a plain class under attribute roots, read and write nothing for the two variable checks.

**Turning a check down or off:** the `checks` setting gives each check `"error"` (the default), `"warning"` or `"off"`. `"warning"` makes all of a check's findings warnings; `"error"` keeps the check's own, so `component-names` still warns about names whose styles stay apart.

```json
{
	"checks": { "component-names": "warning" }
}
```

**What it prints:** the findings by file, each with its other places, and a summary that always says what wasn't read: files it can't open or parse, and files with syntax it doesn't read, such as an `@include` or `#{$name}`. `--verbose` lists them. None of them changes the exit code.

**`--format json`** prints one JSON object for tools: `version` (1), `project` (the project's folder), the counts of `files` read and `components` (each definition counts, so two CSS Modules with a `.root` each are two), the `findings`, and what wasn't checked: `notRead` (files), `notFullyRead` (syntax in a file that wasn't read) and `notChecked` (components with such syntax). Each finding has its `check`, `severity`, `message`, `at` (a place: `file` from the project's folder, `line`, `column`, `endLine`, `endColumn`) and `related` (its other places, each with a message). `--quiet` leaves warnings out of it too. When the run fails (exit code 2), nothing goes to stdout; the reason is on stderr.

**`--watch`** prints the findings, then watches the project's folder and checks again when a file changes. It prints again, after a line with the time, only when what it reports changes: the findings, or a file it can't read. A save that changes neither prints nothing. A change to the config, or to a `package.json`, reads the whole project again. While the config is broken, it prints the error and goes on with the last settings that worked; once the config is fixed, it prints the report again, even when it's the same. Changes in `node_modules` and dot folders are ignored. With no file matching `files` yet, it says so and waits for one. With `--format json`, each report is one line. Ctrl+C ends it with exit code 0; it ends with 2 when the project's folder is deleted. It uses Node's own recursive file watching, which works on macOS, Linux and Windows. A file a JavaScript or TypeScript config imports isn't watched, and Node keeps the first version it loaded: after changing one, restart the watch.

**Exit codes:**

| Code | Meaning                                                                         |
| ---- | ------------------------------------------------------------------------------- |
| 0    | No errors, and no more warnings than `--max-warnings` allows                    |
| 1    | At least one error, or too many warnings                                        |
| 2    | The run itself failed: a config error, a bad option, or no file matched `files` |

**In CI,** run it after Stylelint. It needs no build, since it reads source files:

```json
{
	"scripts": {
		"check:css": "statefulcss check"
	}
}
```

SCSS needs `postcss-scss` installed, as it is for Stylelint.

## License

MIT. See [LICENSE](./LICENSE).

Maintained by [Human Interface Studio](https://humaninterface.studio).
