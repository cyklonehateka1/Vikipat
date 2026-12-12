import {defineConfig} from 'vitest/config';
import {fileURLToPath} from 'node:url';

const shared = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {alias: {'@vikipat/pricing-engine/core': shared('../../packages/pricing-engine/src/core.ts'), '@vikipat/domain': shared('../../packages/domain/src/index.ts')}},
  test: {environment: 'node'},
});
