# MySQL / UniApp 本地部署说明

## 后台自助接入AI模型（2026-10-22）

管理端打开“算法与助手 → AI模型接入与规则”。使用 Element Plus 表单填写服务商备注、完整API地址、准确模型ID和API密钥，按“保存草稿 → 测试连接 → 启用到交易助手”操作。测试请求是真实服务商调用，只有当前草稿在30分钟内通过结构与引用校验后才能启用。修改草稿不影响当前模型；启用、停用无需重启后端。学生端下一次请求读取最新启用配置，模型异常时回退固定指引。

接口要求：公网HTTPS完整Chat Completions地址、默认443端口、Authorization: Bearer鉴权、messages与max_tokens字段；地址不能包含账号信息、查询参数或片段，不支持内网、回环和重定向。服务商不支持response_format时，可取消“接口支持JSON输出模式”；返回内容仍必须通过JSON、规则引用和建议代码校验。需要其他认证头、签名或协议的服务不能只替换域名直接接入。

密钥留空表示保留已存密钥，填写新值替换草稿密钥。新密钥使用AES-256-GCM加密存入MySQL，接口仅返回keyPresent，不回显原始密钥或密文。不要将密钥填入前端配置、聊天或验收记录。测试仅发送专用测试规则，不发送实际订单、账号或聊天；会消耗少量真实服务商额度。失败原因使用固定错误提示，不转发服务商响应正文。

管理接口需ADMIN/SUPER_ADMIN角色：
- GET /api/admin/algorithms/assistant/config：读取当前配置与草稿（管理端可见地址和模型，密钥不回显）。
- PUT 同路径：保存草稿；expectedRevision用于防止覆盖别人刚保存的配置。
- POST 同路径加 /test、/activate、/disable：分别真实测试、启用、停用；提交对应revision。测试结果只由服务端生成，客户端不能提交“测试通过”。
- 保存、测试、启停记录在既有操作审计中，仅记动作和结果。学生和匿名用户不能读取或更改管理配置。

数据库新增表为t_assistant_model_config，仅DRAFT和ACTIVE两种配置，不修改原交易数据。本地dev,mysql由JPA update增表；其他环境先备份并审核执行backend/database/20261022-admin-ai-config.sql，该脚本只增表。密钥文件首次保存非空密钥时才生成，默认路径为后端工作目录下.runtime/algorithm/assistant-master.key，目录已被Git忽略；可通过marketplace.algorithms.credential-key-file设置稳定的绝对路径。部署迁移与备份必须同时保留MySQL配置数据和该独立主密钥，限制为运行服务账号访问。丢失主密钥后需恢复原文件或重新填写密钥，系统不会用明文兜底。不要将真实主密钥打包进仓库或交付报告。

没有数据库ACTIVE配置时，继续兼容原私有properties或环境变量配置；一旦后台启用或停用形成ACTIVE记录，就以数据库配置为准。后台保存DRAFT不会覆盖旧环境配置。旧环境/文件方式修改仍需人工重启，后台配置无需重启；两种方式都不会恢复已关闭的自动启动任务。

当前尚无真实服务商密钥，应用保持FIXED_GUIDANCE；未伪造模型连通结果。真实模型质量、浏览器页面点击、支付宝渠道和微信真机需按各自条件继续验收。


### 异常恢复与测试有效期（2026-10-24）

- 草稿真实测试通过后，启用资格有效期为30分钟；页面按服务端返回的剩余时间自动禁用过期操作。重新测试会立即撤掉旧成功状态，网络中断时显示结果未确认，需重新读取或测试，不能沿用旧结果启用。
- 管理端普通请求20秒超时，模型测试35秒、风险训练120秒。写入请求超时可能已在服务端完成，先刷新核对结果；系统不自动重放超时写入。网络中断或网关异常不会直接清除登录，明确登录失效时才要求重新登录。
- 主密钥损坏或遗失时，管理员仍可停用当前模型；停用读取不再解密密钥，学生端回到固定指引。已存数据库密文保留，恢复使用前需修复主密钥或重新保存真实API密钥并测试。
- 从环境变量配置停用时会保存不含密钥的停用记录，不要求先加密旧环境密钥。后续通过后台启用，需在草稿中重新填写密钥、保存并测试。

