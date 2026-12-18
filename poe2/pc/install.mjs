// Installs the two signed-in read commands, with a reversible original for this exact release.
import {join} from 'node:path'
import {readFileSync as bytes,existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {home,ai,project,sha,atomic} from './runtime.mjs'
const {CharacterSync}=await import(pathToFileURL(join(ai,'src/service/character-sync.mjs')))
const sync=new CharacterSync({autoStart:false})
if(sync.config().enabled)await sync.configure({enabled:false})
if(sync.config().enabled)throw Error('Disable legacy refresh before setup.')
sync.close()
const backup=join(home,'originals','0.3.15')
const ops='adapter/core/ops.lua', registry='src/commands/registry.mjs'
const service='src/service/main.mjs'
const plan=[
  [service,'8bb77ffafa5a96ba2e4fe37fe11c97823eb19b1e3e60e2a3f67f869acbc3cf4a',
    s=>s.replace('  if (argv.has(\'--open\')) {',`  // Exile Ledger has no TCP port or scheduled process. Its child exits on parent disconnect.
  try {
    const { fork } = await import('node:child_process');
    const child = fork(${JSON.stringify(join(home,'app','pc','daemon.mjs'))}, [], {
      cwd: ${JSON.stringify(home)}, windowsHide: true,
      stdio: ['ignore','ignore','ignore','ipc']
    });
    child.on('error', () => log('Exile Ledger unavailable'));
    child.unref();
  } catch { log('Exile Ledger unavailable'); }
  if (argv.has('--open')) {`)],

  [ops,'f7d67a70c3229afd4638a972a320230539034adf6c29982628e1bce16b4f6c78',
    s=>s.replace(/return ops\s*$/, `if POBAI_MODE == 'live' then
  dofile(POBAI_ADAPTER .. '/ops/exile-live.lua')(ops,util)
elseif os.getenv('EXILE_ENGINE') == 'isolated' then
  dofile(POBAI_ADAPTER .. '/ops/exile-model.lua')(ops,util)
end
return ops
`)],
  [registry,'c4a500aec443956522867295f87931917dc9143278188d4be8b681901df5ec94',
    s=>s.replace('export const COMMANDS = [',`export const COMMANDS = [
  {name:'exile.roster',live:true,timeoutMs:120000,summary:'Read the linked PoE2 roster for Exile Ledger'},
  {name:'exile.snapshot',live:true,timeoutMs:65000,summary:'Read one verified roster member for Exile Ledger',args:[str('name','Character',{required:true}),str('id','Roster id',{required:true})]},`)]
].map(([file,hash,apply])=>{
  const dest=join(ai,file), origin=join(backup,file)
  const data=bytes(existsSync(origin)?origin:dest)
  if(sha(data)!==hash)throw Error('Review updated release before installing '+file)
  const patched=apply(data.toString())
  if(![hash,sha(patched)].includes(sha(bytes(dest)))||sha(patched)===hash) throw Error('Unrecognized file '+file)
  return {dest,origin,data,patched}
})
for(const {origin,data} of plan) if(!existsSync(origin)) atomic(origin,data)
if(process.argv.includes('--restore')){
  for(const {dest,data} of plan) atomic(dest,data)
}else{
  if(!existsSync(join(home,'app','pc','daemon.mjs')))throw Error('Package the desktop worker first')
  const owner=process.env.EXILE_ACCOUNT
  if(!owner || !/^.{1,48}#\d{4}$/.test(owner))throw Error('Set the verified GGG display name for installation')
  atomic(join(ai,'adapter/ops/exile-owner.sha1'),sha(owner.toLowerCase(),'sha1'))
  for(const kind of ['live','model','insight']){
    const src=join(project,'pc',kind+'.lua')
    if(existsSync(src)) atomic(join(ai,'adapter/ops/exile-'+kind+'.lua'),bytes(src))
  }
  for(const {dest,patched} of plan) atomic(dest,patched)
}
console.log('PoB AI adapter prepared. Legacy timer off. Restart PoB AI and PoB2 to load.')
