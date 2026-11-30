# 课题需求与验收矩阵

- 交易聊天的“已购商品”仅查询当前账号与聊天对方的已付款订单（含履约和售后状态），排除待支付、已取消及其他对手记录。卡片显示实付金额与订单状态，选择只关联不自动发送；从订单详情进入聊天保留该订单上下文。历史订单参与者可查看本人交易，不因校区变化失去查看权。

- 历史私信会话的双方在校区不一致时仍可继续沟通；校区限制约束普通用户发起新会话。继续沟通仍校验账号状态、黑名单与消息内容，不能借已有会话绕过封禁或读取他人消息。

## 2026-10-24：交易状态、页面会话与AI配置异常恢复

- 预约取消协商中，双方必须先处理取消申请才能继续确认交付；同一方重复请求不覆盖原因，对方不能覆盖原申请，已确认或终态拒绝迟到的取消响应。预约新增与线上订单一致的跨校权限校验；取消/拒绝原因前后端统一为最多200字。
- 线上订单详情复用会话守卫：切换账号清除旧订单、收货信息、退款证据和评价草稿，迟到请求不覆盖新页面；确认弹窗、图片上传和交付信息提交后的支付步骤均核对当前账号。普通令牌刷新保留同账号输入，刷新失败隐藏失效订单并允许重试。
- 后台请求与响应体增加超时限制；网络故障不误判为登录失效，写入超时提示先刷新核对，不自动重放操作。模型测试资格按剩余时间过期，重新测试清除旧成功结果，网络失败明确显示未确认状态；服务商200响应但JSON无效归类为无效响应。
- 主密钥异常时仍可停用模型；已停用配置不再尝试解密，保持固定指引。环境配置停用无需先加密旧密钥，后续通过后台启用需重新填写密钥并测试。相关恢复步骤见部署说明。

验证：后端9组定向测试96项（其中预约31项复验通过）、学生端89项、后台58项，共243项通过；H5、微信小程序、Vue后台构建及后端打包成功。后台构建仍有既有体积提示，小程序构建不代表真机验收。预约测试先复现13项失败；订单页新增9项测试先复现7项失败，修复后均通过。

运行中的真实MySQL应用API核对19项通过：既有预约#3的双确认、双评价未变化；终态同意取消、拒绝取消、重新发起取消均被拒绝，交易事件及信用证据未改变。信用仍为OBSERVING，观察期至2026-10-27T10:36:05.953676；未修改主库时间或缩短观察期。AI配置接口返回真实剩余有效时间，学生与后台配置状态一致，未向主库写入假密钥或模型测试通过结果。

五个本地服务已手动启动，自动启动任务保持PAUSED。本轮未做浏览器点击验收，也未调用真实模型或支付宝渠道。证据：[本轮报告](<C:/Users/徐正义/.agents/artifacts/campus-improvements-20261024/improvements-report.json>)、[真实API核对](<C:/Users/徐正义/.agents/artifacts/campus-improvements-20261024/real-api-report.json>)。

## 2026-10-22：后台自助AI接入

管理端“算法与助手 → AI模型接入与规则”已新增Element Plus配置表单，支持保存草稿、真实测试、启用、停用；启用后学生端下一次请求读取最新配置，无需重启。服务商完整API地址、准确模型ID、密钥由管理员直接填写，不必发到聊天。

草稿与启用配置分离；只有当前草稿最近30分钟内的真实测试通过才可启用。空密钥保留已存值，新密钥AES-GCM加密存MySQL、独立主密钥留在服务端。版本冲突不会覆盖配置，账号切换清空密钥输入；学生不能访问管理配置，审计只记动作和结果。兼容公网HTTPS/Bearer的Chat Completions协议，可按实际服务商能力关闭JSON输出参数。

本轮43项后端定向测试、44项后台和80项学生端测试通过；后台/H5/微信小程序构建及后端打包通过。24项真实MySQL/API检查与5项真实进程重启保留检查通过，未改交易记录、标签、业务时钟或观察期。五个本地服务保持运行，自动启动任务保持PAUSED。

当前没有真实服务商密钥，助手继续FIXED_GUIDANCE，未在主库保存假密钥或“测试通过”。浏览器权限阻断仍未恢复，未将接口验证冒充页面点击验收；真实模型调用、模型效果、支付宝渠道和微信真机尚待对应条件。

配置与备份步骤见[部署说明](MYSQL_UNIAPP_DEPLOYMENT.md)。本轮证据：[实施报告](<C:/Users/徐正义/.agents/artifacts/campus-admin-ai-config-20261022/implementation-report.json>)、[真实API](<C:/Users/徐正义/.agents/artifacts/campus-admin-ai-config-20261022/admin-ai-api-report.json>)、[重启保留](<C:/Users/徐正义/.agents/artifacts/campus-admin-ai-config-20261022/restart-persistence-report.json>)。

