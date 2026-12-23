import { createRoot } from 'react-dom/client'
import { IconContext } from '@phosphor-icons/react'
import { WorkerPoolContextProvider } from '@pierre/diffs/react'
import { App } from './App'
import { DEFAULT_CODE_THEME, type CodeTheme } from './components/theme'
import { highlighterOptions, poolOptions } from './highlightPool'
import { loadStored, readStored } from './useStored'
import './styles.css'

// preferences come first, so the page opens in the layout and theme last used
loadStored().then(() =>
  createRoot(document.getElementById('root')!).render(
    // every icon is 16px and regular weight unless its caller says otherwise
    <IconContext.Provider value={{ size: 16, weight: 'regular' }}>
      <WorkerPoolContextProvider poolOptions={poolOptions} highlighterOptions={highlighterOptions(readStored<CodeTheme>('codeTheme', DEFAULT_CODE_THEME))}>
        <App />
      </WorkerPoolContextProvider>
    </IconContext.Provider>,
  ),
)
