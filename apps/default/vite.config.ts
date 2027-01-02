import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  // Relative base makes `dist/` portable (file://, Electron, static host).
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@taskade/genesis-client': fileURLToPath(
        new URL('./src/lib/genesis-client-shim.ts', import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    // Standalone/offline: never proxy to a cloud backend.
    host: '127.0.0.1',
  },
  preview: {
    port: 4173,
    host: '127.0.0.1',
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('/leaflet/')) {
            return 'vendor-maps';
          }
          if (id.includes('/@shikijs/') || id.includes('/shiki/') || id.includes('/streamdown/')) {
            return 'vendor-markdown';
          }
          if (id.includes('/recharts/') || id.includes('/d3-')) {
            return 'vendor-charts';
          }
          if (id.includes('/framer-motion/') || id.includes('/motion/')) {
            return 'vendor-motion';
          }
          if (id.includes('/@radix-ui/')) {
            return 'vendor-radix';
          }
          if (id.includes('/lucide-react/')) {
            return 'vendor-icons';
          }
        },
      },
    },
  },
});
