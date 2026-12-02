# @statefulcss/core

## 0.1.0

### Patch Changes

- 71d47a8: A rule whose body is empty, or holds only what core can't read such as an `@include`, is now a block with no declarations. Its selector is read like any other: its path, its conditions and how it writes the scope's root. Such a block doesn't split the declarations of the rule around it.
- c79e950: A doc comment must start with `/**`: `/* * Card */` is an ordinary comment. Of two doc comments above one rule or scope, only the nearer one belongs to it. An ordinary comment between a doc comment and its rule is still skipped.
- 8f717fb: A class on the document element (`html.dark`, `:root.dark`) is a condition of the page, read the way `html[data-color-scheme="dark"]` is, not a component named after the class. The element is the global `html` or `:root`, and the class is one of its conditions; before `.card`, it's the Card's context. A class written on its own (`.dark .card`) is still read as a component.
- 1b6b6b6: `analyze(root, settings)` reads a stylesheet into the Stateful CSS model, for the parts model. A component is a top-level block for a class or for `[data-component="name"]`, with its `@scope (root) to ([data-component])` and its doc comment; its elements are its root, its parts (`data-part`), its slots (`data-slot`), pseudo-elements and content. No class is ever a part, a class in the utilities layer is a utility, and a selector with no class and no component attribute is a global element, with theme scopes and `[data-color-scheme]` selectors marked. Every block has its resolved selector, its element, the path from the component root, its conditions and its kind: the element's own block, a variant, a state with its groups (context, interaction, semantic, blocking), or `@supports`. The guard around interaction states is read with the blocking states it lists, `:has()` with the part it names, and `@container style()` with the variable it asks about. Every declaration has its role (token, component variable, state variable, part variable, private, query variable, or a library variable the doc comment names), and every variable has its writes, its default, the part it's named for, the reads that reach it and whether a variant or a state changes it. Every place a selector names a part says where it is: inside the component's scope, on a placement path into a slot, inside `:has()` on the root, or outside. The model is plain, read-only data that points by id, so it's JSON once its PostCSS nodes are dropped. Syntax core can't read is recorded in `unknowns` with the elements it sits in, never thrown on; a declaration whose value can't be read is kept and marked. Works the same on plain CSS, SCSS and Vue files. `roleOf`, `rolePrefixes`, `readsOf`, `namedFor`, `longhandsOf` and `overlaps` are exported for tools.
- 928e671: `Guard.blocking` lists the entries of `blockingStates` as the settings write them, so a rule can compare it with the settings directly. A guard written `:not(:nth-child(2n + 1))` covers the entry `:nth-child(2n+1)`, which it matches. The guard's condition keeps the text as written.
- a869651: A read keeps its fallback's text: `var(--t-space-2)` in `var(--c-card-gap, var(--t-space-2))`. It's cut from the value as written, from the first thing after the comma to the last before the closing parenthesis, so an escaped space stays in it. A declaration's value comes from PostCSS, which drops the comments that stand between words, so a fallback from the model usually has none; one written inside a word (`1px/**/solid`) stays. The fallback is undefined when the `var()` has none, and empty for `var(--a,)`. `readsOf` gives it too.
- 027129b: A component lists every place a selector outside its scope names its root (`rootBlocks`), each in the form it's written in, so a class root and an attribute rule joined to it can be told apart.
- ff8fd59: A block inside a scope says where it writes the scope's root: `Block.scopeRootAt` is the position of the written `:scope` or `&`, in the block's own rule or in the rule around it that wrote it, so a tool can point at it or rewrite it.
- 806573d: A value of an attribute that the same compound writes as a state is a condition of that state, not a variant. In `[hidden]:where(:not([hidden="until-found" i]))`, the `:not()` says which form of the hidden state it is, so the block is one semantic state. Written on its own, or on another element, `[hidden="until-found"]` is still a variant.
- 183128c: Core reads a Svelte `<style>`'s global CSS as a plain sheet beside its scoped one. Global CSS is what Svelte ships without the file's class: a top-level `:global { }` block and a selector that starts with `:global` and a space, with the rules nested in them; and a selector that is `:global(…)` alone, with the nested rules about it (`&:hover`). In `:global(X) Y`, Svelte adds the class to Y, so Y stays scoped, and so does a rule nested in `:global(X)` without `&`. `:global()` inside a rule or a scope, around part of a compound, or in a list beside a scoped selector stays an escape. Svelte reads `:global` only in lowercase.
- fa26075: Core reads a Svelte component's top-level `<style>` as a scoped sheet, as it reads Astro's `<style>` and Vue's `<style scoped>`, whatever the tag's attributes. Svelte's compiler adds the file's class to its selectors, except those written in `:global()` or a `:global { }` block. A `<style>` inside an element or a block, such as `<svelte:head>` or `{#if}`, ships as a plain tag, so core reads it as plain. Svelte leaves `@scope` limits as written, so `Sheet.scopesLimits` stays false and the limit is still `to ([data-component])`.
- c721ef1: Core finds where a position is written in the file. `writtenRange` turns a position, or one side of a declaration, into offsets in its node's source text, with the comments PostCSS left out lined up. The plugin used to do this itself; it now calls core, so a tool that reads core's model can point at the same text the plugin reports.
- 85ea165: Core depends on `postcss-selector-parser` `^7.2.1`, and the plugin on `stylelint-config-recommended` `^19.1.0`. The plugin works with Stylelint 18.1, which runs the rules again on the fixed code with `--fix` and reports where the fixed code has each problem.
- 957e130: Astro's and Svelte's scoped `<style>` blocks. Core reads an `.astro` file's plain `<style>` blocks as one scoped sheet, and its `is:global` and `is:inline` blocks as one plain sheet. `Sheet.scopesLimits` says whether a sheet's build adds the file's scope to `@scope` limits, which only Astro's scoped sheet does. `Scope.limitIsGlobalComponents` says whether a limit is `:global([data-component])`, and `Scope.sheet` names its sheet. `parts-in-scope` checks a limit as it will ship: `to (:global([data-component]))` in an Astro `<style>`, and `to ([data-component])` everywhere else. `recommended` accepts `:global()` in `.astro` and `.svelte` files.
- Updated dependencies [696286a]
- Updated dependencies [61aa183]
- Updated dependencies [5156755]
- Updated dependencies [cc56f34]
- Updated dependencies [35dca89]
- Updated dependencies [94d8731]
- Updated dependencies [3c154be]
- Updated dependencies [1b6b6b6]
  - @statefulcss/config@0.1.0

## 0.0.4

### Patch Changes

- Updated dependencies [16ee6b8]
  - @statefulcss/config@0.0.4

## 0.0.3

### Patch Changes

- 06c968f: Require Node.js 22.18.0 or newer (`>=22.18.0`), the first Node 22 that strips TypeScript types natively, so a `statefulcss.config.ts` loads without a TypeScript loader. Node 20 has reached end of life.
- Updated dependencies [06c968f]
  - @statefulcss/config@0.0.3

## 0.0.2

### Patch Changes

- ef8352b: First release through CI, published with provenance. The packages are still in development and not ready for use.
- Updated dependencies [ef8352b]
  - @statefulcss/config@0.0.2