## 2026-10-22 最新文件的五项要求核对

当前课题名称为《融合信用评价与交易风险识别的校园闲置物品交易平台设计与实现》。现文五项需求如下，算法细节沿用此前确认方案。本节优先于下文首轮实施和旧申报表的历史记录。

| 当前申报表要求 | 实际实现与本轮核对 | 仍待验证 |
| --- | --- | --- |
| 学生交易：发布、查找、沟通、订单、评价、售后，兼顾线上线下 | 沿用真实MySQL/API主流程；本轮补助手对发布、搜索、支付与沟通的实际使用指导，保持原权限与订单状态约束 | 原浏览器完整点击、真实支付宝渠道和微信真机仍未验；本轮没有重复冒充页面验收 |
| 后台：用户、商品、交易、售后、平台信息管理 | 原管理模块保留；新增算法工作台分栏、真实模型配置状态、复核依据查看和脱敏导出；复核标签不等于裁决 | 浏览器视觉验收 |
| 信用：交易记录与履约情况展示 | 两端读同一当前贝叶斯投影；r/f/N、计算时间、半衰期、证据不足和校准状态已显示；无样本统计保持缺失 | 真实履约结果验证半衰期、交易#3观察期到期核对 |
| 风险：结合交易与行为提示异常，辅助管理处理 | 学生端可展开真实特征和分母；后台保留决策快照与不可覆盖的独立复核标签；样本不足 RULE_ONLY | 收集足够独立真实标签后训练、验证与实测；不能以场景测试替代 |
| AI助手：交易咨询、平台使用、信用风险解释和售后指引 | 10项真实规则、授权交易事实和引用；观察期截止时间入答；后端配置状态不含密钥；接口异常回退固定指引；正常令牌刷新及账号切换回归通过 | 填写真实模型端点/密钥/模型ID并启用，完成服务商实际调用与配对回答评估 |

证据：[本轮逐项核对报告](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-audit-20261022/audit-implementation-report.json>)、[本轮真实API记录](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-audit-20261022/audit-api-report.json>)。本轮后端68、学生端79、后台34项为定向回归；真实API25项通过。浏览器点击与外部模型调用仍未完成。

## 2026-10-22 新版要求与当前状态

本节依据[新版申报表](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-proposal-20261022/课题申报表_算法强化版_20261022.docx>)更新，优先于下文2026-10-18旧矩阵中的固定80分、加1分、固定扣分和额度不再开放等历史描述。下文保留当时验收证据，不作为新版算法分数预期。当前课题名称为“基于Spring Boot的校园信用评价与交易风险识别及AI助手系统”。

| 新版要求 | 已实现与对接 | 当前验证与待补 |
| --- | --- | --- |
| Beta(1,1)、时间衰减、证据量、冷启动 | BayesianCredit / BayesianCreditService；本人资料与信用页读当前有效证据；无证据50分并明确不足 | 数学、投影、账本、并发与观察期定向回归通过；H=60尚未由真实验证集选取 |
| 7天观察、首笔有效对手月证据、订单去重、申诉重算 | 复用统一结算与账本；撤销后后续有效候选可以重新参与；历史流水不覆盖 | 真实预约#3仍 OBSERVING，预计2026-10-27到期；主库未改时间 |
| 真实风险特征与缺失值 | 商品详情风险核验、真实决策快照、规则命中与历史中位数偏离解释 | MySQL API通过；未满3条同类同成色价格时明确缺失，不能补假中位数 |
| 规则 + Isolation Forest + 线性融合 | 真实孤立森林、训练中位数与缺失掩码、按时间切分、验证集选择权重/融合系数/阈值、保存模型 | 目前0条独立标签，严格 RULE_ONLY，异常分为空；未生成真实F1等效果 |
| 风险不直接扣分、独立人工复核 | 管理端“算法与助手”只登记独立复核标签；不能覆盖已提交标签 | 学生被拒绝访问后台，预警和助手调用前后信用不变；标签不是裁决 |
| 可配置 LLM + 规则检索与引用 | 交易助手、版本化知识库、中文TF-IDF检索、HTTPS模型接口、严格结构化返回与引用校验 | 未配置模型，当前明确 FIXED_GUIDANCE；外部模型调用及回答对比待配置 |
| 按权限读取、隐私隔离、禁越权执行 | 先鉴权再取事实/调模型；仅本人订单与预约；仅转发脱敏白名单事实；建议由服务端生成 | 他人预约、混合上下文、匿名及学生管理访问等边界通过 |
| 真实实验、对照、时间切分与无泄漏 | 后台脱敏导出；实验脚本支持信用Brier、风险混淆矩阵/精确率/召回率/F1/误报率、配对助手复核 | 当前真实标签0，不可评估；未用风险标签冒充履约标签，未把7项场景测试称为实验效果 |
| 原交易与组件库技术栈 | 保留发布审核、预约确认双评、纠纷申诉、线上订单；uni-ui / Element Plus新增入口 | 各端构建及18项本轮实际API通过；浏览器点击和微信真机未验 |

