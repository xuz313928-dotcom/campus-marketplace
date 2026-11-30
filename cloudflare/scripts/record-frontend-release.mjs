import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {recordAssetRelease} from './asset-retention.mjs';
const input=process.argv[2];
if(!input)throw Error('Usage: node cloudflare/scripts/record-frontend-release.mjs <verified-release.json>');
const release=JSON.parse(await readFile(input,'utf8'));
console.log(JSON.stringify(await recordAssetRelease(fileURLToPath(new URL('../',import.meta.url)),release)));
