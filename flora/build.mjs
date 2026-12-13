import {mkdir,copyFile,readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {runtime,load} from './runtime.mjs'
const source=fileURLToPath(new URL('.',import.meta.url))
const dest=resolve(process.argv[2])
if(process.platform==='win32'&&!/^H:/i.test(dest))throw Error('Use an H: output directory')
const out=join(dest,'public')
await mkdir(out,{recursive:true})
const files=['hero.webp','index.html','styles.css']
if((await readdir(out)).some(f=>![...files,'app.js'].includes(f)))throw Error('Unexpected Hosting content')
for(const file of files)await copyFile(join(source,'web',file),join(out,file))
await copyFile(join(source,'firebase.json'),join(dest,'firebase.json'))
await load('esbuild').build({
 entryPoints:[join(source,'web/app.js')],bundle:true,minify:true,format:'esm',target:'es2021',
 nodePaths:[join(runtime,'node_modules')],outfile:join(out,'app.js')
})