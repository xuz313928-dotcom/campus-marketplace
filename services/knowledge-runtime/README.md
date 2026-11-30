# 本地语义知识检索运行时

校园项目的中文向量检索边车。Spring Boot 管理文档、权限、发布版本和真实业务数据；本服务只负责本地 embedding、原生 Qdrant 索引与检索，不生成聊天回答，不调用外部模型接口。

## 安装与启动

在项目根目录使用 PowerShell：

```powershell
./scripts/install-knowledge-runtime.ps1
./scripts/start-knowledge-runtime.ps1
```

安装脚本下载并校验官方 Qdrant 1.20.0 Windows ZIP，在本目录创建独立 `.venv`，从固定 Hugging Face revision 下载 BGE 中文 ONNX 模型。可用 `-PythonPath` / `-UvPath` 指定现有 Python、uv。安装会为 `backend/.env` 添加随机 `KNOWLEDGE_RUNTIME_TOKEN`，不会打印其他配置或 token。

服务隐藏启动，监听 `127.0.0.1:6333`（原生 Qdrant）和 `127.0.0.1:8230`（FastAPI）。Qdrant 使用同一 token 的 `api-key`，边车使用 `X-Knowledge-Token`。进程身份保存在忽略版本控制的 `run/processes.json`；停止脚本只停止记录中的本项目进程，保留所有数据：

```powershell
./scripts/stop-knowledge-runtime.ps1
```

没有计划任务、开机启动或后台自动化。模型、依赖和日志位于忽略版本控制的本项目子目录。Windows 原生 Qdrant 的数据固定放在同盘 ASCII 短目录 `E:\campus-marketplace-runtime\qdrant-<项目绝对路径SHA256前12位>`，避免当前中文长路径触发 gridstore 路径错误；`runtime-common.ps1` 中的 `$knowledgeDataRoot` 是确切位置。曾创建在本项目 `data/qdrant` 内的未成功初始化目录原样保留，不会批量删除或移动。备份应同时包含业务文档、MySQL发布版本以及这个数据目录（停止服务后复制或使用Qdrant快照）；更换项目路径会得到新目录，应从真实业务文档重建索引或显式恢复备份。

运行阶段强制 Hugging Face 离线与禁止遥测；模型只能从已安装的固定目录加载。Qdrant 不可用时健康状态为未就绪，检索返回明确错误，不切换 Local Mode、不制造召回结果。

## 页面使用

管理后台进入“知识库”，上传 TXT、MD、PDF 或 DOCX；等待索引状态变为 READY，再发布。只有已发布且有权限的资料会进入学生助手的检索范围。学生可在助手答复的依据中查看资料原文，核对出处。现有平台规则可作为真实系统指南导入。

本地向量模型无需 embedding API Key。生成式回答仍使用管理后台现有 AI 模型配置；没有配置聊天模型时，助手显示真实资料摘录与平台规则指引，不会把它称为大模型生成回答。

## 接口

所有接口需要 `X-Knowledge-Token`，禁止把 token 发给学生端或写进浏览器。

- `GET /health`：`ready, engine, model, dimensions, collection, pointCount, message`。
- `POST /index`：`{documentId, generation, chunks:[{chunkNo,text}]}` → `{indexedChunks,model,dimensions}`。
- `POST /search`：`{question,limit,generations:[{documentId,generation}]}` → `{hits:[{documentId,generation,chunkNo,score}],model,dimensions}`。

每次索引最多 2000 块，每块 1–800 字，chunkNo 必须唯一。模型有 512 token 上限，建议中文业务切块约 350–400 字。批量 embedding 固定 32，CPU 线程 2；请求排队共享单个模型，避免重复加载。查询上限 50，授权版本列表上限 2000。空授权列表直接返回空结果，检索 filter 在 Qdrant 内先应用，再取 limit，版本和文档按成对关系匹配。

点 ID 由文档、generation、chunkNo 确定，重试幂等；同 generation 的完整重建会删除该 generation 已移除的旧块。新 generation 必须只在 `/index` 成功后由 Java 发布。Qdrant 只存业务定位元数据，不保存原始文档正文；Java 根据检索命中读取当前有权限的正文及来源。索引故障不得把未完成 generation 设为可检索。

## 测试

```powershell
./services/knowledge-runtime/.venv/Scripts/python.exe -m pytest services/knowledge-runtime/tests -q
$env:KNOWLEDGE_INTEGRATION='1'
./services/knowledge-runtime/.venv/Scripts/python.exe -m pytest services/knowledge-runtime/tests -q
```

集成验证使用本机真实 ONNX 模型和原生 Qdrant，对幂等索引、中文语义召回、授权过滤、空授权、版本隔离及块收缩进行验证，并只清理本次测试创建的确定 ID。不会修改业务文档。

## 服务器迁移

Linux 服务器继续使用 Qdrant 1.20.0 与相同模型/维度，项目构建与真实文档是数据来源。先部署边车、原生或容器 Qdrant，再重建索引，发布成功的 generation。当前 Windows 启停脚本仅供本地使用；生产部署应使用受控的服务管理和内部网络，不开放向量数据库给公网。

## 以图搜商品

执行 `./scripts/install-image-search-model.ps1` 安装固定版本 CLIP 视觉模型（约 340MB），然后重启知识运行时和 Java 后端。运行时复用原生 Qdrant，图片集合为 `campus_goods_images_clip_v1`。模型在 CPU 本地推理，不需要外部 AI Key；检索照片不落盘，只有公开商品图片向量缓存到 Qdrant。

学生首页和搜索页的相机入口支持拍照、相册选图；接口 `/api/goods/image-search` 接收 multipart `file`。当前检索校区内最近 500 件审核通过的在售商品封面，最多返回 24 件相似结果；超过范围或图片读取失败均明确提示。首次查询按需索引，后续复用向量；返回前再次检查商品可见性，避免把已下架或售出的旧索引结果展示出来。相似度仅用于排序，不是鉴定或同款保证。

商品本地文件只允许 backend/uploads/goods 范围；兼容现有图库的 images.unsplash.com HTTPS 图片，不接受任意主机或跳转。生产使用其他 CDN 时，应明确加入允许范围。Windows 启动脚本只在子进程中复用当前系统 HTTP 代理访问公开图库；localhost 仍直连，不修改系统代理设置。
