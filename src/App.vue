<template>
  <BrezelApp loading-animation="pulse">
    <template #logo>
      <div>
        <img
          :src="logoUrl"
          class="main-logo"
          style="width: 100%; max-height: 100px"
          alt="Logo"
          @error="useDefaultLogo"
        >
      </div>
    </template>
    <template #spinner>
      <img
        :src="logoUrl"
        alt="Loading..."
        class="logo-spinner"
        @error="useDefaultLogo"
      >
    </template>
    <template #loginLogo>
      <img
        v-if="$route.name === 'reset' || $route.name === 'register'"
        :src="logoUrl"
        :style="{ maxWidth: '100%', maxHeight: '100px', objectFit: 'contain', margin: '0 auto 26px auto', display: 'block' }"
        alt="logo"
        @error="useDefaultLogo"
      >
      <span v-else />
    </template>
    <template
      v-if="$route.name !== 'register'"
      #loginAside
    >
      <LoginAside :logo="customLogoUrl" />
    </template>
  </BrezelApp>
</template>

<script>
import { Api, App as BrezelApp } from '@kibro/brezel-spa'
import LoginAside from './components/auth/LoginAside.vue'

export default {
  name: 'App',
  components: {
    BrezelApp,
    LoginAside,
  },
  data() {
    return {
      customLogoUrl: null,
      logoRequest: 0,
    }
  },
  computed: {
    logoUrl() {
      return this.customLogoUrl || '/assets/logo.svg'
    },
  },
  watch: {
    '$store.state.currentSystem': {
      immediate: true,
      handler: 'loadLogo',
    },
    '$route.params.client': 'loadLogo',
    '$route.fullPath'(path, previousPath) {
      // Saving the system settings navigates back to its detail view.
      if (path !== previousPath && this.$route.params.module_identifier === 'clients') this.loadLogo()
    },
  },
  methods: {
    async loadLogo() {
      const request = ++this.logoRequest
      this.customLogoUrl = null
      try {
        const info = await Api.fetchPublicClientInfo(this.$route.params.client || undefined)
        if (request === this.logoRequest && info.status === 200) {
          this.customLogoUrl = info.logo ? `${info.logo}${info.logo.includes('?') ? '&' : '?'}v=${Date.now()}` : null
        }
      } catch {
        // Branding must not prevent the application from starting.
      }
    },
    useDefaultLogo(event) {
      const image = event.target
      if (image.getAttribute('src') !== '/assets/logo.svg') image.src = '/assets/logo.svg'
    },
  },
}
</script>

