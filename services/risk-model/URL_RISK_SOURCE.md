# 站外链接风险模型

用途：在商品交易核验中提示高置信度的钓鱼链接。它不评估卖家履约责任，不改变信用分，也不把未提示的链接判定为安全。

## 来源与授权

- 原始发布方：[PhreshPhish](https://huggingface.co/datasets/phreshphish/phreshphish)，Dalton et al.，[论文](https://arxiv.org/abs/2507.10854)。CC BY 4.0：[许可证](https://creativecommons.org/licenses/by/4.0/)。当前模型权重和来源标注摘录是该数据的衍生产物，保留此署名与许可。
- 固定 Parquet 转换版本：`875e5842650e0ec464e911f1cb6d84d14466986a`。666,315 条原始记录；仅获取 URL、原标注、日期、SHA256 编号，不下载 HTML。77 个分片，实际网络读取 50,561,767 字节。
- URL 按 canonical 去重，冲突标注排除。域名分组使用 [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat)，包括私有后缀；下载文件 SHA256 `009b981ceba12318ba10b6f71278577ef1f22d6401b5a76793559ad4cf707983`。
- `url-risk-source-verification.json` 是 120 条原始外部标注的来源索引。原始 SHA256、分片与行索引均已逐条对照下载文件。它们不是本站人工复核、真实成交或信用结算记录，本站训练进度不能加上这 120 条。

## 训练与最终确认

训练集 208,923 条。教师为字符 TF-IDF + 逻辑回归；学生为 8,192 维字符哈希逻辑模型，用 `0.8 × 教师分数 + 0.2 × 原标注` 蒸馏。HTTPS 和 www 不作为捷径特征。推理不访问链接，不解析 DNS。

V2 在原发布方未来测试分区未达到预设误报门槛，未上线；完整失败报告保留在模型 JSON 中。V3 保留固定训练权重，将旧验证集和这个已使用的测试集合并为校准集（169,685 条），只在该集合选择两个阈值；最终确认使用此前未参与训练、校准或 V2 测试的 106,301 个域名、154,370 条记录。三组域名交集为零，最终确认只执行一次。

这轮是独立域名确认，**不称为新的未来时间测试**；标注可用时间未知，也尚无中国校园交易场景的校准结论。不能将此模型解释为本站七项履约特征模型已经训练。

预设发布门槛不变：分类精确率≥90%、召回≥50%、F1≥65%、正常样本误报≤5%；高置信度提示精确率≥98%、召回≥10%、正常误报≤0.1%、深层正常路径误报≤0.2%。校准时采用更严格的误报裕量。实际提示阈值 0.967，最终确认 TP=38,119、FP=29、TN=57,988、FN=58,234；精确率99.924%、召回39.562%、误报0.04999%。深层正常路径41,629条，误报0.00961%。一般分类阈值0.563仅用于离线基准，不作为在线提示阈值。

另一个 UCI PhiUSIIL 尝试因合法样本没有深层路径而被否决，未上线：[原始来源](https://archive.ics.uci.edu/dataset/967/phiusiil+phishing+url+dataset)。其评估代码保留用于复现失败，不用于生产模型。

## 复现

在项目根目录使用独立 Python 环境安装 `scripts/requirements-url-risk.txt`。所有原始数据、令牌、缓存及大型训练产物只放在 Git 忽略的 `cloudflare/.runtime/external-url-risk/`。

1. 运行 `python scripts/download-phresh-url-risk.py` 获取原发布方列投影；来源与投影 SHA256 保存在运行目录。若远端版本变化会拒绝复用原协议，不静默换数据。
2. 从上述 PSL 官方链接下载到 `cloudflare/.runtime/external-url-risk/public_suffix_list.dat`，核对上述 SHA256。
3. 运行 `python scripts/train-phresh-url-risk.py` 生成 V2 教师/学生与原始测试报告，再运行 `python scripts/calibrate-phresh-url-risk.py` 完成 V3 校准与未见域名确认。两者均在评估前落盘冻结协议，并拒绝重复使用同一次保留集。
4. 仅在发布门槛通过后，将 V3 模型和来源索引原子复制到本目录。原始网址及其查询令牌不进入仓库。Java 与 Worker 共用此模型文件，构建时作为资源打包。

120 个真实来源样本的 Python 与 Worker 分数最大误差为 2.23e-16；Java 对可支持的标准 ASCII URL 另做1e-6容差的一致性测试。Java 遇到非标准 URL 返回未覆盖，不用不同解析器的错误特征给出分数。
