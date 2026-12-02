---
"@statefulcss/project": patch
---

A `@component` tag on a class's rule or scope now names every rule and scope of that class in the file, so the variable checks see them again. A slot reached through `:global()`, `:deep()` or `:slotted()` is listed. A write on `:global(…) &` in a scoped style is the component root's, with an unknown cause. A type or an id on the root, an extra class on a class root, content before a part, and a context before a root written with other quotes or inside `:where()` are unknown causes. A private that reads itself on every theme no longer makes reading slow. An untagged class beside a component's attribute root no longer gives the component its identity or doc comment.
