---
"@statefulcss/stylelint-plugin": patch
---

A component lives in one kind of CSS in its file. `parts-in-scope` now reports a component styled in both the scoped and the global CSS of a file: a Vue file's `<style scoped>` and plain `<style>`, an Astro file's `<style>` and `<style is:global>`, or a Svelte `<style>`'s scoped rules and its `:global { }` block or `:global(…)` rules. It's reported where the second kind starts, naming the line of the first. `no-undeclared-state-variables` no longer skips its checks for such a component. Two Vue `<style scoped>` blocks are one kind, and a CSS Module's classes are its own, so neither is reported.
