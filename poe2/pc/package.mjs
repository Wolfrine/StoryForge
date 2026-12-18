// Build in the existing H: runtime; desktop releases never contain live profile data.
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {home,project,atomic,dep,sha} from './runtime.mjs'
const {build}=dep('esbuild')
const output=join(home,'app','pc')
for(const target of ['daemon','mcp']){
const {outputFiles}=await build({
  bundle:true,entryPoints:[join(project,'pc',target+'.mjs')],platform:'node',
  target:'node22',format:'esm',write:false,packages:'external',legalComments:'none',
  charset:'utf8'
})
if(target==='daemon')for(const item of ['model.lua','insight.lua','wait-game.ps1','signin.vbs'])atomic(join(output,item),readFileSync(join(project,'pc',item)))
atomic(join(output,target+'.mjs'),outputFiles[0].contents)
console.log('Packaged',target,sha(outputFiles[0].contents))
}
