---
"@statefulcss/stylelint-plugin": patch
---

New rule, `state-variable-names`: a state variable is named after the property that reads it (`--s-padding-inline` for `padding-inline`) and holds its whole value, read alone or as its own longhand's slot in a shorthand. A part variable is `--p-{part}-{property}`, checked the same way. A calculation or function at the binding is reported, since it belongs in the variable's values.
