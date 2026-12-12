import baseConfig from '../../frontend/packages/admin-vue/vite.config.ts';

// 权限与导航逻辑在 App.vue 内统一检查，避免编译时按源码字符串改写。
export default {
  ...baseConfig,
  base: '/admin/',
  define: { ...baseConfig.define, __CAMPUS_CLOUD_ADMIN__: true },
};
