---
"@statefulcss/core": patch
---

Core reads a Svelte component's top-level `<style>` as a scoped sheet, as it reads Astro's `<style>` and Vue's `<style scoped>`, whatever the tag's attributes. Svelte's compiler adds the file's class to its selectors, except those written in `:global()` or a `:global { }` block. A `<style>` inside an element or a block, such as `<svelte:head>` or `{#if}`, ships as a plain tag, so core reads it as plain. Svelte leaves `@scope` limits as written, so `Sheet.scopesLimits` stays false and the limit is still `to ([data-component])`.