证据：[本轮实施与验证报告](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-implementation-20261022/algorithm-implementation-report.json>)、[18项真实 API 检查](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-implementation-20261022/algorithm-api-report.json>)、[真实数据实验可用性报告](<C:/Users/徐正义/.agents/artifacts/campus-algorithm-implementation-20261022/real-data-experiment-report.json>)。本轮63项后端（含独立MySQL事务2项）与前端、脚本结果为定向验证，不代表全仓回归或覆盖率达标。

## 以下为2026-10-18申报表的历史验收记录


本文件依据《课题申报表_20261018.docx》核对29项要求。用户已选择严格对齐 Spring Boot、MySQL、uni-app 与 Vue 3；本轮新增移动端 `frontend/packages/mobile` 和管理端 `frontend/packages/admin-vue`，不以旧 React 页面运行代替新技术栈验收。

这是一份实施中验收记录。源码存在、测试已编写、自动化已通过、真实渠道已验证和浏览器已验证是不同状态；本文件没有宣称全部通过。记录时间为2026年10月19日本轮开发过程中，后续结果需由实际输出更新。

来源：[课题申报表](<E:/claude接单/黑客/毕设/毕设排版/课题申报表_20261018.docx>)；[只读需求原始JSON](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/requirements-audit-20261019.json>)。

## 需求逐项验收

