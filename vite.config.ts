import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

// 成分表 DB の版。中身のハッシュが変わったときだけブラウザ側で取り込み直す
const dbPath = 'public/foods.sqlite.gz';
const foodsVersion = existsSync(dbPath)
  ? createHash('sha256').update(readFileSync(dbPath)).digest('hex').slice(0, 16)
  : 'missing';

// GitHub Pages (https://<user>.github.io/<repo>/) でも動くよう相対パスで出力する。
// ルーティングは HashRouter なのでサブパスでも 404 にならない。
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __FOODS_VERSION__: JSON.stringify(foodsVersion) },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} as any);
