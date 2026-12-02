---
"@statefulcss/stylelint-plugin": patch
---

`parts-in-scope` no longer reports a plain class styled in both a file's scoped and its global CSS under `componentRoot: "attribute"`. A `.prose` wrapper in the scoped CSS and `.prose pre` in the global CSS is ordinary CSS. A class counts once the file shows it's a component.
