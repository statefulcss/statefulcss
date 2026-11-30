---
"@statefulcss/project": patch
---

A component's facts now give each `--c-*` read its fallback's text. A name read twice in one declaration with two different fallbacks is listed once for each.

A component's facts now hold its doc comment (`doc`): its title, `@description`, `@queries`, `@sets`, `@reads` and every tag. The graph lists, for each `--q-*`, the components whose doc comment names it under `@queries` (`listedBy`).