<style lang="scss">
// Shared console login styling; system styles can still override the accent.
:root {
  --system-brand-background:
    radial-gradient(circle at 15% 90%, #ef930059, transparent 45%),
    radial-gradient(circle at 90% 10%, #ef061759, transparent 50%),
    linear-gradient(340deg, #6d0101 0%, #3f0001 100%);
  // The accent of the instances (runtime template); without it Ant's blue would show in menus and buttons.
  --primary-color: #C75D16;

  --bc-ink: #172b40;
  --bc-ink-2: #4a5f75;
  --bc-muted: #7a8ca0;
  --bc-line: #e6ebf1;
  --bc-surface-muted: #f6f8fb;
  --bc-accent: var(--theme-primary-color, rgb(236, 134, 33));
  --bc-accent-soft: color-mix(in srgb, var(--bc-accent) 12%, #fff);
  --bc-accent-ink: color-mix(in srgb, var(--bc-accent) 70%, #3a1d00);
  // Main actions: the accent with a touch of Brezel's red.
  --bc-accent-gradient: linear-gradient(120deg, #e8541b, var(--bc-accent));
  --bc-success: #1a7d44;
  --bc-danger: #c62828;

  --bc-radius-card: 20px;
  --bc-radius-control: 12px;
  --bc-control-height: 48px;
  --bc-shadow-card: 0 1px 2px rgba(23, 43, 64, 0.05), 0 18px 48px rgba(23, 43, 64, 0.1);

  // The backdrop of the side menu, mirrored and a little warmer: accent glow top left, a cool tint bottom right.
  --bc-backdrop:
    radial-gradient(70vmax 50vmax at 0% 0%, color-mix(in srgb, var(--bc-accent) 15%, transparent), transparent 70%),
    radial-gradient(60vmax 45vmax at 100% 100%, rgba(63, 120, 216, 0.1), transparent 70%),
    radial-gradient(40vmax 30vmax at 85% 15%, rgba(232, 84, 27, 0.07), transparent 70%),
    linear-gradient(180deg, #fbfaf8, #f4f6f9);
  // A faint grain over the soft colours, so their gradients do not show steps (banding).
  --bc-grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.05'/%3E%3C/svg%3E");
}

.logo-spinner {
  max-width: 240px;
  max-height: 160px;
  object-fit: contain;
}

.main-logo {
  object-fit: contain;
  padding: 8px;
}

// Only the main navigation uses the login palette; the options drawer stays unchanged.
:is(#app .ant-layout-sider-light, .mobileDrawer) {
  --shell-ink: #fff;
  --shell-ink-2: rgba(255, 255, 255, 0.85);
  --shell-muted: rgba(255, 255, 255, 0.65);
  --shell-line: rgba(255, 255, 255, 0.12);
  --shell-accent: #ffd49a;
  --shell-sider-background: var(--system-brand-background);
  --menu-item-selected-background: rgba(255, 255, 255, 0.16);

  color: #fff;

  .main-logo {
    margin-top: 24px;
    filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.35));
  }

  .main-menu.ant-menu {
    margin-top: 24px;

    // Indent the whole row, including its hover and selection background.
    .ant-menu-sub.ant-menu-inline {
      box-sizing: border-box;
      margin-inline-start: 28px;
      width: calc(100% - 28px);

      // Override Ant's inline depth padding; the row already supplies indentation.
      .ant-menu-item,
      .ant-menu-submenu-title {
        padding-left: 12px !important;
      }
    }

    .ant-menu-item a,
    .ant-menu-submenu-arrow,
    .ant-menu-item-group-title {
      color: inherit;
    }

    .ant-menu-item:not(.ant-menu-item-selected):hover,
    .ant-menu-submenu-title:hover {
      background: rgba(255, 255, 255, 0.1);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
    }

    .ant-menu-item-selected {
      color: #fff;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16);

      .anticon {
        color: #ffd49a;
      }
    }

    .ant-menu-item:focus-visible,
    .ant-menu-submenu-title:focus-visible {
      outline: 2px solid #ffd49a;
      outline-offset: -2px;
    }
  }
}

.mobileDrawer .ant-drawer-close {
  color: rgba(255, 255, 255, 0.85);

  &:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
  }
}

// The same backdrop as the console's login page.
.login .login-split__main {
  background: var(--bc-grain), var(--bc-backdrop);
  background-attachment: fixed;
}

// The login form (and the forgot-password form) in the same card look as the registration.
.login .login-split__form {
  box-sizing: border-box;
  max-width: 440px;
  padding: 32px 28px 24px;
  border-radius: var(--bc-radius-card);
  background: #fff;
  box-shadow: var(--bc-shadow-card);

  .login-headline {
    margin: 0 0 20px;
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--bc-ink);
  }

  .login-label {
    margin: 16px 0 6px;
    font-size: 14px;
    font-weight: 500;
  }

  .ant-form > .transition-container .login-label:first-child,
  form > .login-label:first-child {
    margin-top: 0;
  }

  .ant-input,
  .ant-input-affix-wrapper {
    min-height: var(--bc-control-height);
    border-radius: var(--bc-radius-control);
    font-size: 15px;
  }

  .ant-input-affix-wrapper .ant-input {
    min-height: 0;
  }

  // Password field with the SPA's show/hide addon: one rounded shape.
  .ant-input-group > .ant-input:first-child {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }

  .ant-input-group-addon {
    border-radius: 0 var(--bc-radius-control) var(--bc-radius-control) 0;
  }

  // Field rows sit right under their label; only the row with the submit button keeps some distance.
  .ant-form-item {
    margin: 0;
  }

  .ant-form-item:has(.ant-btn-primary) {
    margin: 24px 0 8px;
  }

  // Not size="large": the SPA styles large buttons as icon-only toolbar buttons with line-height 0.
  .ant-btn {
    height: var(--bc-control-height);
    border-radius: var(--bc-radius-control);
    font-size: 15px;
    font-weight: 600;
  }

  .bottom-options {
    margin-top: 8px;
    font-size: 14px;
  }
}

// The SPA's client hint below the login form means nothing to customers.
.login .public-client-info {
  display: none;
}
</style>