| ID | 申报表要求 | 当前实现 | 自动化和接口证据 | 浏览器、外部条件或待补项 | 代码或记录 |
| --- | --- | --- | --- | --- | --- |
| TECH-01 | 拟采用Spring Boot、MySQL、uni-app与Vue 3 | UniApp/Vue 3学生端、Vue 3管理端及MySQL profile已落盘，默认启动入口已切换新栈；旧React/PostgreSQL保留为历史版本 | 125项定向后端测试、14项前端边界测试及H5/小程序/Vue管理端构建通过；本轮MySQL应用20项API场景通过 | H5及Vue管理端浏览器待解锁；不能以旧React运行替代 | [移动工程](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/package.json>)；[Vue管理工程](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/admin-vue/package.json>)；[MySQL配置](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/resources/application-mysql.yml>) |
| FUN-01 | 发布检索 | 后端商品发布/审核及移动端列表/详情已接接口；搜索支持常用品类/品牌型号、分类和启用标签，多词交集与组合筛选 | 真实API已验发布/审核/检索；10月20日搜索修复：手机返回iPhone14与小米13，26项接口检查、后端25项、学生端62项通过；H5/小程序构建通过，页面点击待验 | 新增端图片上传、搜索空态与错误态待浏览器核对 | [发布页](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/publish/index.vue>)；[商品详情](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/goods/detail.vue>) |
| FUN-02 | 交易方式选择 | 移动端区分预约面交与线上购买，线上按快递收货信息创建订单 | 线下预约入口对应API已验；新H5/小程序构建通过，线上购买完整HTTP/渠道流程及两入口页面点击未验 | 线下状态由API验证；线上购买完整流程及页面表单/已售禁操作仍需浏览器和渠道验证 | [交易入口](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/goods/detail.vue>)；[线上订单](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/orders/detail.vue>) |
| ONLINE-01 | 线上支持第三方支付 | 仅开放支付宝沙箱；验签后核对app_id/seller_id及通知真实金额，错误不返回success | 85项核心测试中 PaymentNotificationIntegrityTest 7项、AlipayMerchantAndRefundTest 3项通过；均非真实沙箱付款 | 用户已选择暂缓沙箱、先本地验证；缺商户ID/公网回调条件，未发生真实渠道付款 | [支付通知](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/controller/PaymentController.java>)；[支付宝服务](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/AlipayPaymentService.java>) |
| ONLINE-02 | 发货、确认收货 | 线上发货及确认复用订单状态约束，统一完成服务已接入 | OnlineCompletionServiceTest 2项通过，覆盖争议阻塞与禁止已支付直接完成；发货收货HTTP API待验 | 移动端发货/签收/确认收货待浏览器验证；不得从待付款直接完成 | [统一完成](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/OnlineCompletionService.java>)；[订单页](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/orders/detail.vue>) |
| ONLINE-03 | 退款 | 退款支持已支付/已发货/已送达/已完成；稳定退款号，成功标记REFUNDED并撤销奖励 | RefundConsistencyTest 14项通过（H2真实事务、模拟渠道），覆盖完成后退款、失败保留、稳定退款号和重试 | 真实沙箱由用户暂缓，退款未验证；管理端审核/失败重试待点击验证 | [退款服务](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/RefundServiceImpl.java>)；[售后列表](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/refunds/index.vue>) |
| OFFLINE-01 | 线下记录预约、交接及双方收货收款确认 | 预约、接受、双方确认、交接时间地点及日志存在；移动页面已接入 | 真实MySQL应用API完成预约、接受、双方确认、双向评价与观察期展示契约；另有2项独立MySQL服务集成 | 当前完整浏览器链路待解锁 | [预约服务](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/MeetupService.java>)；[预约详情](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/reservations/detail.vue>) |
| STATE-01 | 有未决争议时暂停结单 | 统一守卫覆盖未决争议/申诉/退款；线上人工与自动完成复用统一入口 | 真实API验证双争议时双方确认仍阻塞，关闭首案仍不完成、末案关闭自动完成；线上守卫由2项完成与8项争议安全测试覆盖 | 浏览器两方已确认但争议中提示、跨入口开案与完成竞争仍需补验 | [完成守卫](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/TradeCompletionGuard.java>)；[线上完成](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/OnlineCompletionService.java>) |
| STATE-02 | 订单完成后仍可申请售后 | 移动端已完成订单保留售后；后端接受完成后的退款/争议 | 真实API完成线下成交后开案、证据受理、处罚及申诉；线上完成后退款和截止边界由RefundConsistencyTest覆盖，真实渠道未验 | 线上与线下售后时限、证据提交及提示一致性待页面验证 | [已完成售后入口](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/orders/detail.vue>)；[退款申请](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/RefundServiceImpl.java>) |
| ADMIN-01 | 商品审核 | 商品审核后端与Vue管理端已接入；构建通过 | 新版真实API发布/审核通过；Vue管理端类型检查和构建通过，浏览器审核操作未验 | 通过/驳回、理由、列表和详情同步待点击验证 | [Vue管理工程](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/admin-vue/package.json>)；[上轮审核记录](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/docs/DEVELOPMENT_PROGRESS.md>) |
| ADMIN-02 | 订单核查 | 线上订单和线下预约核查接口、新Vue页面已接入 | 新版真实API两类交易Page/详情及信用查询200，新用户首次信用80；普通买家访问6个管理接口均403 | 管理端读取与6处权限HTTP已验；浏览器分页、展示和点击操作未验 | [预约管理接口](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/controller/MeetupAdminController.java>)；[管理工程](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/admin-vue/package.json>) |
| ADMIN-03 | 证据受理 | 线上证据上传已有；本轮线下争议增加attachments并由移动端上传 | 真实API上传并受理双证据；真实general图片匿名401、带Bearer200；前端认证图片组件及同源边界测试通过，浏览器预览未验 | 前端认证图片下载/预览已实现并构建，浏览器/真机预览仍受验证条件限制 | [线下案件](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/common/entity/MeetupCase.java>)；[线上证据](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/controller/DisputeEvidenceController.java>) |
| ADMIN-04 | 退款审核 | 退款审核通过/驳回及FAILED重试共用事务服务；驳回后重新检查结单 | RefundConsistencyTest 14项、RefundRetrySchedulerTest 3项通过；Vue管理端类型检查/构建通过，真实渠道和点击待验 | Vue审核界面及渠道返回结果待验证 | [退款审核](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/RefundServiceImpl.java>)；[退款重试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/common/component/RefundRetryScheduler.java>) |
| ADMIN-05 | 违规处置及申诉复核 | 线下处罚/异人复核与线上裁决/申诉共用信用账本，新Vue端已接入 | 真实API售后处罚80→70，原裁决管理员复核被拒，独立管理员撤销恢复80且重复操作幂等；管理端构建通过 | 线下独立复核与幂等HTTP已验；线上真实渠道联动及管理页面操作未验 | [线下复核](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/MeetupService.java>)；[奖励撤销恢复](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditSettlementService.java>) |
| CREDIT-01 | 信用观察期结束且无未决争议后计入履约奖励 | 完成只排期；到期且无未决事项后结算，前端有creditStatus/creditEligibleAt | 真实API完成后保持80，OBSERVING且eligibleAt=completedAt+7天；到期80→81仅由测试Clock/独立MySQL验证，未推进主库日期 | 默认观察7天，申报表未指定天数；浏览器需要验证待计入及到期展示 | [规则配置](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditPolicy.java>)；[延期结算](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditSettlementService.java>) |
| CREDIT-02 | 星级与信用分开 | 线上星级直接改旧信用分逻辑已移除；主要用户响应读CreditAccount | 真实API双方提交5星/4星后仍80；OnlineReviewWorkflowTest 8项通过，旧REVIEWED权限前端边界测试通过 | 剩余缓存DTO和旧端显示需回归，不能只验信用中心 | [订单评价](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/OrderServiceImpl.java>)；[用户信用来源](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/UserServiceImpl.java>) |
| CREDIT-03 | 同一对用户每自然月仅一笔交易获得奖励 | 线上/线下共用用户对月额度；按成交月份计入，双方同时奖励 | CreditLedgerServiceTest 8项含跨交易方式/角色互换/月额度；H2并发信用测试1项通过；真实MySQL同月第二笔为MONTHLY_LIMIT | 服务级规则及H2并发已验；实际页面提示、同用户对线上/线下HTTP并发结算待验 | [信用账本](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditLedgerService.java>) |
| CREDIT-04 | 信用变更可追溯 | 奖励/处罚/撤销使用来源、规则版本和前后分数；退款撤销保留额度 | 真实API处罚及申诉冲正、信用分页和管理信用查询通过；原处罚标reversed，冲正仅一次；前端补冲正标识并构建 | API冲正记录已验；浏览器历史页的实际展示与来源跳转仍未验 | [信用事件](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/common/entity/CreditEvent.java>)；[移动信用页](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages/credit/index.vue>) |
| ARCH-01 | 统一两类交易的状态约束 | 统一完成守卫和信用结算服务已落盘，仍保留线上/线下业务实体 | 核心自动测试覆盖共享额度、完成守卫与退款一致性；真实MySQL2请求预约竞争、应用双争议结单通过；线上跨方式HTTP竞争未验 | 两条入口的并发争抢、退款中结单及售后后计奖不能遗漏 | [共享守卫](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/TradeCompletionGuard.java>)；[共享计奖](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditSettlementService.java>) |
| TEST-01 | 测试并发下单 | 下单/预约使用商品行锁和唯一有效占用，线上下单真实LOCKED | MySqlMeetupIntegrationTest真实MySQL并发预约：2个并发请求、1个成功、1个业务冲突；20并发或线上/线下交叉竞争未验 | 已验证2请求真实MySQL预约竞争；更高并发及线上/线下共同占用需要独立测试记录 | [线上占用](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/OrderServiceImpl.java>)；[预约占用](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/MeetupService.java>) |
| TEST-02 | 支付回调重复 | 回调行锁+paymentTransactionId；同流水重复不重复卖出，不重开退款或取消订单 | OrderPaymentIdempotencyTest 4项、PaymentNotificationIntegrityTest 7项通过；真实沙箱重复通知待配置 | 真实沙箱重复通知尚待配置，开发mark-paid不算 | [回调顺序测试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/test/java/com/campus/marketplace/service/OrderPaymentIdempotencyTest.java>)；[通知验签边界测试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/test/java/com/campus/marketplace/controller/PaymentNotificationIntegrityTest.java>) |
| TEST-03 | 退款重试 | 渠道退款每次携带原refundNo；失败状态提交；调度器不覆盖旧快照 | RefundConsistencyTest 14项真实H2事务、RefundRetrySchedulerTest 3项通过；渠道为测试替身 | 渠道超时后的查询/重试实际结果需沙箱验证 | [退款一致性测试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/test/java/com/campus/marketplace/service/RefundConsistencyTest.java>)；[调度测试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/test/java/com/campus/marketplace/common/component/RefundRetrySchedulerTest.java>) |
| TEST-04 | 申诉撤销 | 撤销、奖励恢复共用账本，额度不重新开放 | 真实API原裁决人拒绝自复核、独立复核70→80、重复撤销不增流水；独立MySQL亦覆盖奖励恢复，浏览器未验 | 双管理员HTTP权限及冲正已验；浏览器复核完整点击流程未验 | [申诉恢复](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditSettlementService.java>)；[冲正事件](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/meetup/CreditLedgerService.java>) |
| DELIVERY-01 | 在现有原型上完成移动端与新增流程 | 真正UniApp工程与移动核心页面已创建，H5与微信小程序均可编译 | UniApp H5及微信小程序构建通过；不等于浏览器、开发者工具或真机验收 | H5浏览器待解锁；小程序发布还需平台AppID及开发者工具条件 | [移动路由](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/pages.json>)；[平台配置](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/frontend/packages/mobile/src/manifest.json>) |
| DELIVERY-02 | 提交代码、数据库 | 现有代码保留；新增MySQL profile、兼容JSON和可移植查询；已导出 backend/database/mysql-schema.sql（91表，仅结构，无数据或DROP） | 91表纯结构schema已导出；独立验证库2项服务集成及应用20项API场景通过；验证库历史核对90表/2完成/8事件/1MONTHLY_LIMIT | 数据库结构已交付；演示数据说明、备份恢复和最终论文材料仍需补充 | [数据库配置](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/resources/application-mysql.yml>)；[可移植搜索](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/repository/GoodsRepository.java>) |
| DELIVERY-03 | 测试记录 | 本矩阵、上轮API记录以及本轮新增自动化测试源码已具备 | 125项定向后端、14项前端、20项真实API场景及三项新前端构建通过；报告含133条累计请求，保留修前失败，并非133条全部成功 | 本轮结果应附命令/时间/环境，浏览器未验项明确保留 | [历史验证记录](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/docs/DEVELOPMENT_PROGRESS.md>)；[MySQL模式聚合测试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/test/java/com/campus/marketplace/repository/PortableQpsRepositoryTest.java>) |
| DELIVERY-04 | 部署说明 | 已补MySQL/UniApp部署说明、演示手册及README新版本入口，旧资料明确标记历史 | 实际脚本/新栈默认入口、8210/8220/8200及MySQL配置已核对；新应用20项API场景通过；部署/演示文档已同步 | 文档已提供实际版本、端口、初始化与沙箱配置；生产部署和真实渠道未验 | [新环境配置](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/resources/application-mysql.yml>)；[新版本入口](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/README.md>) |
| DELIVERY-05 | 论文并演示 | 已补本地演示手册；未发现完成版毕业论文或完整答辩材料 | 已补本地演示手册；最终论文/答辩材料与完整演示验收尚未完成 | 论文、图表、实验结果及演示脚本必须在实际结果稳定后补齐 | [开发记录](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/docs/DEVELOPMENT_PROGRESS.md>) |
| PAYMENT-BOUNDARY | 支付先以第三方沙箱验证，正式收款需完成支付准入，不自行保管资金 | 仅允许支付宝沙箱网关；微信创建/退款不再伪装可用；正式资金请求未发起 | AlipayMerchantAndRefundTest 3项及通知/退款相关核心测试通过；外部沙箱渠道未验证 | 用户暂缓真实沙箱；缺ALIPAY_SELLER_ID及公网HTTPS回调，现有密钥有效性未验证 | [沙箱约束](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/main/java/com/campus/marketplace/service/impl/AlipayPaymentService.java>)；[商户与退款号测试](<E:/claude接单/黑客/毕设/《基于 Spring Boot 的校园闲置物品交易与信用评价平台设计与实现》/毕设项目/backend/src/test/java/com/campus/marketplace/service/AlipayMerchantAndRefundTest.java>) |

