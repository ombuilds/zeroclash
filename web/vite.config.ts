import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the Vite server proxies API and health calls to the Express
// server on port 4000. In production Express serves the built files in dist/.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
