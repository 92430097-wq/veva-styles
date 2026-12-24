import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from the root of the Render Static Site (and later the shop's own
// domain), so assets use absolute paths: /assets/...
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: { port: 5173 },
  build: { sourcemap: false },
});
