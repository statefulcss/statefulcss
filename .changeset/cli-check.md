---
"statefulcss": minor
---

`statefulcss check` checks what spans a project's files, which the Stylelint plugin can't see because it reads one file at a time. Its first check, `component-names`, reports two files whose root blocks style the same elements, and warns when components share a name though their styles stay apart. Class roots in CSS Modules are left out, since each ships under its own name. It reads the project's config first: a config error stops the run with exit code 2. It takes `--project`, `--max-warnings`, `--quiet` and `--verbose`, and exits with 0, 1 or 2, as ESLint does. The command now needs Node 22.18 or later.
