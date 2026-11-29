---
"@statefulcss/stylelint-plugin": patch
---

`parts-in-scope` warns about two placements that work only while everything stays in one file: a slot without `:global()` in an Astro scoped `<style>`, and another component's root selected by its class from a root block (`& > .sidebar`), which a slot replaces. `part-variables` says plainly why `[data-part]` or `[data-slot]` with no value can't read a part variable.