## 验证范围

本轮已核对以下结果：**125项定向后端测试、14项前端边界测试、20项真实MySQL应用API场景通过；UniApp H5、微信小程序和Vue管理端最终构建通过。** 这些结果不代表全部历史测试、覆盖率门槛、真实支付、浏览器或小程序真机验收。API范围为线下交易、商品/检索、管理员读取/权限及图片访问；线上真实支付、发货、收货和退款完整渠道流程未验。

核心自动测试原始记录：[mysql-core-tests.log](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/mysql-core-tests.log>)，2026-10-19 22:55左右完成。各类计数如下，总计85项：

| 测试类 | 通过数 | 主要边界 |
| --- | --- | --- |
| RefundRetrySchedulerTest | 3 | 失败重试与状态保护 |
| PaymentNotificationIntegrityTest | 7 | 支付通知、金额与身份校验 |
| PortableQpsRepositoryTest | 2 | H2 MySQL模式可移植聚合查询 |
| AlipayMerchantAndRefundTest | 3 | 商户、网关与稳定退款单号 |
| AuthCaptchaTwoFactorTest | 7 | 图形验证码与两步验证登录 |
| DisputeClosureSafetyTest | 8 | 争议结案、退款未完成保护与参与方权限 |
| CreditLedgerConcurrencyTest | 1 | H2真实并发事务下共享月额度 |
| CreditLedgerServiceTest | 8 | 月额度、角色互换、处罚与冲正 |
| CreditSettlementServiceTest | 8 | 测试Clock下观察期、跨月、阻塞与幂等 |
| MeetupServiceTest | 10 | 预约、确认、案件与评价约束 |
| OnlineCompletionServiceTest | 2 | 线上完成守卫与禁止未发货确认 |
| OnlineReviewWorkflowTest | 8 | 双向、双盲、截止期与防重复评价 |
| OrderPaymentIdempotencyTest | 4 | 支付回调幂等和终态保护 |
| RefundConsistencyTest | 14 | H2事务、完成后售后、退款重试和仲裁退款 |

