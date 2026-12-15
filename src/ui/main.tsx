import { createRoot } from 'react-dom/client'
import { IconContext } from '@phosphor-icons/react'
import { App } from './App'
import { loadStored } from './useStored'
import './styles.css'

// preferences come first, so the page opens in the layout and theme last used
loadStored().then(() =>
  createRoot(document.getElementById('root')!).render(
    // every icon is 16px and regular weight unless its caller says otherwise
    <IconContext.Provider value={{ size: 16, weight: 'regular' }}>
      <App />
    </IconContext.Provider>,
  ),
)
