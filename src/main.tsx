import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/outfit/wght.css'
import '@fontsource-variable/playfair-display/wght.css'
import '@fontsource-variable/playfair-display/wght-italic.css'
import '@fontsource-variable/cormorant-garamond/wght.css'
import '@fontsource-variable/cormorant-garamond/wght-italic.css'
import '@fontsource-variable/lora/wght.css'
import '@fontsource-variable/lora/wght-italic.css'
import './index.css'
import { openProject } from './core/storage/projectStore'
import { openIcons } from './features/icons/iconStore'
import App from './App.tsx'

Promise.all([openProject().catch(() => null), openIcons().catch(() => null)]).then(([storage, icons]) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App storage={storage} icons={icons} />
    </StrictMode>,
  )
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => console.warn('离线缓存不可用', error))
}