核心测试使用的H2事务与测试替身能验证指定事务和规则，不能当作真实MySQL或支付宝渠道验证。真实MySQL另有独立记录：[mysql-integration-tests.log](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/mysql-integration-tests.log>)，`MySqlMeetupIntegrationTest` 于2026-10-19 22:57:50完成2项测试。验证库为 `campus_marketplace_verify`，测试专用Clock覆盖完成后仍80、观察期届满80→81、未决争议阻塞、同月第二笔不奖励、售后处罚与申诉冲正；另覆盖2请求并发预约只有1个成功。独立核对为90表、2笔完成交易、8条信用事件、1笔MONTHLY_LIMIT。验证数据与应用主库隔离，未篡改主库7天观察期或真实交易时间；这是服务/事务集成，不含浏览器、登录HTTP或真实文件上传验收。

前端已执行 `pnpm --filter @campus/mobile build:h5`、`pnpm --filter @campus/mobile build:mp-weixin`、`pnpm --filter @campus/admin-vue build`，均成功；管理端命令包含 `vue-tsc --noEmit`。管理端原始记录：[admin-vue-final-build.log](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/admin-vue-final-build.log>)，有产物体积提示但无构建错误。小程序仍需有效AppID、HTTPS合法域名和开发者工具/真机验证。


