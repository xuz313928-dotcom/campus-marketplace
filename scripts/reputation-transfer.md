# 真实订单信誉预训练结果

本次真实训练已完成，**未通过本站风险模型上线验证，未启用推断或扣分**。
数据来自 [Olist 原发布者](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)，
其真实匿名交易数据按 CC BY-NC-SA 4.0 用于本项目非商业教学研究。

## 数据与目标

从原发布者 Kaggle API 获取 orders、items、reviews 三张 CSV；下载记录包含
官方地址、许可、原始行数、字节数和 SHA256。复用缓存必须匹配校验和。
只使用单卖家、已交付、时间有效、评价唯一的订单。原始评价1至2星为正类。
这是真实买家体验结果，**不是**卖家责任认定、校园履约违约或本站独立人工标签。
未导入任何虚构订单、评价或复核记录。

输入仅为卖家已有评价数、平滑低星率、平均星级、近30天评价数及平滑低星率，
不使用姓名、ID、评价正文或当前订单的事后结果。历史记录仅在
`max(交付时间, 评价回答时间) < 当前下单时间` 后可见。
至少已有5条评价才进入本次试验。零历史不当作正常或低风险。

## 冻结训练与验证

协议 `SELLER_FEEDBACK_TRANSFER_V1` 在训练前写入运行时并校验 SHA256。
按购买时间60/20/20切分；训练标签必须早于验证起点，验证标签早于测试起点。
训练区间42,306条：教师拟合25,370条，学生拟合其后12,692条，边界尚未成熟的
标签不泄漏进教师。验证14,278条，测试16,074条。
固定一个深度3/100轮教师和深度2/80轮学生；蒸馏目标为真实标签和教师概率各半。
诊断分类阈值在验证集按F1选择，测试只打开一次，不按测试调参。

| 测试指标 | 结果 | 本站要求 |
| --- | ---: | ---: |
| 精确率 | 9.88% | ≥60% |
| 召回率 | 85.28% | ≥50% |
| F1 | 0.177 | ≥0.60 |
| 误报率 | 78.98% | ≤20% |
| ROC AUC | 0.580 | 不单独作为上线依据 |

测试Brier为0.08324，训练发生率常数为0.08419，历史低星率为0.08754；
测试平均精确率AP为0.13593，发生率为0.09214。有限排序优势不意味着分类可用。
外部辅助排序基准与本站部署门槛分别记录，不能把前者通过称作本站上线通过。
即使外部指标改善，仍须解决标签语义和本站场景验证，不能把外部评价计入0/120。

## 复现与产物

使用 `scripts/requirements-external-olist.txt` 的既有环境：

```powershell
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-reputation-transfer.py select
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-reputation-transfer.py evaluate
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe scripts/train-reputation-transfer.py export
./cloudflare/.runtime/external-olist/venv/Scripts/python.exe -m unittest discover -s scripts/tests -p test_reputation_transfer.py
```

同一运行目录已有测试报告时拒绝重新选参或重复评估。全新克隆可按上述流程复现
既有公开基准，不能把复现称作新的未见测试。`export` 仅读取已冻结结果，
不重新拟合或打开测试数据。所有原始CSV、训练二进制与运行时记录被Git忽略。

唯一共享工件为 `backend/src/main/resources/models/reputation-feedback-v1.json`，
包含源校验和、协议、真实聚合指标、树参数与数值一致性样例，不包含原始交易ID、
用户数据或评价正文。工件适用同目录 NOTICE 的 CC BY-NC-SA 4.0，代码适用仓库许可。
Spring 与 Cloudflare 后台状态均读取这份工件。没有评分或启用入口，不改变在用模型。
后台明确展示失败结果；本站真实独立复核计数保持准确。
