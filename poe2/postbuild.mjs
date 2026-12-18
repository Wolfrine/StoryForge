// Run after the host's Workbox pass. Keep both SW manifests independent on future main releases.
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('./',import.meta.url))
if(process.platform!=='win32'){
  execFileSync('npm',['ci','--ignore-scripts','--no-fund','--no-audit'],{cwd:dir,stdio:'inherit'})
}
await import('./build.mjs')
