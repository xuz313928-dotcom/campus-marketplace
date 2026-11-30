import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const build=process.argv.includes('build');
const cli=path.join(path.dirname(require.resolve('@dcloudio/vite-plugin-uni/package.json')),'bin/uni.js');
const child=spawn(process.execPath,[cli,...(build?['build']:[])],{
  cwd:root,stdio:'inherit',windowsHide:true,
  env:{...process.env,CAMPUS_WEB:'true',VITE_WEB_PORTAL:'true',UNI_OUTPUT_DIR:path.join(root,'dist',build?'build':'dev','web')}
});
child.on('error',error=>{console.error(error.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
