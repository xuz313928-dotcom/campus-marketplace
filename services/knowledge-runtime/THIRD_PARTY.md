# 第三方组件与模型

| 组件 | 固定版本 / revision | 许可证 | 官方来源 |
|---|---|---|---|
| Qdrant Server | 1.20.0 | Apache-2.0 | https://github.com/qdrant/qdrant/releases/tag/v1.20.0 |
| qdrant-client | 1.20.0 | Apache-2.0 | https://github.com/qdrant/qdrant-client |
| FastEmbed | 0.9.1 | Apache-2.0 | https://github.com/qdrant/fastembed/releases/tag/v0.9.1 |
| BAAI/bge-small-zh-v1.5 | Qdrant ONNX revision `46fbe35fd4374a00fee7de77dfddaeb6dd6a2c59` | MIT | https://huggingface.co/BAAI/bge-small-zh-v1.5 |
| Qdrant ONNX 模型发布 | 同上，512维 | MIT | https://huggingface.co/Qdrant/bge-small-zh-v1.5/tree/46fbe35fd4374a00fee7de77dfddaeb6dd6a2c59 |
| FastAPI | 0.115.6 | MIT | https://github.com/fastapi/fastapi |
| Uvicorn | 0.34.0 | BSD-3-Clause | https://github.com/encode/uvicorn |
| Pydantic | 2.10.6 | MIT | https://github.com/pydantic/pydantic |

Qdrant Windows 官方归档：`qdrant-x86_64-pc-windows-msvc.zip`。

SHA-256：`6d13553584fd0411f00637519e293331ff0aa1fb79bd9e30db45839bb75de2be`。

安装脚本验证官方归档散列。模型下载器固定 revision，对 ONNX 验证官方 LFS SHA-256，对所有文件验证大小，并记录本地 SHA-256 manifest。Python 包的完整第三方许可证随各发行包保留在独立虚拟环境的 dist-info 目录。模型的 MIT 许可证与服务器/库的 Apache-2.0 是不同授权，分发时须一并保留相应声明。

许可证原文：

- https://github.com/qdrant/qdrant/blob/v1.20.0/LICENSE
- https://github.com/qdrant/qdrant-client/blob/v1.20.0/LICENSE
- https://github.com/qdrant/fastembed/blob/v0.9.1/LICENSE
- https://github.com/FlagOpen/FlagEmbedding/blob/master/LICENSE
- https://github.com/fastapi/fastapi/blob/0.115.6/LICENSE
- https://github.com/encode/uvicorn/blob/0.34.0/LICENSE.md
- https://github.com/pydantic/pydantic/blob/v2.10.6/LICENSE

## 商品图片检索

复用 FastEmbed ImageEmbedding 与原生 Qdrant。模型为 [Qdrant/clip-ViT-B-32-vision](https://huggingface.co/Qdrant/clip-ViT-B-32-vision)，MIT，固定 revision `e0c24ed0fa57fa3e4f97f30de74c51d944036ace`；ONNX 下载按官方 LFS SHA-256 校验。模型卡保存在 models/clip-ViT-B-32-vision/README.md。图库索引与知识文档使用独立 collection；查询图片只在内存处理，搜索结果仍由 Java 重新检查商品状态与校区权限。