## 服务器文件配置（兼容方式）

也可填写本地私有文件backend/.runtime/algorithm/application-local.properties，模板为backend/algorithm.example.properties；该目录被Git忽略，mysql profile会自动导入。仅在没有数据库ACTIVE配置时生效，已有用户私有配置不要覆盖。

| 配置 | Spring字段 | 环境变量 |
| --- | --- | --- |
| 启用开关 | marketplace.algorithms.assistant-enabled | CAMPUS_LLM_ENABLED |
| 完整API地址 | marketplace.algorithms.assistant-endpoint | CAMPUS_LLM_ENDPOINT |
| API密钥 | marketplace.algorithms.assistant-api-key | CAMPUS_LLM_API_KEY |
| 准确模型ID | marketplace.algorithms.assistant-model | CAMPUS_LLM_MODEL |

环境变量模板不会自动执行。使用properties时值不加引号；使用环境变量时将四项传给后端进程。该兼容方式默认开启JSON输出模式，接口无此能力时请改用后台表单配置。

学生状态GET /api/algorithms/assistant/status与后台概览GET /api/admin/algorithms/status只返回启用、配置完整、连接测试状态和缺项，不返回端点或密钥。后台专用配置表单接口另行按管理权限显示地址和模型。配置齐全不等于服务已连通，测试通过也不代表回答质量完成验收。

模型请求超时20秒、连接超时5秒；学生助手预留35秒等待降级。返回只接受有效citations和adviceIds，真实事实、分数和操作步骤由后端生成。知识库当前10条版本化规则；改规则后同步版本并重建/重启，真实数据来自当前MySQL和授权API。

更新日期：2026-10-22。本文对应申报表要求的新实现：Spring Boot + MySQL、UniApp / Vue 3 学生端、Vue 3 / Element Plus 管理端。原 React / PostgreSQL 工程保留为历史版本，启动新版本请以本文为准。

本文是 Windows 本地开发与毕业设计演示方案。启动器使用 `dev,mysql` profile、JPA `ddl-auto:update`，并非已验证的生产部署方案。当前尚不具备完整可用的支付宝沙箱配置；可运行本地业务、构建和自动测试，但不能据此宣称真实支付、退款、浏览器或微信真机验收通过。

## 2026-10-22 算法升级配置

新版信用为 Beta(1,1) 加时间衰减，无证据50分；默认半衰期60日仅为候选，需要独立履约结果验证30/60/90日。风险模型缺少真实独立标签时保持 RULE_ONLY；未接通大模型时助手保持 FIXED_GUIDANCE，均直接在界面说明。

本地 dev,mysql 配置仍使用 JPA update，本轮已添加风险快照/模型表及信用事件的对手、成交时间、生效时间字段。已有数据保留；手动部署到其他 MySQL 环境时，先备份并审核执行 backend/database/20261022-algorithm-upgrade.sql，再使用 validate 等明确的结构校验策略。该SQL只增加表/字段，不删除或重写业务记录，不是全部业务表初始化脚本。

可选模型配置模板为 backend/algorithm.env.example，必须将实际值设为后端进程的环境变量或等价 Spring 配置；仅复制该文件不会自动加载。四项变量是 CAMPUS_LLM_ENABLED、CAMPUS_LLM_ENDPOINT、CAMPUS_LLM_API_KEY、CAMPUS_LLM_MODEL。端点需填写服务商的 HTTPS Chat Completions 完整地址；本段环境变量方式仅在没有数据库ACTIVE配置时生效，修改后手动重启。推荐使用上文后台表单实时启用。不要在聊天、前端代码、仓库、验收报告中记录密钥。未启用、未配置、超时或返回不符合引用与建议枚举约束时返回固定指引；HTTP可调用不等于回答质量已验收。

