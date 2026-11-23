import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
// Self-hosted type: no third-party font CSS, no request to a font CDN.
import '@fontsource-variable/libre-franklin'
import '@fontsource-variable/newsreader/wght.css'
import '@fontsource-variable/newsreader/wght-italic.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Hand the screen over from the boot mark to the app once React has painted.
const boot = document.getElementById('boot')
if (boot) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      boot.dataset.done = 'true'
      window.setTimeout(() => boot.remove(), 220)
    })
  })
}
