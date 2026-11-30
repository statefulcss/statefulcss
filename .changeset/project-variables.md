---
"@statefulcss/project": patch
---

A component's facts now list the `--c-*` it reads and writes, the `--q-*` it writes and asks about with style queries, and its elements that hold syntax core can't read. The graph indexes every `--c-*` and `--q-*` with who uses it. Two checks use them: `component-variable-owners` and `query-variable-owners`. `findings()` follows the `checks` setting.
