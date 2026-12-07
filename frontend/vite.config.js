import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const backend = process.env.BACKEND_URL || 'http://backend:8000';
export default defineConfig({plugins:[react()],server:{proxy:{'/graphql':{target:backend,ws:true},'/uploads':backend,'/upload':backend,'/avatar':backend,'/ws':{target:backend.replace(/^http/,'ws'),ws:true}}}});
