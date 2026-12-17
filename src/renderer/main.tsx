import { createRoot } from 'react-dom/client'
import './styles/globals.css'

const route = window.location.hash.replace(/^#/, '')
const isOverlay = route.startsWith('/overlay')
const isTray = route.startsWith('/tray')
document.documentElement.classList.toggle('overlay-document', isOverlay)
document.documentElement.classList.toggle('tray-document', isTray)

const page = isOverlay
  ? import('./overlay/OverlayApp')
  : route.startsWith('/welcome')
    ? import('./settings/WelcomeApp')
    : route.startsWith('/tray')
      ? import('./tray/TrayPanelApp')
      : import('./settings/SettingsApp')

const root = createRoot(document.getElementById('root')!)
void page.then(({ default: App }) => root.render(<App />), () => {
  if (!isOverlay) {
    root.render(<button className="m-6" onClick={() => location.reload()}>加载失败，点击重试</button>)
  }
})
