import { defineConfig } from 'vite';

const apiProxy = { '/api': 'http://127.0.0.1:8000' };

export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: apiProxy },
  preview: { host: '127.0.0.1', proxy: apiProxy },
});