### 静态契约复核与补充测试

性能日志补充测试 `ApiPerformanceTransactionIsolationTest` 3项于2026-10-19 23:05:53通过（真实JPA/H2事务隔离），记录见[api-performance-isolation-tests.log](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/api-performance-isolation-tests.log>)。另有 `PublicImageSecurityFilterChainTest` 35项于2026-10-19 23:13:26通过，记录见[public-image-security-final-tests.log](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/public-image-security-final-tests.log>)。本轮定向后端验证累计 **85 + 2 + 3 + 35 = 125项通过**，不代表全库历史测试或覆盖率验收。

新前端静态复核修复了以下已确定的契约问题：支付条件编译结束注释与代码连行、旧REVIEWED订单另一方评价入口、信用观察列表与流水错误状态相互污染、字符串ID转Number的精度风险、管理端线上评价rating字段及REVIEWING申诉状态。信用页补充已冲正流水标识；观察期阻塞文案包含退款。图片地址 `/uploads/...` 映射 `/api/uploads/...` 与后端context及代理一致。

修复后运行 `node --test tests/transaction.test.mjs tests/credit.test.mjs tests/protected-media.test.mjs`：**14项通过、0失败**，覆盖已确认但有争议、观察期/退款阻塞、评价窗口与REVIEWED兼容、收货状态、支付域名、信用分区加载失败隔离、字符串编号保留，以及双端认证图片的同源策略、缓存引用释放、切账号迟到请求与失败重试。最终H5 fetch代码落盘之后重新执行H5、小程序和Vue管理端构建，均退出0。还检查编译产物：H5保留交付信息/支付宝请求分支，小程序仅保留转H5提示，无付款请求分支。构建提示仍限于浏览器兼容数据过旧、未配置AppID统计及管理端产物体积；未进行浏览器访问或真机验收。

默认入口现已切到新栈：`frontend` 下 `pnpm dev` / `pnpm dev:portal` 启动UniApp H5（8220），`pnpm dev:admin` 启动Vue管理端（8210），`pnpm build` 构建这两个新端。旧React入口保留为 `dev:portal:legacy`、`dev:admin:legacy` 及对应 `build:*:legacy`。后端默认profile为 `dev,mysql`，本地 `.env` 已对应MySQL配置；私有值不写入本文件。部署细节见[部署说明](MYSQL_UNIAPP_DEPLOYMENT.md)，演示步骤见[演示手册](DEMO_GUIDE.md)。


### 本轮真实MySQL应用API结果

最终报告：[run-20261019-231445904-report.json](<C:/Users/徐正义/.codex/visualizations/2026/10/19/01a15468-c9a3-7bf3-8cef-146b7f7b592e/mysql-api-1019225916e45/run-20261019-231445904-report.json>)；报告时间2026-10-19 23:14:45，状态 `PASSED`，范围 `LOCAL_MYSQL_API_ONLY`，**20/20场景通过**。累计133条真实请求包括修复前失败、预期403/401与修复后复验，不能表述为133条请求全部成功。

- 商品图片上传、发布审核、检索、个人预约列表和信用分页契约通过。
- 正常预约1：双方确认后完成，买卖双方互评后仍80分；`completedAt=2026-10-19T23:00:22.8158036`，`creditEligibleAt=2026-10-26T23:00:22.8158036`，状态 `OBSERVING`。
- 预约2有两笔未决争议：双方确认后仍阻塞；只关闭首案仍不完成，关闭末案后自动完成，无需再次确认。
- 完成后售后案件可提交并补充双证据，管理员受理；描述不符裁决使卖家80→70，原裁决管理员不能自复核，独立管理员撤销后70→80且只产生一次冲正。
- 两类管理交易Page/详情、信用查询返回200；新复核管理员首次信用查询为80，普通买家访问6个管理接口均403。
- 商品图片匿名读取200；真实general上传图匿名401、带Bearer读取200。仅goods/avatars/posts的GET/HEAD开放，证据和聊天目录保持认证。

