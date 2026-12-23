import { defineConfig } from 'vite';

// base './' sorgt dafür, dass der fertige Build (Ordner dist/) in jedem
// beliebigen Unterordner eines normalen Webspace läuft – ganz ohne Node.js.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
});
