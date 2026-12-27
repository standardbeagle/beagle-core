import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'node:path';
import dts from 'vite-plugin-dts';

// https://vitejs.dev/config/
export default defineConfig({
  // The declarations' own file list: tsconfig.json leaves the connectors out, whose routers are not installed here.
  plugins: [react(), dts({ insertTypesEntry: true, include: ['src'], exclude: ['src/**/*.test.*'] })],
  build: {
    sourcemap: true,
    lib: {
      entry: {
        index: path.resolve(__dirname, 'src/index.tsx'),
        'connectors/react-router': path.resolve(__dirname, 'src/connectors/react-router.tsx'),
        'connectors/nextjs': path.resolve(__dirname, 'src/connectors/nextjs.tsx'),
        'connectors/tanstack': path.resolve(__dirname, 'src/connectors/tanstack.tsx'),
      },
      formats: ['es'],
      fileName: (format, entryName) => `${entryName}.${format}.js`,
    },
    rollupOptions: {
      external: [
        // The subpaths too: a bundled 'react/jsx-runtime' is React 18's, which reads internals React 19
        // does not have, so the package threw on import there.
        /^react($|\/)/,
        /^react-dom($|\/)/,
        'react-router-dom',
        'next/navigation.js',
        '@tanstack/react-router',
      ],
      output: {
        globals: {
          react: 'React',
          'react/jsx-runtime': 'ReactJSXRuntime',
          'react-dom': 'ReactDOM',
          'react-router-dom': 'ReactRouterDOM',
          'next/navigation.js': 'NextNavigation',
          '@tanstack/react-router': 'TanStackRouter',
        },
      },
    },
    minify: 'terser',
    terserOptions: {
      compress: {
        // Warnings are for the application's developer and stay.
        drop_console: ['log', 'debug', 'info', 'error', 'trace'],
        drop_debugger: true,
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: "./setup-tests.ts",
    coverage: {
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'setup-tests.ts',
        '**/*.d.ts',
        '**/*.config.*',
        '**/mockData/**',
        'dist/**',
      ],
    },
  },
})
