<script setup lang="ts">
/**
 * Left half of the system's login page (App slot "loginAside"); the SPA renders the login form next to it.
 */
import BrezelBrand from './BrezelBrand.vue'

defineOptions({ inheritAttrs: false })

defineProps<{ logo?: string | null }>()

function useDefaultLogo(event: Event) {
  const image = event.target as HTMLImageElement
  if (image.getAttribute('src') !== '/assets/logo.svg') image.src = '/assets/logo.svg'
}
</script>

<template>
  <div class="system-login-aside">
    <img
      v-if="logo"
      :src="logo"
      class="brand client-logo"
      alt="Logo"
      @error="useDefaultLogo"
    >
    <BrezelBrand
      v-else
      :size="52"
      class="brand"
    />
    <div class="welcome">
      <h1 class="headline">
        {{ $t('system_auth.login.headline') }}
      </h1>
      <p class="text">
        {{ $t('system_auth.login.text') }}
      </p>
    </div>
    <p class="tagline">
      {{ $t('system_auth.login.tagline') }}
    </p>
  </div>
</template>

<style scoped>
.system-login-aside {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  gap: 48px;
  box-sizing: border-box;
  padding: clamp(32px, 6vw, 72px);
  overflow: hidden;
  color: #fff;
  background: var(--system-brand-background);
}

.brand {
  align-self: flex-start;
}

.client-logo {
  max-width: 100%;
  max-height: 100px;
  object-fit: contain;
}

.brand :deep(.icon) {
  filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.35));
}

.welcome {
  display: grid;
  gap: 12px;
  max-width: 460px;
}

.headline {
  margin: 0;
  color: inherit;
  font-size: clamp(2rem, 4vw, 3rem);
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.text {
  margin: 0;
  font-size: 1.15rem;
  line-height: 1.5;
  opacity: 0.85;
}

.tagline {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  opacity: 0.75;
}

/* Stacked above the form on phones: a compact header instead of half a screen. */
@media (max-width: 767px) {
  .system-login-aside {
    gap: 20px;
    padding: 28px 20px;
  }

  .headline {
    font-size: 1.75rem;
  }

  .tagline {
    display: none;
  }
}
</style>
