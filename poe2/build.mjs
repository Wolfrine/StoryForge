import {createRequire} from 'node:module'
import {resolve,join,dirname,basename} from 'node:path'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {makeMark} from './icon.mjs'
const app=dirname(fileURLToPath(import.meta.url))
const win=process.platform==='win32'
const runtime=process.env.EXILE_HOME||(win?'H:/Workspace/Runtimes/LumioForge/exile':app)
const dir=resolve(process.env.EXILE_OUTPUT||(win?'H:/Workspace/Builds/LumioForge/exile/dist/poe2':join(app,'../dist/poe2')))
if(win&&![runtime,dir].every(p=>/^H:[\\/]/i.test(p)))throw Error('Set H: paths for runtime and output')
if(basename(dir)!=='poe2')throw Error('Expected a separate poe2 subdirectory')
const dep=createRequire(join(runtime,'package.json'))
const sharp=dep('sharp')
const {build}=dep('esbuild')
const hash=x=>createHash('sha256').update(x).digest('hex')
const src=f=>readFileSync(join(app,'web',f),'utf8')
const files=new Map()
const output=await build({
  entryPoints:[join(app,'web/app.js'),join(app,'web/styles.css')],
  outdir:dir,entryNames:'assets/[name]-[hash]',chunkNames:'assets/[name]-[hash]',
  assetNames:'assets/[name]-[hash]',loader:{'.webp':'file'},bundle:true,splitting:true,minify:true,charset:'utf8',target:'es2022',platform:'browser',format:'esm',
  nodePaths:[join(runtime,'node_modules')],legalComments:'none',write:false,metafile:true
})
let main,css
for(const f of output.outputFiles){
  const name='assets/'+basename(f.path)
  if(name.startsWith('assets/app-'))main=name
  if(name.startsWith('assets/styles-'))css=name
  files.set(name,f.contents)
}
if(!main||!css)throw Error('Missing app entry point')
if(Object.keys(output.metafile.inputs).some(s=>/[/\\]poe2[/\\]pc[/\\]|^pc[/\\]|^poe2[/\\]pc[/\\]/.test(s)))throw Error('Desktop code in browser build')
files.set('index.html',src('index.html').replaceAll('__START__',main).replace('__STYLE__',css))
files.set('manifest.webmanifest',src('manifest.webmanifest'))
for(const icon of JSON.parse(src('manifest.webmanifest')).icons)
  files.set(basename(icon.src),await makeMark(sharp,parseInt(icon.sizes),icon.purpose==='maskable'))
files.set('apple-touch-icon.png',await makeMark(sharp,180,true))
const revision=hash([...files].map(([name,bytes])=>name+hash(bytes)).sort().join('')+src('sw.js')).slice(0,16)
files.set('sw.js',src('sw.js').replace('__VERSION__',revision).replace('__FILES__',JSON.stringify([...files.keys()])))
mkdirSync(join(dir,'assets'),{recursive:true})
for(const [name,bytes] of files)writeFileSync(join(dir,name),bytes)
console.log('Exile Ledger shell '+revision,[...files.keys()].length+' files, '+[...files.values()].reduce((v,b)=>v+Buffer.byteLength(b),0)+' bytes')