学生端入口位于“我的→交易助手”、商品详情风险核验，以及本人订单、预约和信用页。管理端菜单为“算法与助手”，查看真实快照、知识库、复核标签和模型状态。标签须由与该快照的卖家及请求者不同的管理员独立核验事实后填写；标签不触发信用扣分或案件裁决。

算法参数范围与缺失值策略见 backend/src/main/resources/algorithm-parameters.json。知识库见 backend/src/main/resources/knowledge/platform-rules.json；修改规则后要同步版本并重建/重启服务。当前采用本地中文TF-IDF检索，不依赖独立向量数据库。

脱敏实验：从后台导出已复核数据；导出不包含账号、联系方式、聊天、收货信息和内部商品编号。进入项目根目录执行：

~~~powershell
.\scripts\run-algorithm-evaluation.ps1 -InputPath 'C:\实际目录\reviewed.json' -OutputPath 'C:\实际目录\evaluation.json' -PythonPath 'C:\实际Python目录\python.exe'
~~~

输入/输出的父目录需已存在。信用实验需另行收集独立履约标签 creditRows，字段包含匿名 groupId、predictedAt、labelAvailableAt、labelSource=independent_review、creditOutcome=0/1，predictions 中含 fixed/noDecay/H30/H60/H90 的决策时概率；不得把 riskLabel 替换成 creditOutcome。助手实验 assistantRows 需配对的 rag/noRetrieval 人工复核结果 consistent/guidanceCorrect/isolated 以及相同 labelSource。风险导出的 rows 保留真实决策时 rule/forest/fusion 分数；尚无模型时空分数不能补成伪预测。场景样本必须标记 datasetType=SCENARIO 并显式使用 -Scenario，独立存放，不得作为实测业务效果。实验工具不会自动更改运行参数。

当前真实数据报告三类对比均明确不可评估，见开发进度。本轮没有启动新的自动任务，原自动恢复任务保持关闭。

## 1. 目录和入口

| 项目 | 当前实现 / 地址 |
| --- | --- |
| 后端 | `backend`；Java 21 / Spring Boot 3 |
| 学生端 | `frontend/packages/mobile`；真正的 UniApp / Vue 3；包名 `@campus/mobile` |
| 管理端 | `frontend/packages/admin-vue`；Vue 3 / Element Plus；包名 `@campus/admin-vue` |
| 学生端 H5 | <http://localhost:8220/> |
| 管理端 | <http://localhost:8210/> |
| REST API | <http://localhost:8200/api> |
| MySQL | `127.0.0.1:3307`，库 `campus_marketplace`，业务用户 `campus_app` |
| Redis | `127.0.0.1:6379`，新 MySQL profile 使用逻辑库 `2` |
| MySQL 数据目录 | 默认 `E:\mysql\campus-marketplace-runtime\data` |
| 本地数据库凭证 | `backend/.runtime/mysql/credentials.json` 与 `application-local.properties`，已忽略提交 |

MySQL 使用独立数据目录，不会自动导入、覆盖或迁移旧 PostgreSQL 数据。不要把旧数据中的信用分即时变化作为新版观察期规则的验收证据。

## 2. 环境准备

当前启动脚本默认使用以下路径；换机器时通过脚本参数指定已安装的位置。

| 工具 | 本机配置 |
| --- | --- |
| Java | `E:\jdk-21` |
| Maven | `E:\maven\apache-maven-3.9.9\bin\mvn.cmd` |
| MySQL Server | `E:\mysql\mysql-9.4.0-winx64` |
| pnpm | `E:\npm-global\pnpm.ps1`；本机执行版本 `11.15.1` |
| Node.js | 本机构建使用 `24.14.1` |
| Redis | 运行中的本地 Redis 服务，端口 `6379` |

