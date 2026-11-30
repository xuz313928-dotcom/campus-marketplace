import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root = fileURLToPath(new URL('../../', import.meta.url));
const cloudRoot = path.join(root, 'cloudflare');
const require = createRequire(path.join(root, 'frontend/packages/admin-vue/package.json'));
const ts = require('typescript');
async function files(directory, extension) {
  const out = [];
  for (const item of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, item.name);
    if (item.isDirectory() && !['node_modules','dist','.runtime','tests','__tests__'].includes(item.name)) out.push(...await files(full, extension));
    else if (item.isFile() && extension.test(item.name) && !/\.test\./.test(item.name)) out.push(full);
  }
  return out;
}
const calls = [];
for (const family of ['mobile', 'admin-vue']) {
  const sourceRoot = path.join(root, 'frontend/packages', family, 'src');
  for (const filename of await files(sourceRoot, /\.(?:vue|js|mjs|ts)$/)) {
    const content = await fs.readFile(filename, 'utf8');
    const blocks = filename.endsWith('.vue') ? [...content.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]) : [content];
    for (const block of blocks) {
      const source = ts.createSourceFile(filename, block, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      function hint(node) {
        if (!node) return '';
        if (ts.isStringLiteralLike(node)) return node.text;
        if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map(span => '{' + span.expression.getText(source).slice(0,60) + '}' + span.literal.text).join('');
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return hint(node.left) + hint(node.right);
        if (ts.isCallExpression(node) && node.expression.getText(source) === 'query') return '?{query}';
        return '{' + node.getText(source).slice(0,60) + '}';
      }
      function visit(node) {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['request','uploadRequest','api'].includes(node.expression.text)) {
          const url = hint(node.arguments[0]);
          const method = node.expression.text === 'uploadRequest' ? 'POST' : !node.arguments[1] ? 'GET' : ts.isStringLiteralLike(node.arguments[1]) ? node.arguments[1].text : '{dynamic}';
          calls.push({family, method, pathPattern:url, resolvedPrefix:url.startsWith('/'), source:path.relative(root,filename).split(path.sep).join('/'), line:source.getLineAndCharacterOfPosition(node.pos).line+1});
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
}
const javaRoot = path.join(root,'backend/src/main/java/com/campus/marketplace');
const controllerFiles = await files(path.join(javaRoot,'controller'), /\.java$/);
const backendFamilies = [];
for (const filename of controllerFiles) {
  const source = await fs.readFile(filename,'utf8');
  const count = [...source.matchAll(/@(Get|Post|Put|Patch|Delete)Mapping\b/g)].length;
  if (count) backendFamilies.push({source:path.relative(root,filename).split(path.sep).join('/'), methodAnnotations:count});
}
const summary = {
  scope: 'SOURCE_COMPATIBILITY_AUDIT',
  localSourceChanged: false,
  backendImplemented: true,
  backendCoverage: 'CLOUD_PLUS_RESEARCH_EXTENSIONS',
  fullLegacyParity: false,
  deployed: JSON.parse(await fs.readFile(path.join(cloudRoot,'deployment.json'),'utf8')).status === 'DEPLOYED',
  frontendPages: (await files(path.join(root,'frontend/packages/mobile/src/pages'), /\.vue$/)).length,
  controllers: controllerFiles.length,
  jpaEntities: (await files(path.join(javaRoot,'common/entity'), /\.java$/)).length,
  repositories: (await files(path.join(javaRoot,'repository'), /\.java$/)).length,
  services: (await files(path.join(javaRoot,'service'), /\.java$/)).length,
  frontendCallSites: calls.length,
  unresolvedPathPrefixes: calls.filter(c=>!c.resolvedPrefix).length,
  note: 'Call-site patterns include helper callbacks, dynamic URLs/methods and unused legacy endpoints. They are an audit index, not a count of independently implemented APIs.',
};
const document = {summary, frontendCalls:calls, backendFamilies};
const serialized = JSON.stringify(document, null, 2) + '\n';
JSON.parse(serialized);
const destination = path.join(cloudRoot,'compatibility.json');
await fs.writeFile(destination+'.tmp',serialized);
JSON.parse(await fs.readFile(destination+'.tmp','utf8'));
await fs.rename(destination+'.tmp',destination);
console.log(JSON.stringify(summary,null,2));
