import {defineConfig} from 'vite';
import {rpcMiddleware} from './scripts/rpc.mjs';
export default defineConfig({server:{host:'127.0.0.1',port:4173,strictPort:true},plugins:[{name:'testnet-read-proxy',configureServer(server){server.middlewares.use(rpcMiddleware);}}]});
