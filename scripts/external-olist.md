# Olist 外部真实交付研究

运行时：`cloudflare/.runtime/external-olist/`（已被忽略，原始数据和模型不提交）。

```powershell
python -m venv --system-site-packages cloudflare/.runtime/external-olist/venv
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe -m pip install --index-url https://pypi.org/simple --only-binary=:all: --cache-dir cloudflare/.runtime/external-olist/pip-cache -r scripts/requirements-external-olist.txt
# 首次克隆且缺少V1参考时先执行一次，生成runtime/bundle.json；已有V1则跳过：
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-external-olist.py --version 1
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-external-olist.py --version 2 --stage select
# 验证集选定模型后，仅对冻结的模型执行一次既有基准测试：
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-external-olist.py --version 2 --stage evaluate
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe -m unittest discover -s scripts/tests -p test_external_olist.py
```

首次复现必须先有V1原始对照：`--version 1` 生成 `cloudflare/.runtime/external-olist/bundle.json`，随后V2会保留为 `bundle-v1.json`。已有 `bundle-v1.json` 或V1的 `bundle.json` 时不重复生成。上述流程复现的是既有公开基准，不构成新增未见测试证据，不能把重复运行当成新的独立验证。

来源为 [Olist 原发布者](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)，官方元数据明确为匿名真实商业数据，许可证 CC BY-NC-SA 4.0。脚本从官方 Kaggle API 下载订单与订单商品 CSV，记录来源、许可证、获取日期、字节数、原始行数和 SHA256；已有缓存必须匹配保存的校验和，未验证的文件不能直接复用。仅供非商业教学研究，保留原始署名，数据的再分发遵循原许可。

每条样本是单卖家、已交付且关键时间和金额有效的真实订单。标签严格采用 `actual_delivery_timestamp > estimated_delivery_timestamp`，它表示交付晚于预计时间，不能认定卖家责任、校园履约违约或独立人工风险复核；预计日期的午夜也按原时间戳比较。取消、未交付、多卖家和缺失关键字段的订单排除并统计。

特征为下单时已知的金额、运费、件数、预计时长、小时、星期，以及在下单时已经实际交付的卖家历史。当前订单的真实交付时间只用于标签，历史标签必须严格早于当前购买时间。按购买时间切分 60/20/20，相同时间不会跨分区；训练标签在验证开始时尚不可得、验证标签在测试开始时尚不可得的记录不参与训练/选参。

V1 是教师12特征、单一浅回归树的原始对照，函数与读取方式保留。V2 前两轮有限候选分别尝试时间OOF校准与完整成熟训练段的混合目标，均未通过验证门槛，**均未查看test结果**。最小失败摘要保存在 `failed-selection-v2-initial.json` 和 `failed-selection-v2-second.json`。原树确有运费分支；移除币种字段后，单纯变换参数未弥补这些信息，因此第三协议增加真实物理测量与静态地理作为可解释替代，不继续无物理增量的参数搜。

第三版 `OLIST_DISTILLATION_V2_FROZEN_3_PHYSICAL` 在训练前写入 `protocol-v2.json`。从同一官方发布者再获取 products、customers、sellers、geolocation，加上原来的orders/items共6张CSV，逐一保存许可、获取时间、SHA256和原始行数。新增字段为总重量kg、总商品体积L、最大尺寸cm、买卖双方是否同州、邮编centroid的Haversine距离km；不使用标签计算坐标，重量/尺寸/邮编坐标缺失或无效则排除，不补0。

12项原因果历史先在原95,195个有效单卖家已交付订单上计算，再加入物理完整性过滤，因此商品测量缺失不抹去真实已完成交易历史。验证起点固定 `2018-03-02T17:00:47`、测试起点固定 `2018-05-25T22:00:21`，不会随物理过滤重新选择分位边界；成熟度仍严格早于下一分区起点。原V1树在同一物理完整子群、同一时间边界上只推断、不重新拟合，报告明确该子群不同于完整V1测试人群。

