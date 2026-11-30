---
"@statefulcss/core": patch
---

Core reads a Svelte `<style>`'s global CSS as a plain sheet beside its scoped one. Global CSS is what Svelte ships without the file's class: a top-level `:global { }` block and a selector that starts with `:global` and a space, with the rules nested in them; and a selector that is `:global(…)` alone, with the nested rules about it (`&:hover`). In `:global(X) Y`, Svelte adds the class to Y, so Y stays scoped, and so does a rule nested in `:global(X)` without `&`. `:global()` inside a rule or a scope, around part of a compound, or in a list beside a scoped selector stays an escape. Svelte reads `:global` only in lowercase.
