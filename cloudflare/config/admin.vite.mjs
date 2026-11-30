import { fileURLToPath } from 'node:url';
import baseConfig from '../../frontend/packages/admin-vue/vite.config.ts';
const target = fileURLToPath(new URL('../../frontend/packages/admin-vue/src/App.vue', import.meta.url)).replaceAll('\\', '/');

export default {
  ...baseConfig,
  base: '/admin/',
  plugins: [
    ...(baseConfig.plugins || []),
    {
      name: 'campus-cloudflare-admin-links',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].replaceAll('\\', '/') !== target || id.includes('?')) return;
        // Replace the local-only public link at compile time; retain the local source.
        const localLink = 'href="http://localhost:8220/"';
        if (source.split(localLink).length !== 2) throw new Error('后台返回校园集市链接已变化，请核对云端构建适配');
        let code=source.replace(localLink,'href="/"');
        const scopes={dashboard:'system:statistics:view',support:'system:config:view',knowledge:'system:config:view',algorithms:'system:config:view',presentation:'system:config:view',community:'system:post:approve',trades:'system:order:view',meetups:'system:dispute:view',disputes:'system:dispute:view',refunds:'system:order:view',appeals:'system:appeal:view',users:'system:user:view',credit:'system:order:view'};
        const helper='const cloudScopes:Row='+JSON.stringify(scopes)+';\nconst cloudCanTab=(key:string)=>can(resources[key]?.permission||cloudScopes[key]);\n';
        code=code.replace('const navGroups=computed(()=>[',helper+'const navGroups=computed(()=>[');
        code=code.replace(".filter(t=>(t.key!=='community'", ".filter(t=>cloudCanTab(t.key)&&(t.key!=='community'");
        code=code.replace(/const supportAllowed=computed\([^\r\n]+/,"const supportAllowed=computed(()=>can('system:config:view'))");
        code=code.replace("if(!data.userInfo?.roles?.some((r:string)=>['ADMIN','ROLE_ADMIN','SUPER_ADMIN','ROLE_SUPER_ADMIN'].includes(r)))", "if(!Array.isArray(data.userInfo?.permissions)||!data.userInfo.permissions.length)");
        code=code.replace("await refreshAccess();accessError.value=''", "await refreshAccess();accessError.value='';if(!cloudCanTab(tab.value))tab.value=navGroups.value.flatMap(g=>g.items)[0]?.key||'dashboard'");
        code=code.replace("if(key==='goods')key='inventory';", "if(key==='goods')key='inventory';if(!cloudCanTab(key))return;");
        return {code,map:null};
      },
    },
  ],
};
