import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Frontend dev server on Vite's default port 5173 (the only origin the API allows).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
