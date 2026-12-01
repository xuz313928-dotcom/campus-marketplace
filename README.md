# 融合信用评价与交易风险识别的校园闲置物品交易平台设计与实现

## 代码与部署入口

- `backend/`：Spring Boot 后端；本地 MySQL 与启动步骤见 [部署说明](docs/MYSQL_UNIAPP_DEPLOYMENT.md)。
- `frontend/packages/mobile/`：UniApp 用户端，支持网页 H5 与手机端。
- `frontend/packages/admin-vue/`：Vue 3 / Element Plus 管理后台。
- `cloudflare/`：当前线上 Worker、D1 数据结构、三端构建及部署脚本，详见 [云端说明](cloudflare/README.md)。
- `services/knowledge-runtime/`：本地知识检索与图片检索服务。

首次运行请复制 `.env.example` 为本地 `backend/.env`，按部署说明填写数据库、JWT、加密及实际使用的外部服务配置。模板中的凭证字段留空；本地 `.env`、运行数据、上传文件、模型下载和构建输出不纳入代码仓库。


## 2026-10-22：后台自助AI接入

管理端“算法与助手 → AI模型接入与规则”已新增Element Plus配置表单，支持保存草稿、真实测试、启用、停用；启用后学生端下一次请求读取最新配置，无需重启。服务商完整API地址、准确模型ID、密钥由管理员直接填写，不必发到聊天。

草稿与启用配置分离；只有当前草稿最近30分钟内的真实测试通过才可启用。空密钥保留已存值，新密钥AES-GCM加密存MySQL、独立主密钥留在服务端。版本冲突不会覆盖配置，账号切换清空密钥输入；学生不能访问管理配置，审计只记动作和结果。兼容公网HTTPS/Bearer的Chat Completions协议，可按实际服务商能力关闭JSON输出参数。

本轮43项后端定向测试、44项后台和80项学生端测试通过；后台/H5/微信小程序构建及后端打包通过。24项真实MySQL/API检查与5项真实进程重启保留检查通过，未改交易记录、标签、业务时钟或观察期。五个本地服务保持运行，自动启动任务保持PAUSED。

当前没有真实服务商密钥，助手继续FIXED_GUIDANCE，未在主库保存假密钥或“测试通过”。浏览器权限阻断仍未恢复，未将接口验证冒充页面点击验收；真实模型调用、模型效果、支付宝渠道和微信真机尚待对应条件。

配置与备份步骤见[部署说明](docs/MYSQL_UNIAPP_DEPLOYMENT.md)。本轮证据：[实施报告](<C:/Users/徐正义/.agents/artifacts/campus-admin-ai-config-20261022/implementation-report.json>)、[真实API](<C:/Users/徐正义/.agents/artifacts/campus-admin-ai-config-20261022/admin-ai-api-report.json>)、[重启保留](<C:/Users/徐正义/.agents/artifacts/campus-admin-ai-config-20261022/restart-persistence-report.json>)。

## 2026-10-22：新版需求逐项核对与页面补齐

当前申报表文件的课题名称已更新为《融合信用评价与交易风险识别的校园闲置物品交易平台设计与实现》。现文包含学生交易、后台管理、信用评价、交易风险识别和AI助手五项功能；下文较早的算法参数描述承接此前已确认实现，不能当作当前申报表逐字内容。本节优先于以下历史记录。

- 学生信用页增加参数校准说明与真实计算时间，商品详情显示精确信用分及证据不足提示；后台信用页补齐当前衰减分数、r/f/N、半衰期与计算时间，注明旧流水是当时的记账快照。没有评价样本或未采集响应耗时时保持缺失，不伪装成0%好评或0分钟。
- 风险卡片可展开查看实际特征、分子分母与历史价格样本。后台使用 Element Plus 标签页区分风险快照、模型验证、AI配置与知识库；已复核记录仍可查看证据，但不能覆盖实验标签。真实样本不足时只显示规则核验，不生成孤立森林分数或效果报告。
- 助手读取真实后端配置状态，明确区分“未启用/缺配置”“配置齐全、调用时核验”“本次模型返回有效依据”；状态接口不返回密钥或端点。本人交易回答补齐实际信用结算状态与观察期截止时间。知识库覆盖商品发布与违规巡查、商品搜索、线上支付、平台沟通共10项规则；固定指引同样按相关规则作答。
- 修复学生端正常刷新令牌丢弃助手/风险结果、切换账号保留旧提问/交易上下文，以及前端超时早于后端降级响应的问题。后台导出、复核和训练保留会话保护、失败提示与真实空态。
- 本轮定向后端68项、学生端79项、后台34项通过，后端打包及H5/微信小程序/后台构建通过；[本轮真实API记录](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-audit-20261022/audit-api-report.json>)通过25项检查。业务记录未新增、独立标签未生成、观察期未绕过；后台已手动加载更新，自动启动仍关闭。

