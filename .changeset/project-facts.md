---
"@statefulcss/project": patch
---

A component's facts now give each `--c-*` read its fallback's text. A name read twice in one declaration with two different fallbacks is listed once for each.

A component's facts now hold its doc comment (`doc`): its title, `@description`, `@queries`, `@sets`, `@reads` and every tag. The graph lists, for each `--q-*`, the components whose doc comment names it under `@queries` (`listedBy`).

A component's facts now list the attributes its selectors ask about (`attributes`), on each element, with every value named with `=`, whether one is written without a value, and whether another operator leaves the list open. They also list its pseudo-class states (`pseudoStates`), on each element, with core's state group. A `:has()` that asks about a state is one state, read whole, even with a list inside.

A component's facts now list the parts its selectors name and the slots they reach (`parts`, `slots`), with every place. A slot named only inside a selector function, such as `:has()`, isn't listed. A part named only inside `:has()` is marked as not styled. The parts and slots on the way to what `:global()` selects are still the component's.

A file's facts now list the container names it declares (`containers`), with the type `container` or `container-type` gives and the component that declares each, and the `--t-*` tokens its global elements declare (`tokens`), with their theme. The graph indexes both: each container with who declares it, and each token with every place it's declared.

Each `--q-*` write now says what it writes (`value`) and what it waits for (`when`). A value is a plain word, a private (`var(--_x)` alone, with every value that private can have and each one's causes), or unread; a private's value that isn't a plain word is marked unread too. The causes are the `@media`, `@container`, `@supports` and `@starting-style` around the write, its style queries, and the conditions of its selector, each with the attributes and pseudo-classes it reads. What the facts can't follow, such as an `@container` with `or` or a sibling before the element, is an unknown cause, so nothing is guessed. A selector list gives one write for each different set of causes.
