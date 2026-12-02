import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// В разработке фронт ходит на живой адаптер через прокси.
// В приложении dist отдаёт сам адаптер, прокси не нужен.
const target = `http://127.0.0.1:${process.env.PI_DESKTOP_PORT || 61337}`;

export default defineConfig({
  plugins: [react()],
  server: { port: 5199, strictPort: true, proxy: { '/api': target } },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },
});
