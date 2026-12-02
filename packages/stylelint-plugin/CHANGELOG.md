# @statefulcss/stylelint-plugin

## 0.1.0

### Minor Changes

- 9beeced: The first Stateful CSS rules, read from `@statefulcss/core`'s model with the project's `statefulcss.config` settings, in plain CSS, SCSS and the `<style>` blocks of a `.vue` file: `variable-role-prefix`, `theme-tokens`, `bind-once`, `bind-through-state-variables`, `blocking-states-win` (fixable), `visited-colors-only`, `no-undeclared-state-variables`, `parts-in-scope`, `part-variables` and `no-abbreviations`. `config-check` checks the Stylelint config itself, once for each run (a `stylelint` command, a `stylelint.lint()` call, so each file an editor lints): `bind-once` without `bind-through-state-variables`, `bind-once` and `declaration-block-no-duplicate-custom-properties` both off, and `no-descending-specificity` or `no-duplicate-selectors` on. `recommended` and `compatible` switch every rule on at its level, set `declaration-block-no-duplicate-properties` to a warning that suggests `@supports` and never deletes a fallback, and switch `declaration-block-no-duplicate-custom-properties` and `no-duplicate-selectors` off, so a block can hold two guards around interaction states. `recommended` also accepts what Sass, Vue and CSS Modules add to CSS, by file name. A settings file that can't be used, or a setting written as a rule option, is an invalid option. A rule that fails on a file gives one warning on it, with a link to report the problem. Each rule's README ships in the package, and `ruleMeta` gives its URL on GitHub and whether the rule can fix.

### Patch Changes

