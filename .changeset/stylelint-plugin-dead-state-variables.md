---
"@statefulcss/stylelint-plugin": patch
---

Two warnings for state variables that do nothing. `no-undeclared-state-variables` reports a `--s-*` that no property on its element reads, directly or through another variable's value. The new rule `no-unchanged-state-variables` reports a `--s-*` that no variant, state or query changes, directly or through a variable it reads. Syntax core can't read on the element excuses both.
