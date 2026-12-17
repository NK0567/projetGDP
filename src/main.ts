import '@fontsource-variable/inter'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import httpClient from '@/core/api/httpClient'
import i18n from '@/core/i18n'
import {
  getBootstrapMessage,
  showBootstrapOverlay,
  shouldBootstrapOnColdStart
} from '@/core/bootstrap/appBootstrap'
import { registerModules } from '@/modules'
import router from './router'
import App from './App.vue'
import './style.css'

const STORAGE_PREFIX = 'fms-mock:v1:'

function showStartupError(error: unknown): void {
  console.error('Démarrage impossible', error)
  const detail = error instanceof Error ? error.message : String(error)
  const root = document.getElementById('app') ?? document.body
  root.innerHTML = ''
  const box = document.createElement('div')
  box.style.cssText =
    'max-width:520px;margin:15vh auto;padding:24px;font-family:Inter,system-ui,sans-serif'
  const title = document.createElement('h1')
  title.style.cssText = 'font-size:18px;margin:0 0 8px'
  title.textContent = "L'application n'a pas pu démarrer."
  const text = document.createElement('p')
  text.style.cssText = 'font-size:14px;color:#555;margin:0 0 16px'
  text.textContent = detail
  const button = document.createElement('button')
  button.textContent = 'Réinitialiser les données et recharger'
  button.style.cssText =
    'background:#058a5e;color:#fff;border:0;border-radius:6px;padding:10px 16px;font-size:14px;cursor:pointer'
  button.onclick = () => {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key)
    }
    keys.forEach((key) => localStorage.removeItem(key))
    sessionStorage.clear()
    location.reload()
  }
  box.append(title, text, button)
  root.append(box)
}

async function bootstrap() {
  if (shouldBootstrapOnColdStart()) showBootstrapOverlay(getBootstrapMessage())

  // Literal check so the production build drops the mock backend when it is disabled.
  if (import.meta.env.VITE_USE_MOCK_API === 'true') {
    const { installMockApi } = await import('@/mocks')
    installMockApi(httpClient)
  }

  registerModules()
  createApp(App).use(createPinia()).use(i18n).use(router).mount('#app')
}

bootstrap().catch(showStartupError)
