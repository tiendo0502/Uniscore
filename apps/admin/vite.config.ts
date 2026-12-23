import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// Khi deploy, trang quản trị và API /admin/* dùng chung tên miền. Trên máy, Vite chuyển tiếp sang API cục bộ.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: { port: 3001, strictPort: true, proxy: { '/admin': { target: 'http://localhost:8787', changeOrigin: true } } },
});
