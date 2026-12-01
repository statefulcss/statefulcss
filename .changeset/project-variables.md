---
"@statefulcss/project": patch
---

A component's facts now list the `--c-*` it reads and writes, the `--q-*` it writes and asks about with style queries, and its elements that hold syntax core can't read. The graph indexes the `--c-*` that components read and write, and the `--q-*` that components and global elements write and that components ask about with style queries, with who uses each. Two checks use them: `component-variable-owners` and `query-variable-owners`. `findings()` follows the `checks` setting.
