import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { resolveInitialLanguage } from './i18n/language'

document.documentElement.classList.add('dark')
document.documentElement.lang = resolveInitialLanguage(window.localStorage, window.navigator.language)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
