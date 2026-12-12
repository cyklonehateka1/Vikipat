import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import {fileURLToPath} from 'node:url';
const shared=(path:string)=>fileURLToPath(new URL(path,import.meta.url));
export default defineConfig({base:process.env.VITE_BASE_PATH||'/',plugins:[react()],resolve:{alias:{'@vikipat/pricing-engine/core':shared('../../packages/pricing-engine/src/core.ts'),'@vikipat/domain':shared('../../packages/domain/src/index.ts')}},server:{port:5174}});