- c721ef1: Core finds where a position is written in the file. `writtenRange` turns a position, or one side of a declaration, into offsets in its node's source text, with the comments PostCSS left out lined up. The plugin used to do this itself; it now calls core, so a tool that reads core's model can point at the same text the plugin reports.
- 85ea165: Core depends on `postcss-selector-parser` `^7.2.1`, and the plugin on `stylelint-config-recommended` `^19.1.0`. The plugin works with Stylelint 18.1, which runs the rules again on the fixed code with `--fix` and reports where the fixed code has each problem.
- 957e130: Astro's and Svelte's scoped `<style>` blocks. Core reads an `.astro` file's plain `<style>` blocks as one scoped sheet, and its `is:global` and `is:inline` blocks as one plain sheet. `Sheet.scopesLimits` says whether a sheet's build adds the file's scope to `@scope` limits, which only Astro's scoped sheet does. `Scope.limitIsGlobalComponents` says whether a limit is `:global([data-component])`, and `Scope.sheet` names its sheet. `parts-in-scope` checks a limit as it will ship: `to (:global([data-component]))` in an Astro `<style>`, and `to ([data-component])` everywhere else. `recommended` accepts `:global()` in `.astro` and `.svelte` files.
- 946a8d5: A component lives in one kind of CSS in its file. `parts-in-scope` now reports a component styled in both the scoped and the global CSS of a file: a Vue file's `<style scoped>` and plain `<style>`, an Astro file's `<style>` and `<style is:global>`, or a Svelte `<style>`'s scoped rules and its `:global { }` block or `:global(…)` rules. It's reported where the second kind starts, naming the line of the first. `no-undeclared-state-variables` no longer skips its checks for such a component. Two Vue `<style scoped>` blocks are one kind, and a CSS Module's classes are its own, so neither is reported.
- 09688c9: A component's parts are styled only in the file that holds its root block. `parts-in-scope` now reports a scope for a component whose root block is in another file (`@scope ([data-component="tabs"]) to ([data-component])` alone), for either `componentRoot` setting. What another file wants to style there is a component of its own, placed in a slot, or something the component exposes through its component variables. `no-undeclared-state-variables` no longer skips its checks for such a file: a part reading a part variable its root doesn't declare is reported, and so is a part variable on a root block whose file styles no part. A Vue file's `<style scoped>` blocks count as one file. Syntax the rules can't read outside any block (a top-level `@include`) may hold the root block, so such a file isn't reported.
- d57d7cb: `parts-in-scope` no longer reports a plain class styled in both a file's scoped and its global CSS under `componentRoot: "attribute"`. A `.prose` wrapper in the scoped CSS and `.prose pre` in the global CSS is ordinary CSS. A class counts once the file shows it's a component.
- bf60857: Moves to Stylelint 18. The peer range is now `^18.0.0` (it was `^17.0.0`), and Node is `^22.22.2 || ^24.15.0 || >=26.0.0`, the versions Stylelint 18 runs on. Config and core still run on Node 22.18 and newer.
- f53cd13: `parts-in-scope` reports a root block or a scope written in the form the `componentRoot` setting doesn't allow, and suggests the other form from the component's name. With the default `"attribute"`, write `[data-component="pager"]` where you wrote `.pager`; projects on CSS Modules set `"componentRoot": "class"`. A lone class with plain declarations isn't reported, since it may be a utility imported into its layer. There's no `--fix`: the markup has to change with the selector.
- fd80896: New rule, `component-variables-read-only`: a component never writes a component variable of its own (`--c-{name}-*`) that it also reads, on its root, in a variant or state, or on anything in its scope. It reads them with a fallback instead, so a value set from outside isn't overwritten.
- 265c81d: Two warnings for state variables that do nothing. `no-undeclared-state-variables` reports a `--s-*` that no property on its element reads, directly or through another variable's value. The new rule `no-unchanged-state-variables` reports a `--s-*` that no variant, state or query changes, directly or through a variable it reads. Syntax core can't read on the element excuses both.
- 955001f: `parts-in-scope` warns about two placements that work only while everything stays in one file: a slot without `:global()` in an Astro scoped `<style>`, and another component's root selected by its class from a root block (`& > .sidebar`), which a slot replaces. `part-variables` says plainly why `[data-part]` or `[data-slot]` with no value can't read a part variable.
- 8739b0f: `@statefulcss/stylelint-plugin/rule-names` exports `ruleNames` on its own, so a tool can list the rules without loading Stylelint, the settings or the rules.
- 2cadea8: New rule, `state-variable-names`: a state variable is named after the property that reads it (`--s-padding-inline` for `padding-inline`) and holds its whole value, read alone or as its own longhand's slot in a shorthand. A part variable is `--p-{part}-{property}`, checked the same way. A calculation or function at the binding is reported, since it belongs in the variable's values.
- Updated dependencies [696286a]
- Updated dependencies [61aa183]
- Updated dependencies [5156755]
- Updated dependencies [cc56f34]
- Updated dependencies [35dca89]
- Updated dependencies [94d8731]
- Updated dependencies [3c154be]
- Updated dependencies [1b6b6b6]
- Updated dependencies [71d47a8]
- Updated dependencies [c79e950]
- Updated dependencies [8f717fb]
- Updated dependencies [1b6b6b6]
- Updated dependencies [928e671]
- Updated dependencies [a869651]
- Updated dependencies [027129b]
- Updated dependencies [ff8fd59]
- Updated dependencies [806573d]
- Updated dependencies [183128c]
- Updated dependencies [fa26075]
- Updated dependencies [c721ef1]
- Updated dependencies [85ea165]
- Updated dependencies [957e130]
  - @statefulcss/config@0.1.0
  - @statefulcss/core@0.1.0

## 0.0.4

### Patch Changes

- Updated dependencies [16ee6b8]
  - @statefulcss/config@0.0.4
  - @statefulcss/core@0.0.4

## 0.0.3

### Patch Changes

- 06c968f: Require Node.js 22.18.0 or newer (`>=22.18.0`), the first Node 22 that strips TypeScript types natively, so a `statefulcss.config.ts` loads without a TypeScript loader. Node 20 has reached end of life.
- Updated dependencies [06c968f]
  - @statefulcss/config@0.0.3
  - @statefulcss/core@0.0.3

## 0.0.2

### Patch Changes

- ef8352b: First release through CI, published with provenance. The packages are still in development and not ready for use.
- Updated dependencies [ef8352b]
  - @statefulcss/config@0.0.2
  - @statefulcss/core@0.0.2