仍需外部条件：可用的真实模型服务配置、足够独立标注数据与到期履约结果；浏览器页面点击和微信真机尚未完成，不以构建或API结果代替。当前助手为固定指引、风险为仅规则。

详情：[本轮逐项核对报告](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-audit-20261022/audit-implementation-report.json>)。AI配置见[部署说明](docs/MYSQL_UNIAPP_DEPLOYMENT.md)（README入口见 docs/MYSQL_UNIAPP_DEPLOYMENT.md）及 backend/algorithm.example.properties。

## 2026-10-22：按算法强化版申报表更新

当前课题名称为“基于Spring Boot的校园信用评价与交易风险识别及AI助手系统”，需求来源为[新版申报表](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-proposal-20261022/课题申报表_算法强化版_20261022.docx>)。商品发布后直接在售，后台通过“商品管理”巡查，核实违规后可下架商品并警告或封禁发布者；符合条件的商品可重新上架。保留线上订单和线下预约主流程，技术栈继续使用 Java 21 / Spring Boot / MySQL、UniApp / Vue 3 与 Vue 3 / Element Plus。

- 信用使用 Beta(1,1) 先验与时间衰减：C=100×(1+r)/(2+r+f)，N=r+f。无证据为50分并显示证据不足；正履约证据等待7天且无未决事项，同一对手按成交自然月仅首笔有效交易计入，线上线下共用；责任违约经裁决记负证据，申诉改判后重算。星级独立，历史旧版流水保留规则版本。
- 商品详情新增真实风险核验，读取30天取消率、责任违约率、交易集中度、24小时订单数、同类同成色历史价格偏离、信用概率和证据量，明确缺失项。后台新增“算法与助手”，支持快照、独立人工标签、训练、知识库与脱敏导出。数据不足时只运行规则，不生成异常分或训练效果。
- 学生端“我的”、商品、订单、预约和信用页接入交易助手。助手检索平台规则、读取授权范围内的脱敏数据并附引用；模型只能选择经校验的依据与建议，不能生成裁决或执行扣分、退款。模型配置见 backend/algorithm.env.example；未配置时页面明确显示固定指引。
- 独立实验工具比较固定分、无衰减贝叶斯、30/60/90日衰减，以及规则、孤立森林和融合；助手比较需要独立人工复核的配对回答。按时间划分训练/验证/测试，缺少真实标签或预测记录时返回不可评估，场景测试结果不得作为真实业务效果。
- 当前半衰期60日和规则阈值均为待验证候选；独立复核标签为0，运行模式为 RULE_ONLY，助手为 FIXED_GUIDANCE，未调用外部模型。不能宣称参数最优、模型效果达标或真实大模型联调完成。

本轮定向后端63项（含独立MySQL事务2项）、学生端73项、后台28项及实验脚本7项通过；H5、微信小程序、管理端构建及后端打包通过；[18项真实 API 检查](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-implementation-20261022/algorithm-api-report.json>)通过。浏览器访问策略仍阻止自动页面验收，未以 API 或构建结果代替点击验收。真实支付宝仍按用户要求暂缓。自动恢复任务保持关闭，现有本地服务由本轮手动加载更新。

记录：[本轮实施与验证报告](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-implementation-20261022/algorithm-implementation-report.json>)；[真实数据实验可用性报告](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-implementation-20261022/real-data-experiment-report.json>)。

## 当前版本：按申报表对齐 MySQL / UniApp / Vue 3