UniApp 的 DCloud 包使用同一版本 `3.0.0-5020620260917001`，配套 Vue `3.4.21` / Vite `5.2.8`；管理端使用 Vue `3.5.22` / Vite `7.1.7`。两端版本分别在各自 `package.json` 固定，使用工作区锁文件安装，不要只升级某一个 DCloud 包。

先在项目根目录打开 PowerShell：

```powershell
Set-Location -LiteralPath 'E:\claude接单\黑客\毕设\《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》\毕设项目'
```

首次安装前端依赖：

```powershell
Set-Location -LiteralPath '.\frontend'
& 'E:\npm-global\pnpm.ps1' install
Set-Location -LiteralPath '..'
```

## 3. 启动数据库

在项目根目录运行一次；脚本完成后 MySQL 在后台继续运行：

```powershell
.\scripts\start-project-mysql.ps1
```

脚本会初始化独立实例、生成随机本地口令、创建数据库和业务用户，并生成后端读取的私有配置。后续运行会复用同一实例和凭证。它会拒绝覆盖“已有数据但缺少项目凭证”的目录，也会拒绝接管被其他进程占用的端口。

需要调整安装位置时：

```powershell
.\scripts\start-project-mysql.ps1 -MySqlHome 'D:\tools\mysql' -RuntimePath 'D:\runtime\campus-marketplace' -Port 3307
```

保留凭证文件与数据库目录的对应关系。已有实例换路径或端口前先备份并核对配置，不要重新初始化现有数据。不要公开凭证 JSON、私有 properties、临时初始化口令或完整数据库日志。

Redis 由已有本地服务提供，以上 MySQL 脚本不会安装或启动 Redis。可确认端口可达：

```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 6379
```

不要执行 `FLUSHALL` 或清理其他项目的 Redis 数据。新 MySQL profile 的 Redis 逻辑库默认为 `2`。

## 4. 启动三个应用进程

当前没有一个统一启动全部服务的脚本。数据库启动后，分别在 **三个 PowerShell 终端** 的项目根目录执行以下命令，并保持终端运行。

终端 A：后端。

```powershell
.\scripts\run-campus-backend.ps1
```

脚本设置 Java 21，运行 `spring-boot:run`，启用 `dev,mysql`，关闭 DevTools restart。它使用 `-Dmaven.test.skip=true`；启动成功不代表测试已执行。

终端 B：学生端。

```powershell
.\scripts\run-campus-frontend.ps1 -App mobile
```

终端 C：管理端。

```powershell
.\scripts\run-campus-frontend.ps1 -App admin
```

这两个前端脚本分别启动 8220 和 8210。学生端也可从 `frontend` 目录执行 `pnpm --filter @campus/mobile dev:h5`；不要追加重复的 `--port` 参数，UniApp CLI 会把重复值解析成数组。管理端普通 `dev` 脚本与本文启动器现在都使用 8210。


工作区默认入口已切换到新栈。从 `frontend` 目录运行：

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` 或 `pnpm dev:portal` | 启动 UniApp H5，8220 |
| `pnpm dev:admin` | 启动 Vue 管理端，8210 |
| `pnpm build` / `pnpm build:all` | 构建新 UniApp H5 与 Vue 管理端 |
| `pnpm build:portal` / `pnpm build:admin` | 分别构建两个新端 |
| `pnpm dev:portal:legacy` / `pnpm dev:admin:legacy` | 保留的旧 React 启动入口 |
| `pnpm build:portal:legacy` / `pnpm build:admin:legacy` | 保留的旧 React 构建入口 |

后端 `application.yml` 的默认 profile 同样已改为 `dev,mysql`，本地 `.env` 已对应 MySQL；显式启动器仍建议用于固定 Java 路径和运行参数。`SPRING_PROFILES_ACTIVE` 可覆盖默认值，排查连接旧库时应一并核对实际环境。不要把私有配置内容附到演示截图。

工具路径不同时，可指定 `-JavaHome` / `-MavenPath` / `-PnpmPath`，例如：

```powershell
.\scripts\run-campus-backend.ps1 -JavaHome 'D:\tools\jdk-21' -MavenPath 'D:\tools\maven\bin\mvn.cmd'
.\scripts\run-campus-frontend.ps1 -App mobile -PnpmPath 'D:\tools\pnpm.ps1'
```

以上两个示例也需分别在不同终端执行。

检查监听端口：

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3307,6379,8200,8210,8220 |
    Select-Object LocalAddress,LocalPort,OwningProcess
```

