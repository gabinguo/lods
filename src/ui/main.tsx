import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadStored } from './useStored'
import './styles.css'

// preferences come first, so the page opens in the layout and theme last used
loadStored().then(() => createRoot(document.getElementById('root')!).render(<App />))
