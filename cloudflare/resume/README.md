# 简历投递

独立运行的 Cloudflare Worker。根路径接收应聘者投递，管理页位于 `/admin`。简历仅存入专用 D1 数据库。手动删除前一直保留，招聘结束后请按需清理。管理页导出当前筛选结果，刷新页面后需重新登录。

## 本地验证

在仓库根目录使用 Node.js 24 执行以下命令。

```sh
node --test cloudflare/resume/worker.test.mjs
node cloudflare/resume/local.mjs
```

本地访问 `http://127.0.0.1:18476/`。本地测试只使用进程内 SQLite，管理页测试密码为 `local-only`。关闭进程即清空测试数据。

## 独立发布

1. 首次部署时创建独立 D1 并执行一次 `schema.sql`。后续发布保留已有表和数据。
2. 运行 `node cloudflare/resume/build.mjs`，将标准输出按 UTF-8 保存为单文件 ES 模块。在 Cloudflare Workers 单独发布此模块，同时绑定 D1 为 `DB` 和 Worker Secret 为 `ADMIN_HASH`。构建仅包含页面、脚本、样式、插图和线上请求处理代码。
3. 管理密码使用密码学随机生成的 32 位十六进制字符串。`ADMIN_HASH` 是对该密码文本计算 SHA-256 所得的小写十六进制摘要。更换密码时更新该 Secret，后续发布保留此绑定。不要提交密码、摘要或任何简历。
4. 为独立 Worker 启用 workers.dev。检查首页、管理页和未登录访问 `/api/list` 的状态分别为 200、200、401。无需构建或重新部署商城。

实现参考了 [Cloudflare D1 参数化查询](https://developers.cloudflare.com/d1/worker-api/prepared-statements/) 与 [MDN 表单自动填充](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete)。

## Pages 入口

求职者使用 https://jianli-928.pages.dev/ ，招聘方使用 https://jianli-928.pages.dev/admin 。将 `pages-entry.mjs` 作为 [Pages 高级模式](https://developers.cloudflare.com/pages/functions/advanced-mode/) 的 `_worker.js` 部署，在生产环境添加 [服务绑定](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings) `RESUME` 指向 `resume` Worker。转发时保留请求原始域名以通过同源检查。两个入口共用一份数据和管理密码。浏览器草稿仅在原标签页和原域名下可用。

直连验收时分别用 `curl --noproxy "*" -4` 和 `curl --noproxy "*" -6` 检查可用网络下的页面，再使用不经过代理的浏览器验证提交、收件和管理操作。
