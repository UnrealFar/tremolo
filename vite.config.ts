import { defineConfig } from 'vite';

const apiProxy = { '/api': 'http://127.0.0.1:8000' };

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'tuner.html', 'fretboard.html', 'metronome.html', 'timing.html', 'backing-tracks.html', 'tabs.html', 'settings.html', 'admin.html', 'tos.html', 'privacy-policy.html'] } },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: apiProxy },
  preview: { host: '127.0.0.1', proxy: apiProxy },
});
