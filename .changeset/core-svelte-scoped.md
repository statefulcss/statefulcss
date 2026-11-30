---
"@statefulcss/core": patch
---

Core reads a Svelte `<style>` block as a scoped sheet, as it reads Astro's `<style>` and Vue's `<style scoped>`. Svelte's compiler adds the file's class to every selector, so a component styled there doesn't reach elements written in other files. Svelte leaves `@scope` limits as written, so `Sheet.scopesLimits` stays false and the limit is still `to ([data-component])`.