本轮修复并复验了管理员只读查询被性能日志写事务污染的问题，以及公开商品图错误返回401的问题。移动端与管理端对受保护证据/聊天图采用认证下载后预览：H5为fetch/blob，微信端为uni.downloadFile；仅当前API同源的general/messages附Bearer，外部图不传令牌、URL参数不放令牌。缓存切账号清空，展示引用结束才回收Blob，预览打开回调不提前回收。最终小程序产物不含window/document/fetch/createObjectURL等浏览器专用调用。图片接口可读与前端构建并不等于浏览器预览已经验收。

此前 `DEVELOPMENT_PROGRESS.md` 中的真实预约与数据库核对属于观察期改造之前。新规则下，完成交易后信用应先保持原分数，观察期结束且没有未决事项再变化；旧记录中的“完成即80→81”不再是新规则的验收标准。

浏览器站点访问目前等待解除原有权限拒绝，未采用其他浏览器、原始CDP或间接请求绕过。移动端和管理端的视觉、响应式布局、触屏操作、加载状态、错误提示以及完整点击链路均保留为待验收。

## 外部条件与规则说明

- 支付配置静态检查只验证是否看似有值：两份现有 `.env` 中 APP_ID、私钥、公钥和沙箱网关字段存在；`ALIPAY_SELLER_ID` 缺失，通知地址不是公网 HTTPS 地址。没有输出密钥或验证密钥真实性。用户已明确暂不配置沙箱、先本地验证；真实支付、回调及退款保留为用户暂缓项，后续由用户启用后再验证。
- 当前只开放支付宝沙箱。未配置商户身份时应清楚报错；不使用开发标记付款接口替代沙箱验收，不进行正式资金交易。
- 默认观察期7天、评价期7天、售后期30天来自本轮可配置实现，并非申报表给定数字；线上与线下期限落地需在最终测试中逐项核对。
- MySQL隔离环境的端口和凭据由部署配置管理。完整交付仍需可重建数据库结构、演示数据、部署说明、测试记录及论文/答辩材料。

## 本轮仍需重点复核的风险

1. 2026-10-20复核发现：此前开发支付开关注解误落入JavaDoc，未实际生效；现已移到 `DevPaymentController` 声明，4项注册条件测试通过。重启后的真实映射确认默认 `dev,mysql` 下辅助接口为0、正常订单接口9个。没有用该接口模拟付款成功。
2. `UserCacheDTO` 仍保留旧User信用字段，账本虽会同步数值，缓存更新与卖家名片展示仍需端到端核对。
3. 新移动端和管理端构建已经通过，但页面编译不能代替浏览器点击、响应式布局和错误提示验收。
4. 线上与线下的售后期限、退款中状态文案和证据约束需要一致，尤其是完成后的售后、已拒绝退款与申诉之间的路径。
5. 搜索已改为跨库LIKE匹配，保留接口投影和分页；返回的是纯文本摘要，前端须按文本展示。它不再提供PostgreSQL分词排名，性能及中文检索体验需在实际MySQL数据上验证。

## 2026-10-20 管理功能补齐补充

Vue 后台已从原 8 项扩展为 20 项分组入口，新增数据概览、全状态商品管理、线上/线下评价管理、校园/分类/标签、角色权限、支付/物流、举报历史、系统通知和操作日志。新增接口与真实 MySQL 数据联调通过；管理员权限、状态保护、详情缓存和日志组合筛选已验证。管理端测试总计 28 项通过，本轮后端专项 17 项通过，最终 API 报告 57 次请求包含 3 次预期拒绝。临时配置记录已逐项清理，测试商品与评价恢复原状态。

页面点击验收仍待浏览器客户端恢复，不能将本次接口和构建结果标记为完整浏览器流程通过。具体模块和证据见 [开发进度](DEVELOPMENT_PROGRESS.md) 与 [演示手册](DEMO_GUIDE.md)。


## 2026-10-20 学生端联动补齐

标签发布/全部匹配筛选、系统通知阅读入口、审核结果通知已接通现有后台和 MySQL。36 次真实 API 请求验证通过，测试商品 #40/#41 下架、临时标签删除；前端 59 项、后端本轮 26 项检查通过，H5 和微信小程序构建成功。浏览器页面验收仍待客户端权限故障恢复，真实支付宝尚未启用。入口与步骤见 DEMO_GUIDE.md 对应章节。
