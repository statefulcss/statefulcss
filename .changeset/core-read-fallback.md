---
"@statefulcss/core": patch
---

A read keeps its fallback's text: `var(--t-space-2)` in `var(--c-card-gap, var(--t-space-2))`. It's cut from the value as written, from the first thing after the comma to the last before the closing parenthesis, so an escaped space stays in it. A declaration's value comes from PostCSS without its comments, so a fallback from the model has none either. The fallback is undefined when the `var()` has none, and empty for `var(--a,)`. `readsOf` gives it too.
