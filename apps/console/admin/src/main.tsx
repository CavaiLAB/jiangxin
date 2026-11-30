import { Context } from '@deepseek-ai/cordis'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { modelServicesPlugin } from './model-page'
import './styles.css'

const context = new Context()
await context.plugin(modelServicesPlugin)
const root = createRoot(document.getElementById('root')!)
root.render(<App Page={context.get('jx.modelServicesPage', true)}/>)
