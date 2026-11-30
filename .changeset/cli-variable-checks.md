---
"statefulcss": minor
---

`statefulcss check` has two new checks. `component-variable-owners` reports two components that read the same `--c-*` name, since setting it changes both. `query-variable-owners` reports a `--q-*` name written by two components, or by a component and a global element, since an element can get its answer from the wrong one. `--format json` prints the findings, with their related places, and what wasn't checked, for tools. The `checks` setting turns each check to a warning or off.
