import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        useCredentials: true,
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'SpectraLab — Analyseur de Spectre DSP',
          short_name: 'SpectraLab',
          description:
            'Analyseur de spectre DSP, échantillonnage de Shannon, synthèse de Fourier et filtrage passe-bas fonctionnant hors ligne.',
          theme_color: '#FFF7F5',
          background_color: '#FFF7F5',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/SpectraLab_Offline.html'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Generates a single self-contained offline HTML file (SpectraLab_Offline.html)
      // that runs 100% locally via file:// with zero internet or server required.
      {
        name: 'standalone-offline-html',
        apply: 'build',
        async closeBundle(error?: Error): Promise<void> {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const assetsDir = path.join(distDir, 'assets');
          if (!fs.existsSync(assetsDir)) {
            return;
          }

          const cssFile = fs.readdirSync(assetsDir).find((f) => f.endsWith('.css'));
          const rawCss = cssFile
            ? fs.readFileSync(path.join(assetsDir, cssFile), 'utf-8')
            : '';
          const safeCss = rawCss.replace(/<\/style>/gi, '<\\/style>');

          const iconPath = path.resolve(__dirname, 'public/icon.svg');
          const iconTag = fs.existsSync(iconPath)
            ? `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${fs
                .readFileSync(iconPath)
                .toString('base64')}" />`
            : '';

          const bundled = await esbuild.build({
            entryPoints: [path.resolve(__dirname, 'src/main.tsx')],
            bundle: true,
            minify: true,
            format: 'iife',
            write: false,
            jsx: 'automatic',
            platform: 'browser',
            target: ['es2020'],
            define: {
              'process.env.NODE_ENV': '"production"',
            },
            alias: {
              '@': path.resolve(__dirname, '.'),
            },
            plugins: [
              {
                name: 'offline-bundle-stubs',
                setup(build) {
                  build.onResolve({filter: /^virtual:pwa-register$/}, () => ({
                    path: 'virtual:pwa-register',
                    namespace: 'pwa-stub',
                  }));
                  build.onLoad({filter: /.*/, namespace: 'pwa-stub'}, () => ({
                    contents: 'export function registerSW() { return () => {}; }',
                    loader: 'js',
                  }));
                  build.onResolve({filter: /\.css$/}, (args) => ({
                    path: args.path,
                    namespace: 'css-ignore',
                  }));
                  build.onLoad({filter: /.*/, namespace: 'css-ignore'}, () => ({
                    contents: '',
                    loader: 'js',
                  }));
                },
              },
            ],
          });

          const rawJs = bundled.outputFiles?.[0]?.text ?? '';
          const safeJs = rawJs.replace(/<\/script>/gi, '<\\/script>');

          const standaloneHtml = [
            '<!doctype html>',
            '<html lang="fr">',
            '  <head>',
            '    <meta charset="UTF-8" />',
            '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
            '    <title>SpectraLab — Analyseur de Spectre DSP (Hors Ligne)</title>',
            '    <meta name="description" content="Analyseur de spectre DSP, échantillonnage de Shannon, synthèse de Fourier et filtrage passe-bas — version autonome hors ligne." />',
            '    <meta name="author" content="El Maimouni Yasmine, Hafsa Igrouane" />',
            '    <meta name="theme-color" content="#FFF7F5" />',
            `    ${iconTag}`,
            `    <style>${safeCss}</style>`,
            '  </head>',
            '  <body>',
            '    <div id="root"></div>',
            `    <script>${safeJs}</script>`,
            '  </body>',
            '</html>',
          ].join('\n');

          fs.writeFileSync(path.join(distDir, 'SpectraLab_Offline.html'), standaloneHtml, 'utf-8');
          const publicDir = path.resolve(__dirname, 'public');
          if (fs.existsSync(publicDir)) {
            fs.writeFileSync(path.join(publicDir, 'SpectraLab_Offline.html'), standaloneHtml, 'utf-8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
