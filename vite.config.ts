import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type PluginOption} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {viteSingleFile} from 'vite-plugin-singlefile';

function inlineOfflineAssetsPlugin(): PluginOption {
  return {
    name: 'offline-inline-meta',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      let result = html;

      const iconPath = path.resolve(__dirname, 'public/pwa-192x192.png');
      if (fs.existsSync(iconPath)) {
        const iconBase64 = fs.readFileSync(iconPath).toString('base64');
        result = result.replace(
          /href="\.?\/pwa-192x192\.png"/g,
          `href="data:image/png;base64,${iconBase64}"`
        );
      }

      const appleTouchPath = path.resolve(__dirname, 'public/apple-touch-icon.png');
      if (fs.existsSync(appleTouchPath)) {
        const pngBase64 = fs.readFileSync(appleTouchPath).toString('base64');
        result = result.replace(
          /href="\.?\/apple-touch-icon\.png"/g,
          `href="data:image/png;base64,${pngBase64}"`
        );
      }

      result = result
        .replace(/<meta\s+property="og:image"[^>]*>\s*/gi, '')
        .replace(/<meta\s+name="twitter:card"[^>]*>\s*/gi, '');

      return result;
    },
  };
}

export default defineConfig(({command, mode}) => {
  const isOffline = mode === 'offline';

  return {
    base: command === 'build' ? './' : '/',
    publicDir: isOffline ? false : 'public',
    define: {
      __ENABLE_PWA__: JSON.stringify(!isOffline),
    },
    build: {
      outDir: isOffline ? 'for_offline' : 'dist',
      emptyOutDir: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(!isOffline
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              manifestFilename: 'manifest.webmanifest',
              manifest: {
                id: './',
                name: 'Hypax_SBS_Animator',
                short_name: 'HypaxSBS',
                description:
                  'Покадровая рисовалка для зацикленных GIF-анимаций и секвенций кадров.',
                lang: 'ru',
                theme_color: '#137663',
                background_color: '#137663',
                display: 'standalone',
                start_url: './',
                scope: './',
                icons: [
                  {
                    src: 'pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: 'pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: 'pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,woff,webmanifest}'],
                globIgnores: ['**/aistudio/**', 'src/assets/**'],
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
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
              apply: 'build' as const,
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
          ]
        : [
            viteSingleFile({removeViteModuleLoader: true}),
            inlineOfflineAssetsPlugin(),
          ]),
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
