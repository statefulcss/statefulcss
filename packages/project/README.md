# Stateful CSS Project

Reads a whole Stateful CSS project and checks what spans its files: names that must be unique across the project, and variables that must have one owner, which a linter that reads one file at a time can't see.

It's internal. Don't install it yourself: it comes with the `statefulcss` command line tool, and the other Stateful CSS tools that read a project use it too. Before 1.0, its API can change in any minor version.

## What it does

```js
import { openProject } from "@statefulcss/project";

const project = await openProject({ folder: "." });
for (const finding of project.findings()) console.log(finding.message);
```

1. **It finds the config** the way the Stylelint plugin does, up from the folder. The config's folder is the project's folder. With no config, the folder you gave is, with the default settings.
2. **It lists the files** under that folder that `files` matches and `ignoreFiles` doesn't. It always leaves out `node_modules`, folders whose name starts with a dot, and folders with a config of their own, which are other projects. It reads a file only at its own path: nothing is read through a symbolic link.
3. **It parses each file by its extension.** `.css` with PostCSS, `.scss` with `postcss-scss`, and `.astro`, `.vue`, `.svelte` and `.html` with `postcss-html`, one stylesheet for each `<style>` block. Inline `style` attributes aren't read, and neither is a `<style>` written inside an Astro or Svelte `{…}` expression. It doesn't read the project's Stylelint config. A file it can't open or parse is listed with the reason, and nothing in it is checked. A `<style lang="…">` block it has no parser for is listed too.
4. **It turns each file into its facts:** plain JSON with the file's components, their names, how the build isolates each root, and where its root blocks and scopes are written. Each component also lists the `--c-*` it reads and writes, the `--q-*` it writes and asks about with style queries, and its elements that hold syntax core can't read. A `--q-*` written on a global element (`:root`, `html`) is listed apart. Each component's facts also hold its doc comment, the attributes and pseudo-class states its selectors ask about, its parts and slots, and, for each `--q-*` write, its value and what it waits for. A file's facts list the container names and the `--t-*` tokens it declares. A file's facts depend only on its path, its text and the settings.
5. **It joins the facts by name,** indexing every component, the `--c-*` that components read and write, the `--q-*` that components and global elements write, that components ask about with style queries and that doc comments list under `@queries`, every container name and every token, and runs the checks over them, as the `checks` setting asks: `"off"` runs none of a check, `"warning"` makes its findings warnings, and `"error"` keeps the check's own.

## Keeping a project open

A watcher, an editor or a bundler keeps the project open and tells it what changed. One file's facts depend only on that file, so a change reads that one file again and joins the graph again.

```js
await project.update("src/card.css"); // read it again from disk
await project.update("src/card.css", text); // or from text an editor holds, saved or not
await project.remove("src/card.css"); // it's gone
await project.reload(); // the config changed: read everything again
```

- A file whose text has the same hash keeps its facts, and the graph stays as it was. Saving without changes costs one hash.
- A path the globs leave out, or that isn't a file, leaves the project if it was in it. A folder's path reads its files again, so a renamed folder takes two calls: its old path and its new one.
- Told of every change, the project is what opening it again would give, as long as no editor holds unsaved text. Unsaved text is read in place of the file's, but only for a file already on disk: a new file is read once it's saved.
- Changes run one at a time, in the order they were asked for.
- `reload` keeps a file's facts when the settings and the file's text are both unchanged, so reading everything again costs a hash for each file.
- When the config can't be read on `reload`, the project stays as it was and the error is thrown.

## Installing

`postcss-scss` is an optional peer: only a project with SCSS needs it, in `.scss` files or in `<style lang="scss">` blocks, and such a project usually has it already for Stylelint. It's looked for in the project's folder first, so a command installed elsewhere finds the project's own. Without it, `.scss` files and those blocks are listed as not read.

## The checks

### `component-names`

A component is defined once.

- **An error:** two files have a root block with the same root selector, and the build keeps them apart nowhere, so their styles apply to the same elements. `[data-component="card"]` in two `.css` files, or in two CSS Modules, since attributes aren't hashed. A root in a scoped block meets a root in global CSS: the global one matches both.
- **A warning:** two components with the same name whose styles stay apart: in scoped blocks (Astro's `<style>`, Vue's `<style scoped>`, Svelte's `<style>`), or written with different root selectors (`.card` and `[data-component="card"]`). The name still means two components in devtools and in markup. A name that already has an error gets no warning.
- **Nothing:** two root blocks in one file (that's one component), two class roots in CSS Modules (each ships under its own name), a file that only styles another file's parts, and a rule that names the root only on its way to a part (`[data-component="card"] [data-part="title"]`).

### `component-variable-owners`

A `--c-*` name is read by one component.

- **An error:** two components read the same full name. One finding for each pair, listing every name they share. Two components with the same name in scoped blocks are a pair too, since a variable is global.
- **Nothing:** components writing the same `--c-*` (that's how a component sets another's), one component reading it in many places, a file that only styles another file's parts, a plain class under attribute roots, and what `:global()` selects.

### `query-variable-owners`

A `--q-*` name is written by one component.

- **An error:** two components write the same full name, or a component and a global element do. One finding for each name, with every writer.
- **Nothing:** components asking about it with `@container style()`, one component writing it on its root and its parts, and global elements alone (`:root` in one theme file, `html` in another).

## License

MIT
