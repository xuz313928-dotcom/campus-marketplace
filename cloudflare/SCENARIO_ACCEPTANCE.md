# 当前系统场景验收

本轮使用部署管理员配置的3个普通QA账号，调用当前线上接口完成发布、下单、交付、评价与争议处理。账号保持普通用户权限、邮箱未验证；这不等于验证了邮箱注册流程。凭据仅保存到忽略的 `.runtime/<run>/`。

```powershell
$env:CAMPUS_QA_RUN='qa61206'
$env:NODE_USE_ENV_PROXY='1'
node cloudflare/scripts/live-extreme.mjs prepare
# 部署管理员执行生成的受控账号配置输入，仅创建本轮QA账号及测试会话。
node cloudflare/scripts/live-extreme.mjs identity
node cloudflare/scripts/live-extreme.mjs catalog
node cloudflare/scripts/live-extreme.mjs trades
node cloudflare/scripts/live-extreme.mjs cases-prepare
# 在当前后台核对输出的测试争议编号，按测试事实选择“证据不足”。
node cloudflare/scripts/live-extreme.mjs cases-verify
node cloudflare/scripts/live-extreme.mjs cleanup
```

本轮线上45项检查通过，包含10类实物、3类虚拟交付、非法输入、并发库存、双确认、评价去重、协商取消、争议暂停及恢复。收尾后本轮商品均下架或已售，未付款订单已取消，测试交易已结束。

信誉结算使用部署管理员导出的**本轮QA记录**副本，包含3个QA用户、相关records及credit_events；原始数据只保留在 `.runtime/<run>/live-clone-private.json`，不提交Git。导出时必须保留完整JSON并校验，不能使用被工具输出长度限制截断的内容。

```powershell
node cloudflare/scripts/rehearse-current-credit.mjs
node cloudflare/scripts/live-extreme.mjs export
```

回放只创建进程内SQLite数据库。先恢复完整快照，再恢复原有触发器，随后调用相同业务函数；时钟仅在这个子进程的隔离副本推进八天。已核对观察期、衰减、同对手同月限额、处罚撤销正履约、申诉撤销处罚及恢复履约。线上时间戳和信誉事件不作时间伪装。

回放同时运行12项隔离软件回归，覆盖训练、验证、拒绝不合格候选、保留在用模型及防止测试来源混入真实复核。软件通过不表示模型具备真实交易准确率。

`export` 仅导出聚合检查结果到 `backend/src/main/resources/models/scenario-verification.json`，供Spring与Cloudflare共同读取；不会导出账号、凭据、用户编号、订单或案例原文。场景验收和真实模型校准分别记录，不生成独立人工真值，不启用生产模型。

选参已改为：先满足精确率、召回率、F1与误报约束，再比较F1；阈值仅来自验证分数。验证无合格候选时保留测试指标未评估状态。原有上线标准保持精确率≥60%、召回率≥50%、F1≥0.60、误报率≤20%，且独立测试不得低于规则基线。

业务结果训练闭环：新订单和预约在创建事务内关联交易前快照；正常完成且七天观察期结束的结算记录自动生成正常标签，卖家责任处罚须有有效裁决和未撤销账本证据。责任裁决观察七天，待处理争议、申诉或退款期间不使用标签。普通退款不等于卖家违约。申诉改判后按当前账本重新计算同一快照的标签和可用时间，不改写原始交易或特征。缺少原始快照关联的历史交易不补造过去特征。

每15分钟检查成熟样本；样本与结论未变化时不重复训练。保留时间分区、标签可用时间与上线指标门槛。验证失败不启用；任何训练来源的结论变化后，旧模型立即退出使用，直至新版本重新验证通过。Cloudflare复用现有私有计算任务，Spring使用相同周期任务；无需新增数据库表。

