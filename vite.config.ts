import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: false,
    watch: {
      ignored: [
        '**/firmware/**',
        '**/backend/**',
        '**/dist/**',
        '**/.git/**',
        '**/.user_uploaded/**',
        '**/node_modules/**',
      ],
    },
    fs: {
      cachedChecks: true,
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react-router',
      'lucide-react',
      'clsx',
      'tailwind-merge',
      'recharts',
      'motion',
      'motion/react',
      'next-themes',
      'firebase/app',
      'firebase/database',
      'qrcode.react',
    ],
    esbuildOptions: {
      target: 'esnext',
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-charts': ['recharts'],
          'vendor-pdf': ['jspdf', 'jspdf-autotable'],
          'vendor-motion': ['motion'],
          'vendor-firebase': ['firebase/app', 'firebase/database'],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
