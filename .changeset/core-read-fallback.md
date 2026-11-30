---
"@statefulcss/core": patch
---

A read keeps its fallback's text, as written: `var(--t-space-2)` in `var(--c-card-gap, var(--t-space-2))`. It's undefined when the `var()` has no fallback, and empty for `var(--a,)`. `readsOf` gives it too.
