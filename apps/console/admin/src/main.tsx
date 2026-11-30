import { createRoot } from 'react-dom/client'
import { createApi } from './api'
import { App } from './App'
import { createConsoleHost } from './host'
import './styles.css'

const api = createApi()
const host = await createConsoleHost(api)
const root = createRoot(document.getElementById('root')!)
root.render(<App host={host} api={api} />)