端口监听只是进程检查。还需检查后端启动日志确实启用 `dev,mysql`、数据库连接为 MySQL，并按[演示手册](DEMO_GUIDE.md)执行真实业务。数据库、Redis、邮件等健康组件需分别查看；健康端点出现邮件等外部组件故障时，不应简单等同于交易 API 已验收或全部不可用。

若端口被占用，先核对 `OwningProcess` 和进程命令行，确认属于本项目再停止。不要批量结束所有 Java、Node、MySQL 进程。

## 5. 关键规则与配置

`application-mysql.yml` 从后端工作目录导入 `.runtime/mysql/application-local.properties`。数据库用户只用于当前项目库。环境变量可以覆盖 `MYSQL_URL`、`MYSQL_USERNAME`、`MYSQL_PASSWORD`、`MYSQL_REDIS_DATABASE`；不要把口令写入公开脚本或文档。

| 规则 | 默认值 | 配置环境变量 |
| --- | --- | --- |
| 完成后的信用观察期 | 7 天 | `CREDIT_OBSERVATION_PERIOD=P7D` |
| 完成后的双方评价窗口 | 7 天 | `REVIEW_PERIOD=P7D` |
| 完成后的售后窗口 | 30 天 | `AFTER_SALES_PERIOD=P30D` |

观察期和评价窗口是两个独立规则。交易完成、评价成功，都不会立即增加履约信用。观察期届满且无未决争议、申诉、退款后才结算；同一对用户按成交所属自然月仅首笔有效履约形成正证据，线上与线下共用；分数依有效证据和衰减公式重算，不再固定加1分。星级评价与信用分分离。规则以服务端配置和返回值为准。

本地演示保持正常 7 天观察期。期满、跨月、阻塞、重复结算等边界通过注入测试专用 `Clock` 验证，不修改真实交易时间，也不为了演示缩短全局观察期。

## 6. 无沙箱时的支付边界

2026-10-26 用户已改为接入真实沙箱。当前账号与密钥已配置并通过 SDK 查单验签；公网 HTTPS 回调仍待建立，实际付款/退款未验。当前线上渠道只提供支付宝；微信支付不应显示为可用。缺少沙箱配置时，允许验证订单创建、页面入口、错误提示、未支付状态和取消订单，但真实支付、发货后收货、渠道退款闭环仍待配置后验收。不要手工把数据库订单改成已支付，也不要伪造成功通知。

后续启用真实支付宝沙箱需配置：

- `ALIPAY_APP_ID`、`ALIPAY_PRIVATE_KEY`、`ALIPAY_PUBLIC_KEY`。
- `ALIPAY_SELLER_ID`：对应沙箱商户身份，用于校验通知与退款。
- `ALIPAY_GATEWAY_URL`：正确的支付宝沙箱网关。
- `ALIPAY_NOTIFY_URL`：支付宝能够访问的公网 HTTPS 回调，例如 `https://实际域名/api/payment/alipay/notify`。
- `ALIPAY_RETURN_URL`：H5 返回页；MySQL 本地默认是 `http://localhost:8220/#/pages/orders/index`。

`localhost` 回调无法被支付宝服务器访问。返回页只作为导航，订单支付状态必须由后端核验并读取，不根据地址栏参数判断支付成功。沙箱凭证只存于受保护的本地环境或私有配置，勿提交仓库。

## 7. 构建与测试