当前实现使用 Java 21 / Spring Boot 3 + MySQL，学生端为真正的 UniApp / Vue 3（H5 与微信小程序构建），管理端为 Vue 3 / Element Plus。原 React / PostgreSQL 代码保留供历史参考。

| 服务 | 本地入口 / 目录 |
| --- | --- |
| UniApp 学生端 | http://localhost:8220/ · `frontend/packages/mobile` |
| 电脑网页端 | http://localhost:8240/ · `frontend/packages/mobile/src/web` |
| Vue 管理端 | http://localhost:8210/ · `frontend/packages/admin-vue` |
| Spring Boot API | http://localhost:8200/api · `backend` |
| MySQL / Redis | `127.0.0.1:3307/campus_marketplace` / `127.0.0.1:6379`（Redis DB 2） |

先读[本地部署说明](docs/MYSQL_UNIAPP_DEPLOYMENT.md)与[演示验收手册](docs/DEMO_GUIDE.md)，需求覆盖情况见[需求验收矩阵](docs/REQUIREMENTS_ACCEPTANCE.md)。MySQL 初始化/启动完成后，后端、学生端、管理端分别在三个终端运行；当前没有统一启动全部服务的脚本。

线下预约和线上订单完成后进入默认 7 天信用观察期，双方评价窗口同为 7 天但独立计算；完成后售后窗口默认 30 天。星级评价不直接改变信用分。用户已要求接入支付宝沙箱，真实 SDK 主动查单与订单返回流程已补齐；沙箱配置加载冲突已修复，运行接口已通过真实 SDK 查单；本地已启用无需公网回调的主动查单模式、固定付款期限和取消前渠道核对，真实付款成功/退款仍待收银台验收；浏览器自动验收仍受访问策略阻止，小程序编译通过也不代表真机验收。`dev,mysql` 启动配置仅用于本地开发与演示。

在 `frontend` 目录中，`pnpm dev` / `pnpm dev:portal` 默认启动新UniApp H5，`pnpm dev:admin` 启动新Vue管理端，`pnpm build` 构建两个新端；旧React入口保留为 `:legacy` 后缀。后端默认profile为 `dev,mysql`。此前已通过125项定向后端测试、20项真实MySQL应用API场景及H5/微信小程序/Vue管理端构建；学生端界面更新后的前端测试与构建结果见下方2026-10-20记录。API覆盖线下交易、商品、管理读取/权限与图片访问；浏览器、微信真机未验，线上真实支付/发货收货/退款渠道由用户暂缓。[最终20项API报告](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/mysql-api-1019225916e45/run-20261019-231445904-report.json>)为20/20场景通过，133条累计请求包含修前失败，非全部成功请求。

## 2026-10-20 学生端界面更新

学生端已使用 uni-ui 统一首页、发布、登录、消息、聊天、商品、预约、订单、售后、纠纷和信用页面的组件与交互。重点修正卖家 ID 读取、预约双方确认提示、重复操作保护、评价/退款/物流字段限制、争议状态操作限制，以及信用未知值与观察期展示。本轮 26 项前端测试、H5 和微信小程序构建通过；浏览器页面点击与实际布局仍受客户端访问异常影响，尚未完成实测。详见[开发进度](docs/DEVELOPMENT_PROGRESS.md)。


### 网站品牌与首页轮播（2026-11-10）

- 管理后台 → 用户与运营 → **品牌与宣传**：分别维护网站名称、Logo 和浏览器标签图标；上传后点击“保存品牌”才发布。
- **首页宣传轮播**：新增、编辑、排序、启停和定时上线；支持 JPG / PNG / WebP / GIF 与 MP4（最大 50MB），图片视频共用一张封面。可以选择海报自带文字、白字覆盖或黑字覆盖；跳转使用已注册的站内路径。
- 网页端与 H5 从 `/api/site/presentation` 读取同一份 MySQL 配置，管理员写入 `/api/admin/presentation` 系列接口。首页轮播默认每 5 秒自动切换，支持指示条、键盘左右键、手机左右滑动；鼠标悬停、点击指示条后继续自动轮播；键盘聚焦或切到后台时暂停，视频失败回退封面。
- 内置 Logo 和两张宣传海报是本项目自有 SVG 资产，不含虚构销量、信用或用户评价；可在后台替换。视频功能可用项目已有的 [MDN Flower 素材](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video)，它是宣传素材，不作为学生发布记录或交易数据。
- 本地 MySQL 使用当前 `ddl-auto=update` 增加 `t_site_branding` 及轮播媒体字段，保留已有数据。首次宣传内容已写入本地数据库；其他部署环境需在后台新增轮播，不会自动伪造营销记录。

