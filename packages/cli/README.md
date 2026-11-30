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
| `--max-warnings <n>` | Fail when there are more warnings than this.                     |
| `--quiet`            | Print errors only. Warnings don't count toward `--max-warnings`. |
| `--verbose`          | Also list the files that weren't read, and why.                  |

**The project** is the folder of the nearest `statefulcss.config` (or `"statefulcss"` key in `package.json`), and every file in it that the `files` setting matches and `ignoreFiles` doesn't. With no config, it's the folder the search started from (the one `--project` names, or the one the command runs in), with the default settings. A folder below with its own config is another project. `check` takes no file names: a name is unique only against every file, so it always reads the whole project.

**What it checks:**

- **`component-names`:** a component is defined once. Two files with the same root selector, where the build keeps their styles apart nowhere, are an error: `[data-component="card"]` in two `.css` files, or in a `.css` file and an Astro `<style>`. Two components with the same name whose styles stay apart, as in Astro, Vue scoped or Svelte `<style>` blocks, get a warning. A class root in a CSS Module is left out, tagged or not: it ships under its own name in each file. With `componentRoot: "attribute"`, the default, a plain class is no component unless an `@component` tag names it.

**What it prints:** the findings by file, each with its other places, and a summary that always says what wasn't read: files it can't open or parse, and files with syntax it doesn't read, such as an `@include` or `#{$name}`. `--verbose` lists them. None of them changes the exit code.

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
