import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev: giao diện cổng 5173, API cổng 8088 (proxy cùng origin để cookie phiên SameSite=Strict hoạt động).
// Máy chủ: backend phục vụ luôn frontend/dist (--serve-web), một cổng duy nhất.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: { '/api': { target: 'http://localhost:8088', changeOrigin: false } },
  },
  // Ứng dụng nội bộ chạy trong mạng LAN: một bundle ~250 kB gzip là chấp nhận được, không cần tách chunk
  build: { chunkSizeWarningLimit: 1200 },
});
