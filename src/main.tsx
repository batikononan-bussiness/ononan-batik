import './lib/pageLoadMonitor'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './OnonanMotion.css'
import './pages/admin/AdminGlassTheme.css'
import './CustomerGlassTheme.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
