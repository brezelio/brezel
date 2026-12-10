<script setup lang="ts">
/** Brezel icon with the "brezel" word mark, linking to brezel.io; used on the login and registration pages. */
withDefaults(defineProps<{ size?: number }>(), { size: 44 })
</script>

<template>
  <a
    href="https://brezel.io"
    target="_blank"
    rel="noopener"
    class="brezel-brand"
    :style="{ '--brand-size': `${size}px` }"
  >
    <img
      src="/assets/logo.svg"
      alt=""
      class="icon"
    >
    <span class="word">brezel</span>
  </a>
</template>

<style scoped>
.brezel-brand {
  display: inline-flex;
  color: inherit;
  text-decoration: none;
  align-items: center;
  gap: calc(var(--brand-size) * 0.3);
}

.icon {
  width: var(--brand-size);
  height: auto;
}

.word {
  font-size: calc(var(--brand-size) * 0.62);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  color: inherit;
}
</style>
