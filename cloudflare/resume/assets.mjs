import { readFileSync } from 'node:fs'
const assets = {}
for (const [path,file,type] of [
  ['/','index.html','text/html'], ['/admin','admin.html','text/html'],
  ['/form.js','form.js','text/javascript'], ['/admin.js','admin.js','text/javascript'],
  ['/styles.css','styles.css','text/css'], ['/plane.svg','plane.svg','image/svg+xml']
]) {
  assets[path]=[type,readFileSync(new URL(file,import.meta.url),'utf8')]
}
export default assets