teacher 使用原12+新增5项，共17项；student 去掉金额/运费后为原10+新增5项，共15项。teacher 固定15叶、180轮；只训练8个预定student候选：真实标签权重 `[0.5,0.75]` × 深度 `[2,3]` × 树数 `[96,128]`，其余权重来自teacher软概率，学习率0.1、叶最少80样本。主验证集Brier选定最终候选，平局选更小JSON。真实交付标签始终标记 `source_observed_delivery`，`distillationTargets` 明确为 `teacher_probability_and_observed_train_label` 并记录混合权重，不冒充纯教师目标、训练外OOF预测或独立人工复核。

分类阈值只在验证集选择：精确率至少20%、误报率最多5%的阈值中召回最高；不满足则阈值1、`alertEnabled=false`，包括概率恰为1也不开告警。baseline 为拟合段真实标签发生率常数。报告提供分类指标、ROC AUC、平均精确率（字段 `prAuc`）、Brier、log loss 与概率拟合误差，不保证蒸馏提升。

旧测试集在V1阶段已被检查，因此V2明确标记为“既有外部基准、非全新未见测试”；协议冻结后只做一次最终评估，不能依据测试结果改候选或继续调参。脚本保存 `selection-v2.joblib/json` 后才能 `--stage evaluate`，最终评估标记已存在时拒绝重跑。按购买日期整块进行500次配对bootstrap。严格结论要求相对常数和旧树的Brier改善95%区间均排除0，AUC/AP不低；非惩罚性来源域辅助预测的预定门槛另要求验证/测试各至少1000例，两段Brier均优于常数和旧树，AUC/AP均不低。不满足的门槛如实输出，不以测试结果重新训练。

V2 产物 `bundle-v2.json` 的紧凑JSON不超过200000字节；V1的最小对照保存在 `bundle-v1.json`。报告的旧模型指标由保存的原模型在同一份数据上重算，旧模型不重新拟合；原工件SHA使用与后台一致的Node `JSON.stringify` 算法，因此运行训练流程也需要项目已有Node。教师、选中student二进制仅本地保留，不上传。所有原始数据、协议和产物均在ignored运行时目录，不进入仓库。

V2 模型为 `additive_regression_trees`：输入先转float32，每棵树按 `<= threshold` 遍历；**残差叶值允许负数**，输出 `clip(baseValue + learningRate * sum(treeLeaf), 0, 1)`。当前冻结协议使用identity输出，不额外校准。V1 `regression_tree` 的叶值仍直接是概率。

`serving.features` 的范围仅由选中student的拟合数据产生；20个来源域回放案例从测试分区按这些范围筛选后等距取样，筛选不读取标签，ID是原订单号的稳定哈希。越界数据需要明确弃权，不能伪造或填补历史。`report.servingCoverage` 和 `report.inRangeMetrics` 单独报告实际可服务子群；整体基准通过门槛不保证该子群的Brier也优于常数，必须同时展示，不能把排序能力提升称为已校准概率优势。案例是真实Olist历史回放，不能称为本站真实用户或新发生的校园订单。训练工件用途保持 `RESEARCH_ONLY`；独立来源域的辅助预测服务不得写入本站交易、独立人工标签、信用扣分或 `riskActive`。
实际线上用途固定为 `PRIORITIZATION_ONLY`：可服务范围内已验证 AUC/AP 排序提升，但 Brier 未优于常数和旧树，因此只显示优先核验 `score`，不把它解释为经过校准的交付事件概率。整体基准改善与实际服务子群的概率限制分别展示。

管理端支持激活指定来源域版本、切换版本和停用。文件的 `RESEARCH_ONLY` 是冻结训练工件属性；独立来源域服务的 `active` 是是否提供排名辅助的运行状态，二者不等同，也不会直接激活校园风控或修改 `riskActive`。

接口基址为 `/api/admin/algorithms/external-research`。`POST /predict` 接收 `OLIST_DELIVERY` 域的完整15项真实下单时特征；缺失或超出训练范围时不返回 `score`，不补造历史。`POST /rank` 对真实 Olist 来源回放案例调用线上模型排序，输出不含真实标签；这些历史来源案例不能称为新发生的校园交易。