截至2026-10-19最终记录，125项定向后端测试（85核心+2真实MySQL+3日志事务隔离+35图片安全链）、14项前端边界测试及20项真实MySQL应用API场景通过；最终H5、微信小程序、Vue管理端构建均通过。API范围是线下成交/双评/争议申诉、商品检索、管理读取权限和图片访问；线上真实付款、发货收货与退款渠道流程由用户暂缓。核心测试中的H2/渠道替身与独立MySQL验证库分别记录，浏览器和真机仍未验。详细计数和原始日志见[需求验收矩阵](REQUIREMENTS_ACCEPTANCE.md#验证范围)。

在 `frontend` 目录：

```powershell
pnpm --filter @campus/mobile build:h5
pnpm --filter @campus/mobile build:mp-weixin
pnpm --filter @campus/admin-vue build
```

产物分别位于 `frontend/packages/mobile/dist/build/h5`、`frontend/packages/mobile/dist/build/mp-weixin`、`frontend/packages/admin-vue/dist`。

学生端交易状态测试，在 `frontend/packages/mobile` 目录：

```powershell
node --test tests/transaction.test.mjs tests/credit.test.mjs tests/protected-media.test.mjs
```

后端规则回归示例，在 `backend` 目录、Java 21 已配置的 PowerShell 中：

```powershell
& 'E:\maven\apache-maven-3.9.9\bin\mvn.cmd' '-Dtest=CreditSettlementServiceTest,OnlineCompletionServiceTest,OnlineReviewWorkflowTest,RefundConsistencyTest,AuthCaptchaTwoFactorTest' '-Dsurefire.forkCount=0' test
```

这些命令是可复现的检查入口；每次以实际退出码和测试报告为准。自动测试、构建、HTTP 接口实测与浏览器验收需分别记录，不能相互替代。

微信开发者工具导入小程序构建目录之前，需要在 `manifest.json` 配置有效 AppID，并使用实际 HTTPS API 域名配置 `VITE_API_BASE_URL`、微信合法域名和上传域名。默认本地地址只供本机开发，手机的 `127.0.0.1` 不是电脑后端。支付宝网页支付从 H5 进行；小程序仅提示打开 H5，设置 `VITE_H5_PUBLIC_URL` 后可复制 H5 订单地址，不表示微信小程序已经接入支付宝原生支付。

已完成的小程序编译不代表开发者工具、真机登录、上传、支付或发布验收。

[最终20项API报告](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/mysql-api-1019225916e45/run-20261019-231445904-report.json>)记录20/20场景通过；133条为包含修前失败和预期权限拒绝的累计请求，不是全部成功请求。数据库纯结构交付位于[mysql-schema.sql](../backend/database/mysql-schema.sql)，91张表，无数据或DROP语句。

受保护证据/聊天图由组件带认证下载后预览；公开商品图直接读取。认证只发送到当前API同源的general/messages路径，不放在URL查询参数中。H5与微信编译分支分别使用fetch/blob和uni.downloadFile，账号切换清缓存，预览打开回调不立即回收URL。

## 8. 停止、备份和上线范围

在各自前台终端按 `Ctrl+C` 停止后端与两个前端。MySQL 是独立后台实例，关闭前端终端不会停止它；需要停止时，先核对该实例端口、PID 文件与命令行，通过 MySQL 正常关闭流程停止。保持已有 Redis 与其他项目服务不受影响。

备份应同时考虑 MySQL 数据、上传文件、私有配置及版本信息；含个人信息、证据图片和密钥的文件不可公开附在论文或测试截图中。本文不提供删除或重置数据指令。

上线前还需要独立的生产配置与数据库迁移、HTTPS、最小暴露端点、备份恢复演练、真实支付回调验证、访问控制与微信真机验收。当前开发 profile 开放调试与管理端点，不能直接对公网发布。

需求范围见[需求验收矩阵](REQUIREMENTS_ACCEPTANCE.md)，业务演示步骤见[演示手册](DEMO_GUIDE.md)。历史进度文档中的旧技术栈和即时加分记录不作为本版本验收结果。
