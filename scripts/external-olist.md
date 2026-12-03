# Olist 外部真实交付研究

运行时：`cloudflare/.runtime/external-olist/`（已被忽略，原始数据和模型不提交）。

```powershell
python -m venv --system-site-packages cloudflare/.runtime/external-olist/venv
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe -m pip install --index-url https://pypi.org/simple --only-binary=:all: -r scripts/requirements-external-olist.txt
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-external-olist.py
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe -m unittest discover -s scripts/tests -p test_external_olist.py
```

来源为 [Olist 原发布者](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)，官方元数据明确为匿名真实商业数据，许可证 CC BY-NC-SA 4.0。脚本从官方 Kaggle API 下载订单与订单商品 CSV，记录来源、许可证、获取日期、字节数、原始行数和 SHA256；已有缓存必须匹配保存的校验和，未验证的文件不能直接复用。仅供非商业教学研究，保留原始署名，数据的再分发遵循原许可。

每条样本是单卖家、已交付且关键时间和金额有效的真实订单。标签严格采用 `actual_delivery_timestamp > estimated_delivery_timestamp`，它表示交付晚于预计时间，不能认定卖家责任、校园履约违约或独立人工风险复核；预计日期的午夜也按原时间戳比较。取消、未交付、多卖家和缺失关键字段的订单排除并统计。

特征为下单时已知的金额、运费、件数、预计时长、小时、星期，以及在下单时已经实际交付的卖家历史。当前订单的真实交付时间只用于标签，历史标签必须严格早于当前购买时间。按购买时间切分 60/20/20，相同时间不会跨分区；训练标签在验证开始时尚不可得、验证标签在测试开始时尚不可得的记录不参与训练/选参。

teacher 使用训练分区的真实交付标签拟合 HistGradientBoostingClassifier。student 是浅回归树，仅拟合 teacher 在训练分区的软概率；真实验证标签用于选择超参数和分类阈值；测试分区只输出最终指标。baseline 为训练标签发生率常数。报告包含分类指标、ROC AUC、平均精确率（字段 `prAuc`）、Brier、log loss 与蒸馏概率误差，不保证蒸馏提升准确率。训练软目标是 teacher 的训练内预测，应与真实观察标签区分。

产物 `bundle.json` 小于 200KB，携带 manifest、过滤与切分统计、测试指标、三个脱敏核验样例及 JSON student。`teacher.joblib` 仅本地保留，不导入后台。student 使用 `inputPrecision=float32`，JS 推断应先通过 `Math.fround` 转换每项特征，再按 `<= threshold` 走左节点；叶节点 `value` 即晚交付概率。标签与软目标分别标记为 `source_observed_delivery`、`teacher_probability`，用途固定为 `RESEARCH_ONLY`。任何数据都不写入本站交易、独立人工标签或线上 `riskActive`。
