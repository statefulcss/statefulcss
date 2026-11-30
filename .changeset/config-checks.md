---
"@statefulcss/config": patch
---

The `checks` setting gives each of the CLI's checks `"error"`, `"warning"` or `"off"`: `{ "checks": { "component-names": "warning" } }`. `"error"` is the default and keeps the check's own severities: `component-names` still warns about names whose styles stay apart. `"warning"` makes all of a check's findings warnings. An unknown check id is an error that lists the checks. `checkIds` lists them for tools.
