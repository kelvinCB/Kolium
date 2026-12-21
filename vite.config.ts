/// <reference types="vitest" />
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const amplifyPreviewBuild = process.env.KOLIUM_AMPLIFY_PREVIEW === '1';

const amplifyPreviewEntry = {
  name: 'kolium-amplify-preview-entry',
  transformIndexHtml: {
    order: 'pre' as const,
    handler(html: string) {
      if (!amplifyPreviewBuild) return html;
      if (!/src=(['"])\/src\/main\.tsx\1/.test(html)) {
        throw new Error('The Amplify preview build expected the standard Vite entry in index.html.');
      }
      return html.replace(/src=(['"])\/src\/main\.tsx\1/, 'src="/src/amplify-preview/entry.tsx"');
    },
  },
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), amplifyPreviewEntry],
  define: {
    'import.meta.env.KOLIUM_AMPLIFY_DRAFT_AI': JSON.stringify(process.env.KOLIUM_AMPLIFY_DRAFT_AI === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_CSV_IMPORT': JSON.stringify(process.env.KOLIUM_AMPLIFY_CSV_IMPORT === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_ACCOUNT_LINKING': JSON.stringify(process.env.KOLIUM_AMPLIFY_ACCOUNT_LINKING === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_GOOGLE_LOGIN': JSON.stringify(process.env.KOLIUM_AMPLIFY_GOOGLE_LOGIN === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_GITHUB_LOGIN': JSON.stringify(process.env.KOLIUM_AMPLIFY_GITHUB_LOGIN === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_TRASH_ACTIONS': JSON.stringify(process.env.KOLIUM_AMPLIFY_TRASH_ACTIONS === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_GUARDED_FILES': JSON.stringify(process.env.KOLIUM_AMPLIFY_GUARDED_FILES === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_AI': JSON.stringify(process.env.KOLIUM_AMPLIFY_AI === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_PROFILE_EDITOR': JSON.stringify(process.env.KOLIUM_AMPLIFY_PROFILE_EDITOR === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION': JSON.stringify(process.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS': JSON.stringify(process.env.KOLIUM_AMPLIFY_MULTI_ATTACHMENTS === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_UI_PARITY': JSON.stringify(process.env.KOLIUM_AMPLIFY_UI_PARITY === '1'),
    'import.meta.env.KOLIUM_AMPLIFY_PREVIEW': JSON.stringify(process.env.KOLIUM_AMPLIFY_PREVIEW === '1'),
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
});