### 分类与首页轮播

后台 **用户与运营 → 分类管理** 可维护分类名称、图片、上级分类、顺序和展示状态。分类图片支持上传或填写地址，前台每次进入集市刷新分类，网页端完整展开启用的分类（含父级与子级），空间不足时换行。发布表单仍只选择末级分类。当前本地已配置 10 个分类，原商品归类不变。

首页已在后台配置 5 张图片宣传，可继续在 **品牌与宣传 → 全站宣传 → 首页轮播** 增减、排序、启停和修改跳转。新添宣传使用项目现有商品照片，没有新增或伪造商品、交易记录。

### 全站宣传管理（2026-11-11）

进入后台 **用户与运营 → 品牌与宣传 → 全站宣传**，分别维护首页轮播、登录页、访客消息页和社区横幅。标题支持换行，可编辑短标、说明、按钮与站内跳转，上传图片 / MP4，设置顺序、启停及展示时间。非首页位置按顺序显示第一条生效内容；全部停用后前台收起该宣传区域。

- 网页首页可选图文分栏，并单独上传网页图片；H5 保留原海报配置。宣传素材不再固定在 CSS 或组件文案中。
- 关闭动效时显示静态封面并停止首页自动轮播。系统减少动画偏好保持有效；允许动效时访客可以播放或暂停。桌面独立 Vue 壳通过视频组件公开根节点控制 H5 媒体，首页 UniApp 页内轮播使用 [VideoContext](https://uniapp.dcloud.net.cn/api/media/video-context.html)。
- 复用 `t_banner`，增加 `placement`、`motion_enabled`、`desktop_editorial`、`desktop_image_url` 字段。旧记录默认归首页；升级 SQL 为 `V20261111__campaign_placements.sql`。本地 MySQL 使用已有 `ddl-auto=update` 更新结构，当前原宣传已从后台保存进数据库。新部署可导入该数据库，或在后台新建各位置宣传；不自动创建用户、交易或营销统计。
- 自有宣传图片原稿保留在 `src/web/assets/campus-campaign.png`；发布素材由 `/api/site/assets/campus-campaign.png` 提供，可随时在后台更换。联调上传使用项目原有的 MDN CC0 Flower 视频，仅用于验证素材上传与播放，已恢复原宣传画面。

### 电脑网页端（2026-11-10）

新增 Vue 3 / Element Plus 电脑网页入口，使用独立端口和构建目录，复用当前 UniApp 页面、登录会话请求封装和 Spring Boot API。商品、发布、社区、消息、预约、订单、评价、信用和客服使用现有业务数据；不是启用历史 React portal，也不在 iframe 中嵌入手机页面。网页端与 H5 域名/端口不同，因此首次访问需要独立登录。

- 启动：项目根目录执行 `powershell -File scripts/run-campus-frontend.ps1 -App web`，或在 `frontend` 执行 `pnpm dev:web`。
- 构建：在 `frontend` 执行 `pnpm build:web`。产物目录为 `frontend/packages/mobile/dist/build/web`。
- 部署：将网页产物交给静态服务器；同域 `/api/` 反向代理到 Spring Boot `8200`，保留 `/api/uploads/` 图片与视频路径。使用 Hash 路由，不依赖额外服务端业务路由。
- 1024px 起使用顶部导航、Element Plus 搜索/账号菜单、横向图片分类、五列商品网格（1024–1199px 为四列）与双栏详情；较窄窗口使用原触屏布局。
- 网页视觉参考：[得物官网](https://www.dewu.com/)、用户提供的得物购物截图与[闲鱼网页版](https://www.goofish.com/)。采用图片分类与商品优先的信息密度；桌面网站统一使用暖白、炭黑和橄榄灰的编辑式视觉，参考 [Vestiaire Collective](https://www.vestiairecollective.com/) 的二手商品目录层级。不复制品牌标识、营销承诺或交易统计。
- 微信小程序、移动 H5 仍分别通过 `build:mp-weixin`、`build:h5` 构建。网页环境变量只由网页启动器传入，不写入其他端的环境文件。
- 网页内页采用独立桌面布局：社区为单列论坛与创作侧栏，个人工作台提供交易、收藏、信用和资料导航；订单横向展示商品与处理操作，信用页分开展示分数与流水，图文/视频发布区分媒体与正文。侧栏沿用现有路由、登录权限和接口。
- 同页买卖身份、订单状态、社区模式及私信/预约分栏会同步网址和导航状态；浏览器刷新保留这些已选条件。手机布局仍使用原断点，不显示桌面侧栏。


登录和访客消息页使用专用校园好物宣传画面，社区采用同系列横幅。素材位于 `frontend/packages/mobile/src/web/assets/campus-campaign.png`，通过内置 image_gen 生成，仅用于品牌宣传，不写入商品、会话或评价数据。制作提示词：

> Use case: ads-marketing. Create one high-resolution photographic website campaign background for a Chinese campus secondhand marketplace, NOT a UI mockup. Landscape 3:2 composition, no text, no letters, no logos, no watermarks, no price tags. Strong art-directed editorial still life: realistic silver over-ear headphones, a compact mirrorless camera, one white canvas sneaker with dark sole, orange basketball, two used cream books and a natural canvas tote. These are everyday campus possessions being passed on, not luxury retail. Several sculptural mint-green and deep-petrol painted blocks/pedestals arranged diagonally; objects naturally resting on them with believable contact shadows. Saturated mint/seafoam green backdrop, very dark teal details and small orange accents, crisp hard studio daylight, tactile fabric, textured rubber, brushed metal, subtle wear. Sophisticated sports/ecommerce campaign photography with a bold wide-angle crop and clean negative space in the upper left for website HTML text. Product objects dominate center-right and lower half, sneaker and basketball partially cropped at right edge. Dynamic diagonal composition, not a centered row of floating items, not an isometric illustration, not 3D-looking plastic, no gradients, no abstract bubbles. This is brand advertising artwork only, not a user-posted product photo. Prioritize a visually striking, expensive photographic result.

桌面统一主题位于 `src/web/theme.css`，集中管理色彩、字体、按钮、表单与导航状态；首页内置宣传、登录、消息和社区使用同系列摄影画面。选用“网页首页版式”的宣传采用桌面图文分栏，其他图片、视频及真实商品图片保持原样；主题限制在 1024px 以上，不覆盖手机端。

首页不再显示黑色翻页控制条；系统启用减少动画时关闭过渡、缩放和视频自动播放，保留每 5 秒静态换图。其他宣传位置保留播放与暂停。网页 Tab 页切换依照 [UniApp 路由说明](https://uniapp.dcloud.net.cn/api/router.html) 使用无参数 switchTab，再同步公开分栏条件，避免 navigateTo / redirectTo 打开 Tab 页失败。

组件与构建依据：[Element Plus Input](https://element-plus.org/en-US/component/input.html)、[UniApp Vite 配置](https://uniapp.dcloud.net.cn/collocation/vite-config.html)。

## 以下为历史 React / PostgreSQL 版本资料

以下原始内容保留用于追溯，其中旧技术栈、启动命令、支付渠道、高可用及覆盖率等描述不作为当前版本已完成或已验收的声明。新版本启动、规则与验证范围以上述文档为准。

---

# 校园轻享集市系统（Campus Lite Marketplace）

> **企业级校园二手交易与社区互动平台** - 基于 Java 21 + Spring Boot 3 + React 18 构建的全栈解决方案

## 🎯 项目定位

一体化校园交易与社区平台，涵盖商品交易、订单支付、即时通讯、论坛社区、运营管理等完整业务链路，支持生产环境高可用部署。

## 🌟 核心能力

### 业务功能
- **用户体系** - JWT + RBAC 权限控制、注册登录、黑白名单、风控系统
- **商品交易** - 发布/搜索/推荐、订单管理、物流跟踪、评价系统
- **支付能力** - 支付宝/微信支付集成、统一支付门面、异步回调、退款管理
- **社区互动** - 论坛帖子、话题讨论、点赞收藏、WebSocket 实时消息
- **运营管理** - 统计看板、任务调度、举报申诉、隐私合规

### 技术特性
- **高性能** - Redis 缓存、Redisson 分布式锁、连接池优化
- **高可用** - Docker 集群部署、Nginx 负载均衡、Redis Sentinel
- **可观测** - Prometheus + Grafana 监控、Logback 日志、健康检查
- **工程化** - TDD 测试、CI/CD、代码覆盖率 85%+、依赖安全扫描

## 🧱 技术架构

### 后端技术栈
```
Java 21 + Spring Boot 3.2.12
├── 核心框架：Spring Web、Spring Security、Spring Data JPA
├── 数据存储：PostgreSQL 16、Redis 7.x
├── 缓存/分布式：Redisson、Spring Cache
├── 通信协议：WebSocket、REST API、OpenAPI 3.0
├── 工具库：Lombok、MapStruct、Flyway、JWT
└── 测试框架：JUnit 5、Mockito、Testcontainers
```

### 前端技术栈
```
React 18 + TypeScript + Vite（Monorepo）
├── 架构模式：pnpm Workspace + 三包分层
│   ├── shared：公共组件、API 客户端、类型定义、工具函数
│   ├── portal：用户端（Tailwind CSS + React Query + Zustand）
│   └── admin：管理端（Ant Design + React Query + Zustand）
├── 状态管理：Zustand（轻量）+ React Query（服务端状态）
├── 样式方案：Tailwind CSS（用户端）+ Ant Design（管理端）
└── 构建工具：Vite 5.x + TypeScript 5.4+
```

### 基础设施
- **容器化**：Docker 24+ / Docker Compose 2.20+
- **反向代理**：Nginx（负载均衡 + SSL）
- **监控告警**：Prometheus + Grafana
- **数据库**：PostgreSQL 16（主库）+ Redis 7.x（缓存/会话）

## 📁 项目结构

```
campus-lite-marketplace/
├── backend/                           # 后端服务（Spring Boot 单体）
│   ├── src/main/java/.../marketplace/
│   │   ├── common/                   # 公共层：配置、DTO、异常、工具、切面
│   │   ├── controller/               # REST API 控制器
│   │   ├── service/                  # 业务服务层（接口 + 实现）
│   │   ├── repository/               # JPA 数据访问层
│   │   ├── entity/                   # JPA 实体类
│   │   ├── websocket/                # WebSocket 实时通信
│   │   ├── scheduler/                # 定时任务调度
│   │   └── logistics/                # 物流系统集成
│   ├── src/main/resources/
│   │   ├── application*.yml          # 应用配置（多环境）
│   │   ├── db/migration/             # Flyway 数据库迁移
│   │   └── logback-spring.xml        # 日志配置
│   └── pom.xml                       # Maven 依赖管理
│
├── frontend/                          # 前端 Monorepo（pnpm workspace）
│   ├── packages/
│   │   ├── shared/                   # 公共层
│   │   │   ├── src/api/             # OpenAPI 自动生成的 API 客户端
│   │   │   ├── src/components/      # 公共 UI 组件
│   │   │   ├── src/hooks/           # 自定义 React Hooks
│   │   │   └── src/utils/           # 工具函数、类型定义
│   │   ├── portal/                   # 用户端（Tailwind CSS）
│   │   │   ├── src/pages/           # 页面组件
│   │   │   ├── src/components/      # 业务组件
│   │   │   └── src/stores/          # Zustand 状态管理
│   │   └── admin/                    # 管理端（Ant Design）
│   │       ├── src/pages/           # 后台管理页面
│   │       └── src/services/        # 业务服务层
│   ├── pnpm-workspace.yaml           # Workspace 配置
│   └── package.json                  # 根 package（统一脚本）
│
├── docker/                            # Docker 部署配置
│   ├── docker-compose.dev.yml        # 开发环境（PostgreSQL/Redis/Mailhog）
│   ├── docker-compose.prod.min.yml   # 生产最小配置
│   ├── docker-compose.prod.ha.yml    # 生产高可用集群
│   ├── nginx/                        # Nginx 配置
│   ├── prometheus/                   # Prometheus 监控配置
│   └── grafana/                      # Grafana 仪表板
│
├── docs/                              # 项目文档
│   ├── 生产环境部署指南.md              # Docker 部署手册
│   ├── 安全扫描使用指南.md              # OWASP 依赖扫描
│   ├── 支付宝沙箱配置指南.md            # 支付宝集成说明
│   └── integration/                 # 集成测试文档
│
├── scripts/                           # 工具脚本
│   ├── generate-openapi.js           # OpenAPI 客户端生成
│   └── generate-ppt.mjs              # PPT 生成工具
│
├── .env.example                       # 环境变量模板
└── README.md                          # 项目主文档
```

## ⚙️ 环境要求

### 开发环境
| 组件 | 版本 | 必选 | 说明 |
|------|------|------|------|
| JDK | 21+ | ✅ | 后端编译运行（推荐 Temurin/Oracle OpenJDK） |
| Maven | 3.8+ | ✅ | 后端依赖管理与构建 |
| Node.js | 18+ | ✅ | 前端开发环境 |
| pnpm | 8+ | ✅ | 前端 Monorepo 包管理器 |
| PostgreSQL | 16 | ✅ | 主数据库（本地安装或 Docker） |
| Redis | 7 | ✅ | 缓存与会话（本地安装或 Docker） |
| Docker | 24+ | 🔧 | 可选，用于容器化部署 |
| Docker Compose | 2.20+ | 🔧 | 可选，多容器编排 |

### 生产环境
- **最小配置**：2 核 CPU / 4GB 内存 / 40GB 磁盘
- **推荐配置**：4 核 CPU / 8GB 内存 / 100GB SSD
- **高可用集群**：详见 `docs/生产环境部署指南.md`

## 🚀 快速开始

### 方式一：Docker Compose 一键启动（推荐）

```bash
# 1. 克隆项目
git clone https://github.com/BaSui01/campus-lite-marketplace.git
cd campus-lite-marketplace

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env 文件，配置数据库密码、JWT密钥等

# 3. 启动开发环境（PostgreSQL + Redis + Mailhog）
docker compose -f docker/docker-compose.dev.yml up -d

# 4. 启动后端（首次运行会自动初始化数据库）
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=dev

# 5. 启动前端（新终端）
cd frontend
pnpm install
pnpm run dev:portal    # 用户端：http://localhost:8220
pnpm run dev:admin     # 管理端：http://localhost:8221
```

### 方式二：本地环境开发

**前置条件**：已安装 PostgreSQL 16 和 Redis 7

```bash
# 1. 克隆项目
git clone https://github.com/BaSui01/campus-lite-marketplace.git
cd campus-lite-marketplace

# 2. 配置环境变量
cp .env.example .env
# 修改 DB_HOST、REDIS_HOST 等配置为本地地址

# 3. 启动后端
cd backend
mvn clean package -DskipTests
java -jar target/marketplace-1.0.0-SNAPSHOT.jar --spring.profiles.active=dev

# 4. 启动前端
cd frontend
pnpm install
pnpm run dev:portal    # 用户端
pnpm run dev:admin     # 管理端
```

### 访问地址
- **后端 API**：http://localhost:8080/api
- **健康检查**：http://localhost:8080/api/actuator/health
- **用户端前端**：http://localhost:8220
- **管理端前端**：http://localhost:8221
- **API 文档**：http://localhost:8080/swagger-ui.html

## 🔐 核心配置说明

### 环境变量（.env 文件）

| 配置项 | 说明 | 示例值 |
|--------|------|--------|
| **数据库配置** |
| `DB_HOST` | PostgreSQL 主机地址 | `localhost` / `postgres` |
| `DB_PORT` | PostgreSQL 端口 | `5432` |
| `DB_NAME` | 数据库名称 | `campus_marketplace` |
| `DB_USERNAME` | 数据库用户名 | `campus_user` |
| `DB_PASSWORD` | 数据库密码 | `your_password` |
| **Redis 配置** |
| `REDIS_HOST` | Redis 主机地址 | `localhost` / `redis` |
| `REDIS_PORT` | Redis 端口 | `6379` |
| `REDIS_PASSWORD` | Redis 密码 | `your_redis_password` |
| **JWT 配置** |
| `JWT_SECRET` | JWT 签名密钥 | 强随机字符串（至少 32 字符） |
| `JWT_EXPIRE_HOURS` | Token 有效期（小时） | `24` |
| **支付配置** |
| `ALIPAY_*` | 支付宝配置 | 详见 `docs/支付宝沙箱配置指南.md` |
| `WECHAT_*` | 微信支付配置（V3） | 商户号、证书路径等 |

**⚠️ 生产环境安全提示**：
- 使用强随机密钥生成工具：`openssl rand -base64 32`
- 定期轮换 JWT_SECRET
- 数据库密码至少 16 字符，包含大小写字母、数字、特殊字符

## 🧪 测试与质量保证

### 后端测试

```bash
# 单元测试
cd backend
mvn test

# 完整测试（含集成测试）
mvn verify

# 生成覆盖率报告
mvn clean verify
# 报告位置：target/site/jacoco/index.html
```

**测试指标**：
- ✅ 代码覆盖率：≥85%（Jacoco）
- ✅ 静态代码分析：SpotBugs
- ✅ 依赖安全扫描：OWASP Dependency-Check
- ✅ 集成测试：Testcontainers（自动管理 Docker 容器）

### 前端测试

```bash
cd frontend
pnpm run lint         # ESLint 代码检查
pnpm run type-check   # TypeScript 类型检查
pnpm run format:check # Prettier 格式检查
```

## 🐳 生产部署

### Docker Compose 部署（推荐）

```bash
# 最小配置（单节点）
docker compose -f docker/docker-compose.prod.min.yml up -d

# 高可用集群（Redis Sentinel + Nginx + 监控）
docker compose -f docker/docker-compose.prod.ha.yml up -d
```

**部署架构选择**：
- **开发环境**：`docker-compose.dev.yml` - PostgreSQL + Redis + Mailhog
- **单机部署**：`docker-compose.prod.min.yml` - 适合个人或小团队
- **高可用集群**：`docker-compose.prod.ha.yml` - 生产环境推荐

详细部署步骤、监控配置、备份策略请参考 **[生产环境部署指南](docs/生产环境部署指南.md)**

## 📚 项目文档

### 核心文档
- **[后端开发指南](backend/README.md)** - 后端架构、编码规范、测试流程
- **[前端开发指南](frontend/README.md)** - Monorepo 架构、组件开发、状态管理
- **[生产环境部署指南](docs/生产环境部署指南.md)** - Docker 部署、监控、备份
- **[支付宝沙箱配置指南](docs/支付宝沙箱配置指南.md)** - 支付宝集成与调试

### 技术文档
- **[安全扫描使用指南](docs/安全扫描使用指南.md)** - OWASP 依赖扫描、CI/CD 集成
- **[API 接口文档](docs/api接口.md)** - RESTful API 接口说明

## 🤝 开发规范

### Git 提交规范
```
feat: 新增功能
fix: 修复 Bug
docs: 文档更新
style: 代码格式调整
refactor: 代码重构
test: 测试相关
chore: 构建/工具链相关
perf: 性能优化
```

### 分支管理
- `dev` - 开发主分支（默认）
- `feature/*` - 功能开发分支
- `fix/*` - Bug 修复分支
- `release/*` - 发布分支

### 提交流程
1. Fork 项目并创建功能分支
2. 编写代码并确保测试通过（`mvn verify`）
3. 遵循提交规范提交代码
4. 发起 Pull Request 到 `dev` 分支

## 📄 许可证

本项目采用 [MIT License](LICENSE) 开源协议，保留原作者 BaSui 署名。

第三方依赖与素材遵循各自许可证；相关声明见 [云端依赖与素材](cloudflare/THIRD_PARTY.md)、[知识检索服务](services/knowledge-runtime/THIRD_PARTY.md) 及对应资源目录中的许可文件。

---

**作者**: BaSui 😎  
**版本**: v1.0.0  
**最后更新**: 2025-11-12
