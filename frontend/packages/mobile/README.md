# 校园集市 UniApp 学生端

Vue 3 + DCloud UniApp，使用同一份源码编译 H5 与微信小程序。旧 React 学生端保留在 `../portal`，本包不依赖其页面实现。

## 开发与构建

在 `frontend` 目录安装统一依赖后运行：

```powershell
pnpm --filter @campus/mobile dev:h5
pnpm --filter @campus/mobile build:h5
pnpm --filter @campus/mobile build:mp-weixin
```

H5 开发端口为 `8220`，`/api` 代理到 Spring Boot `127.0.0.1:8200`。上传图片 `/uploads/...` 会通过 `/api/uploads/...` 加载。默认小程序本地 API 地址为 `http://127.0.0.1:8200/api`，仅供本机开发工具联调。

部署小程序前必须在 `src/manifest.json` 填入实际微信 AppID，配置真实 HTTPS API 域名与微信合法域名，并通过 `VITE_API_BASE_URL` 指向该域名。空 AppID 不影响编译检查，但不能代表真机授权、域名校验和发布已完成。

依赖版本按 DCloud 官方 Vue 3 Vite 模板固定：UniApp `3.0.0-5020620260917001`、Vue `3.4.21`、Vite `5.2.8`。

## 页面与真实接口

- 首页：分类、关键词、价格区间与价格排序，只请求在售商品。
- 登录注册：邮箱策略读取真实能力接口，默认支持 QQ、163、Gmail 等有效邮箱；图形验证码、邮件验证码与注册连接真实接口，发送结果显示在按钮旁。网络层统一处理错误、Token 刷新和退出。
- 发布：相册选图、真实上传、图文描述、分类与价格，进入平台审核。
- 商品详情：图片、卖家信用、收藏、联系卖家；分别提供线下预约和线上购买。
- 线下预约：卖家接受、双方交付确认、取消协商、互评、案件、证据受理与申诉。
- 线上订单：收件信息、支付宝跳转、卖家发货、买家确认收货、评价、完成后的退款与售后。
- 线上纠纷：提交案件、上传图片凭证、证据评估结果、申请仲裁、裁决后申诉。
- 信用：真实分数、加减分流水、线上与线下观察期；交易完成、评价窗口、信用入账分别展示。
- 消息：真实会话与消息，发送文字和图片；页面可见期间每 15 秒同步。

所有业务页面请求后端数据；没有演示商品、伪造支付成功或客户端加分。线下商品价格只是约定金额，不触发平台收款。线上购买默认快递，面交通过预约流程完成。

支付宝表单只接受 HTTPS 支付宝正式域和项目配置的官方沙箱网关，重建隐藏字段后提交，不直接执行接口返回的脚本。付款是否成功以服务端返回的订单状态为准。支付宝沙箱商户信息与公网回调未配置时，不能完成真实支付验收。微信小程序中的支付宝付款需要转到 H5 浏览器，不能当作微信原生支付。

## 验证

```powershell
cd packages/mobile
node --test tests/transaction.test.mjs
```

交易展示规则测试覆盖双方确认但争议未结、信用观察期、评价权限与期限、重复确认收货、支付宝域名边界。H5 和微信小程序分别执行 DCloud 正式编译。浏览器点击、微信真机、真实沙箱付款需要另外验收，构建通过不代表这些环节已通过。

官方依据：[UniApp CLI](https://uniapp.dcloud.net.cn/quickstart-cli)、[官方 Vue 3 模板](https://github.com/dcloudio/uni-preset-vue/tree/vite)、[Vite 配置](https://uniapp.dcloud.io/collocation/vite-config.html)。

## 图标与底部导航

学生端按需使用官方 `@dcloudio/uni-ui@1.5.12` 的 `uni-icons`，通过 easycom 引入；`sass@1.77.8` 用于编译其组件样式。底部导航保留 UniApp 原生 `tabBar` 和 `switchTab`，五项均配置本地 PNG 普通态与选中态；H5 使用 64px 导航高度、12px 标签和 26px 图标，发布入口适度突出。H5 底部安全区与页面占位继续由 UniApp 维护，小程序保持原生导航布局。

图标由同套 uni-icons 字库导出，资源、来源说明和 Apache-2.0 许可位于 `src/static/tabbar/`，运行时不请求第三方图标服务。“我的”页面的头像占位、预约、订单、信用、售后、纠纷及消息入口直接使用 Vue 图标组件。

需要重新导出时，在项目根目录运行 `python scripts/render-uni-tab-icons.py <临时输出目录>`（需 Pillow），检查输出后原子替换 `src/static/tabbar/` 中对应文件。普通构建直接使用已提交的 PNG，无需 Python。

官方依据：[uni-icons](https://uniapp.dcloud.net.cn/component/uniui/uni-icons.html)、[tabBar 配置](https://uniapp.dcloud.net.cn/collocation/pages.html#tabbar)。
