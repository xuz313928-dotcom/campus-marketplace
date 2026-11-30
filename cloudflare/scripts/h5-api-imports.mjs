// H5 tree-shakes uni.method calls into imports; window.uni is only an empty compatibility shell.
export function assertH5ApiImports(code,parse,filename='bundle.js'){
 const ast=parse(code,{sourceType:'module'}),pending=[ast];
 while(pending.length){
  const node=pending.pop();if(!node||typeof node!=='object')continue;
  if((node.type==='CallExpression'||node.type==='NewExpression')&&node.arguments?.some(arg=>arg?.type==='Identifier'&&arg.name==='uni'))throw new Error(filename+': H5 编译产物仍将空的 uni 对象传给函数，请使用显式 API 适配器');
  for(const value of Object.values(node)){if(Array.isArray(value))pending.push(...value);else if(value&&typeof value==='object')pending.push(value);}
 }
}
