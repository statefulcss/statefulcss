# Stateful CSS Project

Reads a whole Stateful CSS project and checks what spans its files: names that must be unique across the project, which a linter that reads one file at a time can't see.

It's internal. Don't install it yourself: it comes with the `statefulcss` command line tool, and the other Stateful CSS tools that read a project use it too. Before 1.0, its API can change in any minor version.

## What it does

```js
import { openProject } from "@statefulcss/project";

const project = await openProject({ folder: "." });
for (const finding of project.findings()) console.log(finding.message);
```

1. **It finds the config** the way the Stylelint plugin does, up from the folder. The config's folder is the project's folder. With no config, the folder you gave is, with the default settings.
2. **It lists the files** under that folder that `files` matches and `ignoreFiles` doesn't. It always leaves out `node_modules`, folders whose name starts with a dot, and folders with a config of their own, which are other projects.
3. **It parses each file by its extension.** `.css` with PostCSS, `.scss` with `postcss-scss`, and `.astro`, `.vue`, `.svelte` and `.html` with `postcss-html`, one stylesheet for each `<style>` block. It doesn't read the project's Stylelint config. A file it can't parse is listed with the reason, and nothing in it is checked.
4. **It turns each file into its facts:** plain JSON with the file's components, their names, how the build isolates each root, and where its root blocks and scopes are written. A file's facts depend only on its text and the settings.
5. **It joins the facts by name,** and runs the checks over them.

## Installing

`postcss-scss` is an optional peer: only a project with `.scss` files needs it, and such a project already has it for Stylelint. Without it, `.scss` files are listed as not read.

## The checks

### `component-names`

A component is defined once.

- **An error:** two files have a root block with the same root selector, and the build keeps them apart nowhere, so their styles apply to the same elements. `[data-component="card"]` in two `.css` files, or in two CSS Modules, since attributes aren't hashed. A root in a scoped block meets a root in global CSS: the global one matches both.
- **A warning:** two components with the same name in scoped blocks (Astro's `<style>`, Vue's `<style scoped>`, Svelte's `<style>`). Their styles stay apart, but the name means two components in devtools and in markup.
- **Nothing:** two root blocks in one file (that's one component), two class roots in CSS Modules (each ships under its own name), and a file that only styles another file's parts.

## License

MIT
