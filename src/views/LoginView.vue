<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import { useIntro } from '@/composables/useIntro'
import { storeConfig } from '@/config/store'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

const router = useRouter()
const { completeIntro } = useIntro()

const email = ref('')
const password = ref('')
const authError = ref<string | null>(null)
const isCheckingSession = ref(true)
const isLoggingIn = ref(false)

async function handleLogin() {
  if (!supabase || isLoggingIn.value) return
  isLoggingIn.value = true
  authError.value = null

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.value.trim(),
      password: password.value,
    })

    if (error) {
      authError.value = 'Correo o contraseña incorrectos. Verifica tus credenciales.'
      return
    }

    password.value = ''
    await router.replace('/admin')
  } finally {
    isLoggingIn.value = false
  }
}

onMounted(async () => {
  completeIntro()

  if (!supabase) {
    isCheckingSession.value = false
    return
  }

  try {
    const { data } = await supabase.auth.getSession()
    if (data.session) {
      await router.replace('/admin')
      return
    }
  } finally {
    isCheckingSession.value = false
  }
})
</script>

<template>
  <section class="login-screen">
    <div class="login-glow login-glow--pink" aria-hidden="true"></div>
    <div class="login-glow login-glow--lavender" aria-hidden="true"></div>

    <div v-if="isCheckingSession" class="login-card login-card--loading">
      <div class="login-spinner" aria-hidden="true"></div>
      <p class="login-muted">Verificando acceso...</p>
    </div>

    <div v-else-if="!isSupabaseConfigured" class="login-card">
      <div class="login-brand">
        <BrandLogo size="sm" />
        <h1 class="login-title">{{ storeConfig.brandName }} · Acceso</h1>
      </div>
      <p class="login-muted">
        Supabase todavía no está configurado en las variables de entorno
        (<code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>).
      </p>
      <RouterLink to="/" class="login-back">← Volver al catálogo</RouterLink>
    </div>

    <div v-else class="login-card">
      <div class="login-brand">
        <BrandLogo size="sm" />
        <span class="login-eyebrow">Administrador</span>
        <h1 class="login-title">{{ storeConfig.brandName }}</h1>
      </div>

      <form class="login-form" @submit.prevent="handleLogin">
        <div class="field">
          <label for="login-email" class="field__label">Correo electrónico</label>
          <input
            id="login-email"
            v-model="email"
            type="email"
            required
            autocomplete="email"
            placeholder="correo@tienda.com"
            class="field__input"
          />
        </div>

        <div class="field">
          <label for="login-password" class="field__label">Contraseña</label>
          <input
            id="login-password"
            v-model="password"
            type="password"
            required
            autocomplete="current-password"
            placeholder="••••••••"
            class="field__input"
          />
        </div>

        <p v-if="authError" class="login-error" role="alert">
          {{ authError }}
        </p>

        <button type="submit" class="login-submit" :disabled="isLoggingIn">
          {{ isLoggingIn ? 'Ingresando...' : 'Iniciar sesión' }}
        </button>
      </form>

      <RouterLink to="/" class="login-back">← Volver a la tienda</RouterLink>
    </div>
  </section>
</template>

<style scoped>
.login-screen {
  position: relative;
  min-height: 100vh;
  padding: 1.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: var(--bg-canvas);
}

.login-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  pointer-events: none;
}

.login-glow--pink {
  width: 360px;
  height: 360px;
  top: -120px;
  right: -80px;
  background: rgba(255, 214, 224, 0.72);
}

.login-glow--lavender {
  width: 320px;
  height: 320px;
  bottom: -110px;
  left: -80px;
  background: rgba(195, 177, 225, 0.45);
}

.login-card {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 420px;
  padding: clamp(1.75rem, 5vw, 2.4rem);
  border-radius: 28px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-modal);
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
}

.login-card--loading {
  align-items: center;
  text-align: center;
  padding: 2.5rem 1.75rem;
}

.login-brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.55rem;
}

.login-eyebrow {
  padding: 0.18rem 0.65rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

.login-title {
  font-size: 1.65rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--ink-primary);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
}

.field__label {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-secondary);
}

.field__input {
  width: 100%;
  height: 48px;
  padding: 0 1rem;
  border-radius: 14px;
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  font-size: 0.94rem;
  color: var(--ink-primary);
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease,
    box-shadow 0.2s ease;
}

.field__input:focus {
  outline: none;
  background: var(--color-1);
  border-color: var(--color-4);
  box-shadow: 0 0 0 3px var(--color-3);
}

.login-error {
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  background: rgba(166, 38, 57, 0.1);
  border: 1px solid rgba(166, 38, 57, 0.28);
  color: #8f1d2c;
  font-size: 0.84rem;
  font-weight: 600;
}

.login-submit {
  height: 48px;
  margin-top: 0.25rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.95rem;
  font-weight: 700;
  box-shadow: 0 10px 24px -8px rgba(84, 40, 131, 0.36);
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.login-submit:hover:not(:disabled) {
  background: var(--color-3);
  color: var(--color-5);
  transform: translateY(-1px);
}

.login-submit:disabled {
  opacity: 0.65;
  cursor: wait;
}

.login-muted {
  font-size: 0.88rem;
  color: var(--ink-secondary);
  text-align: center;
  line-height: 1.5;
}

.login-back {
  align-self: center;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-muted);
  transition: color 0.18s ease;
}

.login-back:hover {
  color: var(--color-5);
}

.login-spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid var(--color-3);
  border-top-color: var(--color-5);
  animation: spin 0.75s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
