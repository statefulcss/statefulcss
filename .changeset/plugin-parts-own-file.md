---
"@statefulcss/stylelint-plugin": patch
---

A component's parts are styled only in the file that holds its root block. `parts-in-scope` now reports a scope for a component whose root block is in another file (`@scope ([data-component="tabs"]) to ([data-component])` alone), for either `componentRoot` setting. What another file wants to style there is a component of its own, placed in a slot, or something the component exposes through its component variables. `no-undeclared-state-variables` no longer skips its checks for such a file: a part reading a part variable its root doesn't declare is reported, and so is a part variable on a root block whose file styles no part. A Vue file's plain `<style>` and its `<style scoped>` count as one file, and syntax the rules can't read outside any block (a top-level `@include`) may hold the root block, so neither is reported.