时间隔离和训练集独立性参考：[scikit-learn 交叉验证](https://scikit-learn.org/stable/modules/cross_validation.html#time-series-split)、[数据泄漏说明](https://scikit-learn.org/stable/common_pitfalls.html#data-leakage)。本轮隔离集成样本仅验证软件行为，不计作本站生产样本或生产效果指标。

线上申诉回归可在 `cases-prepare` 后，先对明确标注的QA案例登记测试裁决，再执行 `appeal-prepare`，在后台处理申诉后执行 `appeal-verify`。`repeat-case-prepare` 复用该笔已完成交易，再次开案并重复申诉，核对已撤销责任的重新生效与冲正。仅用于受控QA账号；不可对真实用户虚构责任。`CAMPUS_QA_CHECKS` 支持用 `|` 分隔具体检查名，只重试连接中断的项目，原失败原因保留在忽略的运行记录中。

本轮三个新普通测试账号完成50项线上检查，两次裁决与申诉的信誉路径为50 → 33.33 → 50 → 33.33 → 50。浏览器完成首轮裁决；申诉和重复裁决因浏览器连接超时，使用已授权部署连接重放现有业务函数生成的、带原记录版本校验的语句，并由普通用户接口复核。没有直接改分或伪造时间；旧快照与当前最终结论均保留。

本轮发现并修复：同一交易的责任事件已因申诉变为REVOKED后，后续另一件成立争议被INSERT OR IGNORE忽略。现对该唯一交易责任记录仅在REVOKED时重新生效；已经生效的不重复记账。对应隔离与线上回归均通过。账号来源保留为CONTROLLED_QA，未加入生产独立样本，生产机器学习模型未启用。

受控场景模型（2026-12-06，按用户允许测试账号计入训练的要求）：新增9个普通账号，分为train、validation、test三个互不共用交易账号的组。使用当前线上API完成30笔交易、15笔取消，并通过现有管理员业务函数处理15件明确标注的受控责任场景；版本校验后写入，不直接改分、不改变线上时钟。普通账号核验接口已实际返回CONTROLLED_FUSION，模型仅服务测试账号，未替代真实用户校准。

```powershell
node cloudflare/scripts/controlled-scenarios.mjs prepare
# 部署管理员核对并执行忽略目录中的普通QA账号配置输入。
$env:NODE_USE_ENV_PROXY='1'
node cloudflare/scripts/controlled-scenarios.mjs seed
# 管理员处理脚本列出的受控案例，再在风险模型页“受控场景模型”中训练。
```

受控标签来自已完成交易与当前有效责任裁决；正常履约的PENDING账本仅用于场景标签，实际七天信誉结算照常执行。每组至少10件不同商品并同时包含正常与责任场景；沿用既有精确率、召回率、F1、误报和规则基线门槛。模型保留测试来源，验证报告明确标注受控范围。本次10/10/10分组，在10件受控测试商品中TP=5、TN=5、FP=0、FN=0；这不是对真实用户交易效果的证明。争议和申诉变化会撤回标签、立即使受影响模型退出核验，每15分钟检查是否需要重新训练。

真实用户训练仍使用成熟履约结果和独立复核，保留120件商品与至少72/24/24个训练、验证和测试样本。已修复固定比例切分遇到连续延迟标签时持续拒绝的问题：按原观察时间确定边界，剔除在下一区间开始时尚不可用的标签，不读取测试标签选边界，也不缩小最低评估样本。实现参考[scikit-learn的时间序列间隔](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)，本系统按标签可用时间执行隔离。

本次三端构建、云端与Spring训练回归通过；线上HTML与主脚本已核对一致。浏览器连接连续超时，当前页面交互和响应式截图验收尚未完成。原始QA数据、登录凭据与部署凭证只保留在忽略的.runtime目录，不提交Git。

本轮浏览器未完成训练按钮提交。受控案例裁决与训练使用已授权部署连接：在必要字段投影上运行原业务函数生成操作，核对原记录版本后写入，模型落库与启用也带全局记录版本保护；随后普通测试账号通过线上核验接口确认模型编号与评分。没有将本地软件回归成绩当成这30笔线上交易的来源，也没有提交原始业务投影。
