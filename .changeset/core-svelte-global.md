---
"@statefulcss/core": patch
---

Core reads a Svelte `<style>`'s global CSS as a plain sheet beside its scoped one, as Svelte ships it without the file's class: a top-level `:global { }` block, and a rule whose selectors each start with `:global(…)` around a whole compound or with `:global` and a space. `:global()` inside a rule or a scope, around part of a compound, or in a list beside a scoped selector stays an escape, and what it selects belongs to no component.
