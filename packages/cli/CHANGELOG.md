# statefulcss

## 0.3.0

### Minor Changes

- f59c22f: `statefulcss check` checks what spans a project's files, which the Stylelint plugin can't see because it reads one file at a time. Its first check, `component-names`, reports two files whose root blocks style the same elements, and warns when components share a name though their styles stay apart. Class roots in CSS Modules are left out, since each ships under its own name. It reads the project's config first: a config error stops the run with exit code 2. It takes `--project`, `--max-warnings`, `--quiet` and `--verbose`, and exits with 0, 1 or 2, as ESLint does. The command now needs Node 22.18 or later.
- f4eb54d: `statefulcss check` has two new checks. `component-variable-owners` reports two components that read the same `--c-*` name, since setting it changes both. `query-variable-owners` reports a `--q-*` name written by two components, or by a component and a global element, since an element can get its answer from the wrong one. `--format json` prints the findings, with their related places, and what wasn't checked, for tools. The `checks` setting turns each check to a warning or off.
- 6e4f68f: `statefulcss check --watch` checks again as files change and prints only when the report changes: the findings, or a file it can't read. A config change reads the project again, and a fixed config prints the report again. Ctrl+C ends it with 0.

### Patch Changes

- 85ea165: The CLI depends on `commander` `^15.1.0`.
- Updated dependencies [696286a]
- Updated dependencies [61aa183]
- Updated dependencies [5156755]
- Updated dependencies [cc56f34]
- Updated dependencies [35dca89]
- Updated dependencies [94d8731]
- Updated dependencies [3c154be]
- Updated dependencies [1b6b6b6]
- Updated dependencies [e6a7fe5]
- Updated dependencies [15478d4]
- Updated dependencies [ad2d96b]
- Updated dependencies [8a8d26a]
- Updated dependencies [eb6be2d]
- Updated dependencies [e947d77]
  - @statefulcss/config@0.1.0
  - @statefulcss/project@0.1.0

## 0.2.0

### Minor Changes

- 348673c: The package is now a command-line tool only: the importable API (`createProgram`, `readPackageVersion`) and its type definitions are removed. Declares the supported Node.js versions (`>=22.12.0`).

## 0.1.0

### Minor Changes

- f0252a1: Add the initial Stateful CSS CLI with help and version output.
