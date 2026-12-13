import {createRequire} from 'node:module'
import {resolve} from 'node:path'
export const runtime = resolve(process.env.FLORA_RUNTIME || process.cwd())
export const load = createRequire(resolve(runtime,'package.json'))
export const projectId = 'lumio-forge'
export const studio = () => new (load('@google-cloud/firestore').Firestore)({projectId,preferRest:true}).doc('flora/v1')