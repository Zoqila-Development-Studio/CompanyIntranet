import {fileURLToPath} from 'node:url';
import base from '../vite.config.ts';
const artifacts=fileURLToPath(new URL('./',import.meta.url)).replaceAll('\\','/')+'**';
export default {...base,cacheDir:fileURLToPath(new URL('./entry-fields-vite-cache',import.meta.url)),server:{...base.server,host:'127.0.0.1',port:5216,strictPort:true,watch:{ignored:['**/node_modules/**','**/.git/**','**/dist/**',artifacts]}}};
