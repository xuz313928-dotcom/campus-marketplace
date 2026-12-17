import {readFileSync} from 'node:fs'
import assets from './assets.mjs'
const source=readFileSync(new URL('./worker.mjs',import.meta.url),'utf8')
process.stdout.write(source.replace("import assets from './assets.mjs'",()=> 'const assets = '+JSON.stringify(assets)))
