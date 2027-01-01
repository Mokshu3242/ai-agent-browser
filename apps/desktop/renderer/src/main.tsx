import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Oops } from './Oops'
import { loadSettings, moveOldSettings } from './hooks'

async function start() {
  await loadSettings().catch(console.error)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Oops>
        <App />
      </Oops>
    </StrictMode>,
  )
  moveOldSettings()
}

void start()
