---
"@statefulcss/project": patch
---

A new internal package reads a whole project, for the Stateful CSS tools. `openProject` finds the config, lists the files that `files` matches, and reads each with the parser for its extension. Every file becomes its facts: plain JSON with its components, their names, how the build isolates them, and where their root blocks and scopes are written. The graph joins the facts by name. The first check, `component-names`, reports two root blocks in different files whose styles apply to the same elements, and warns when components share a name but their styles stay apart, as in scoped blocks in Astro, Vue or Svelte.
