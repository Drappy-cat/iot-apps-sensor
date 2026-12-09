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
      ],
    },
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web', 'onnxruntime-web/wasm'],
    include: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react-router',
      'lucide-react',
      'clsx',
      'tailwind-merge',
      'recharts',
      'motion/react',
      'firebase/app',
      'firebase/database',
      'qrcode.react',
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-charts': ['recharts'],
          'vendor-pdf': ['jspdf', 'jspdf-autotable'],
          'vendor-motion': ['motion'],
          'vendor-firebase': ['firebase/app', 'firebase/database'],
          'vendor-onnx': ['onnxruntime-web/wasm'],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
  assetsInclude: ['**/*.svg', '**/*.csv', '**/*.onnx', '**/*.wasm'],
})
