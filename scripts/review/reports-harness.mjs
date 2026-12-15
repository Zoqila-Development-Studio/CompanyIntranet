import fs from "node:fs";
import path from "node:path";
const root = path.resolve("tmp");
fs.mkdirSync(root, { recursive: true });
const files = {
  "reports-server.cjs":
    "if(process.env.DB_NAME!=='company_intranet_reports_review'||process.env.DB_PORT!=='3317')throw Error('Wrong local review database');\nconst express=require('../backend/node_modules/express'),cors=require('../backend/node_modules/cors');\nconst app=express();app.use(cors({origin:'http://127.0.0.1:5194'}));app.use(express.json());app.use('/api/auth',require('../backend/src/routes/auth'));app.use('/api/booking',require('../backend/src/booking/routes').router);app.get('/api/health',(req,res)=>res.json({success:true}));app.use((error,req,res,next)=>res.status(error.status||500).json({success:false,message:error.message}));app.listen(3194,'127.0.0.1',()=>console.log('Reports local review API3194'));\n",
  "reports-harness.html":
    '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 1 1\'%3E%3C/svg%3E"><title>Report component review</title></head><body><div id="root"></div><script type="module" src="/tmp/reports-harness.tsx?review=4"></script></body></html>\n',
  "reports-harness.tsx":
    "import React, { useEffect, useState } from 'react';\nimport ReactDOM from 'react-dom/client';\nimport BookingReports from '../src/components/BookingReports?review=4';\nimport { bookingRequest } from '../src/lib/booking-api';\nimport { applyThemeSemantics } from '../src/lib/theme-colors';\nimport { darlingPortalColors, userColorPresets } from '../src/lib/theme-presets';\nimport '../src/index.css';\nconst palette=new URLSearchParams(location.search).get('theme')==='dark'?userColorPresets.find(p=>p.name==='Dark Professional')!.colors:darlingPortalColors;\nfunction hsl(hex:string){const [r,g,b]=hex.match(/\\w\\w/g)!.map(s=>parseInt(s,16)/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2,s=d===0?0:d/(1-Math.abs(2*l-1)),h=d===0?0:hi===r?((g-b)/d)%6:hi===g?(b-r)/d+2:(r-g)/d+4;return `${(h*60+360)%360} ${s*100}% ${l*100}%`;}\nfor(const key of ['primary','secondary','accent','background','foreground'])document.documentElement.style.setProperty('--'+key,hsl(palette[key]));applyThemeSemantics(palette);\nfunction Review(){const[rooms,setRooms]=useState<any[]>([]);useEffect(()=>{bookingRequest<any[]>('/rooms').then(setRooms);},[]);const area=new URLSearchParams(location.search).get('area')||'';return <main className=\"min-h-screen bg-background p-4 text-foreground sm:p-6\"><div className=\"mx-auto max-w-7xl\"><h1 className=\"mb-5 text-2xl font-semibold\">Admin Panel \u00c2\u00b7 Boardroom</h1>{rooms.length?<BookingReports rooms={rooms} query={()=>new URLSearchParams({area,start_date:'2030-01-07',end_date:'2030-01-08'})}/>:<p>Loading review\u00e2\u20ac\u00a6</p>}</div></main>;}ReactDOM.createRoot(document.getElementById('root')!).render(<Review/>);\n",
  "reports-vite.config.mts":
    "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react-swc';\nimport path from 'node:path';\nexport default defineConfig({plugins:[react()],optimizeDeps:{entries:['tmp/reports-harness.html']},cacheDir:'tmp/reports-vite-cache',resolve:{preserveSymlinks:true,alias:{'@':path.resolve('src')}},server:{host:'127.0.0.1',port:5194,strictPort:true,watch:{ignored:['**/tmp/**']}}});\n",
  "reports-auth.html":
    '<!doctype html><html><head><meta charset="UTF-8"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 1 1\'%3E%3C/svg%3E"><title>Local review setup</title></head><body>Local review setup</body></html>\n',
};
for (const [name, content] of Object.entries(files))
  fs.writeFileSync(path.join(root, name), content);
console.log(
  "Prepared isolated report component harness under tmp; API3194, Vite5194.",
);
