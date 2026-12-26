import './noEval'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './ui/App'
import { startTheme } from './stores/theme'
import { forgetLegacySecrets, refreshAuth } from './market/auth'

startTheme()
forgetLegacySecrets()
void refreshAuth()

// Dev server only: lets browser tests inject state. Stripped from production builds.
if (import.meta.env.DEV) void import('./stores/dev')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
