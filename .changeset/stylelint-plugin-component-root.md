---
"@statefulcss/stylelint-plugin": patch
---

`parts-in-scope` reports a root block or a scope written in the form the `componentRoot` setting doesn't allow, and suggests the other form from the component's name. With the default `"attribute"`, write `[data-component="pager"]` where you wrote `.pager`; projects on CSS Modules set `"componentRoot": "class"`. A lone class with plain declarations isn't reported, since it may be a utility imported into its layer. There's no `--fix`: the markup has to change with the selector.
