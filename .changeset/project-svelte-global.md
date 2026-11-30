---
"@statefulcss/project": patch
---

A Svelte root written in global CSS (`:global([data-component="card"])`, or inside a `:global { }` block) ships as written, so `component-names` reports it against a component with the same root in another file.
