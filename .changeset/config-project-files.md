---
"@statefulcss/config": patch
---

Two settings say which files make up a project. `files` lists them as globs from the config's folder, `**/*.{css,scss,astro,vue,svelte}` by default. `ignoreFiles` leaves some out: `dist`, `build`, `out` and `coverage` folders by default. `node_modules` and folders whose name starts with a dot are always left out. `findConfig` also gives `file`, the config file the settings came from, or undefined with none. `configFileNames` and `packageJsonKey` say what counts as a config, so a tool can tell a folder with its own config without loading it.
