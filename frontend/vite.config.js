import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const GATEWAY_TARGET = 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,

    allowedHosts: [
      'crucial-johnathon-harmonisable.ngrok-free.dev',
    ],

    proxy: {
      '/api': { target: GATEWAY_TARGET, changeOrigin: true },
      '/search': { target: GATEWAY_TARGET, changeOrigin: true },
      '/inventory': { target: GATEWAY_TARGET, changeOrigin: true },
      '/bookings': { target: GATEWAY_TARGET, changeOrigin: true },
      '/admins': { target: GATEWAY_TARGET, changeOrigin: true },
    },
  },
});
