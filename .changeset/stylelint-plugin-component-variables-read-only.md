---
"@statefulcss/stylelint-plugin": patch
---

New rule, `component-variables-read-only`: a component never writes its own component variables (`--c-{name}-*`), on its root, in a variant or state, or on anything in its scope. It reads them with a fallback instead, so a value set from outside isn't overwritten.
