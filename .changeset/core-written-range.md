---
"@statefulcss/core": patch
"@statefulcss/stylelint-plugin": patch
---

Core finds where a position is written in the file. `writtenRange` turns a position, or one side of a declaration, into offsets in its node's source text, with the comments PostCSS left out lined up. The plugin used to do this itself; it now calls core, so a tool that reads core's model can point at the same text the plugin reports.
