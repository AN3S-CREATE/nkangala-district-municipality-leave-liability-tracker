import './index.css';
import './lib/leaflet-setup';
import { registerLocalAutomationRuntime } from './lib/local-automations';
import { initializeGenesisData } from './lib/genesis-data';
import { ThemeProvider } from 'next-themes';
import { createRoot } from 'react-dom/client';

import App from './App';
import { GenesisRoot } from './lib/genesis';
import { setupThemeBridge } from './lib/theme-bridge';

setupThemeBridge();

// Local runtime bootstrap: hydrate the Tri-Key data engine from
// src/data/seed.json (or IndexedDB) and wire data mutations to automations.
void initializeGenesisData();
registerLocalAutomationRuntime();

createRoot(document.getElementById('root')!).render(
  <GenesisRoot>
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      disableTransitionOnChange
    >
      <App />
    </ThemeProvider>
  </GenesisRoot>,
);
