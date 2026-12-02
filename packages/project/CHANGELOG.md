# @statefulcss/project

## 0.1.0

### Patch Changes

- e6a7fe5: A `@component` tag on a class's rule or scope now names every rule and scope of that class in the file, so the variable checks see them again. A slot reached through `:global()`, `:deep()` or `:slotted()` is listed. A write on `:global(…) &` in a scoped style is the component root's, with an unknown cause. A type or an id on the root, an extra class on a class root, content before a part, and a context before a root written with other quotes or inside `:where()` are unknown causes. A private that reads itself on every theme no longer makes reading slow. An untagged class beside a component's attribute root no longer gives the component its identity or doc comment.
- 15478d4: A component's facts now give each `--c-*` read its fallback's text. A name read twice in one declaration with two different fallbacks is listed once for each.

  A component's facts now hold its doc comment (`doc`): its title, `@description`, `@queries`, `@sets`, `@reads` and every tag. The graph lists, for each `--q-*`, the components whose doc comment names it under `@queries` (`listedBy`).

  A component's facts now list the attributes its selectors ask about (`attributes`), on each element, with every value named with `=`, whether one is written without a value, and whether another operator leaves the list open. They also list its pseudo-class states (`pseudoStates`), on each element, with core's state group. A `:has()` that asks about a state is one state, read whole, even with a list inside.

  A component's facts now list the parts its selectors name and the slots they reach (`parts`, `slots`), with every place. A slot named only inside a selector function, such as `:has()`, isn't listed. A part named only inside `:has()` is marked as not styled. The parts and slots on the way to what `:global()` selects are still the component's.

  A file's facts now list the container names it declares (`containers`), with the type `container` or `container-type` gives and the component that declares each, and the `--t-*` tokens its global elements declare (`tokens`), with their theme. The graph indexes both: each container with who declares it, and each token with every place it's declared.

  Each `--q-*` write now says what it writes (`value`) and what it waits for (`when`). A value is a plain word, a private (`var(--_x)` alone, with every value that private can have and each one's causes), or unread; a private's value that isn't a plain word is marked unread too. The causes are the `@media`, `@container`, `@supports` and `@starting-style` around the write, its style queries, and the conditions of its selector, each with the attributes and pseudo-classes it reads. What the facts can't follow, such as an `@container` with `or` or a sibling before the element, is an unknown cause, so nothing is guessed. A selector list gives one write for each different set of causes.

- ad2d96b: A new internal package reads a whole project, for the Stateful CSS tools. `openProject` finds the config, lists the files that `files` matches, and reads each with the parser for its extension. Every file becomes its facts: plain JSON with its components, their names, how the build isolates them, and where their root blocks and scopes are written. The graph joins the facts by name. The first check, `component-names`, reports two root blocks in different files whose styles apply to the same elements, and warns when components share a name but their styles stay apart, as in scoped blocks in Astro, Vue or Svelte.
- 8a8d26a: A Svelte root written in global CSS (`:global([data-component="card"])`, or inside a `:global { }` block) ships as written, so `component-names` reports it against a component with the same root in another file.
- eb6be2d: A project can stay open: `update` reads one file again, from disk or from text an editor holds, `remove` drops one, and `reload` reads everything again when the config changes. A file whose text is unchanged keeps its facts.
- e947d77: A component's facts now list the `--c-*` it reads and writes, the `--q-*` it writes and asks about with style queries, and its elements that hold syntax core can't read. The graph indexes the `--c-*` that components read and write, and the `--q-*` that components and global elements write and that components ask about with style queries, with who uses each. Two checks use them: `component-variable-owners` and `query-variable-owners`. `findings()` follows the `checks` setting.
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
