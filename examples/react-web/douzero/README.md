# 斗地主高难度电脑

在服务器上准备一次即可。在非癞子房间选「高难度 · DouZero」后，电脑出牌时才启动本地 CPU 推理。叫抢地主、加倍仍用游戏原有逻辑。解释器、权重缺失或推理超时时，服务器回退到规则 AI。普通房间不需要 Python。

## 准备与验证

从仓库根目录运行以下命令。本机验证环境为 Python 3.13 和 PyTorch 2.13 CPU。其他机器可在独立虚拟环境中按 [PyTorch 官方说明](https://pytorch.org/get-started/locally/)安装 CPU 版 torch，建议使用 Python 3.11 或更新版本。

```powershell
py -3.13 examples/react-web/douzero/prepare.py
py -3.13 examples/react-web/douzero/test_worker.py -v
$env:DOUZERO_PYTHON = py -3.13 -c "import sys; print(sys.executable)"
```

随后在同一环境启动桌游服务。Linux 用 `python3` 替换 `py -3.13`，按需设置 `export DOUZERO_PYTHON="$(command -v python3)"`。环境变量只填解释器路径，默认 Windows 用 `py -3`，其余系统用 `python3`。

`prepare.py` 下载约 17 MiB 的三个模型到本目录下的 `models/`，校验 SHA-256 后保存。模型不进 Git。离线部署时可复制已验证的整个 `models/`，再次运行准备脚本即可离线校验。若本地校验失败，先把不匹配的文件移出目录再重试。

## 数据与来源

Node 通过标准输入发送一行 JSON，包括角色、自己的手牌、公开底牌、从地主首出开始的完整历史和合法动作列表。每次过牌记作 `[]`。模型根据自己的牌和已出牌推导未知牌的总集合，不需要另外两家的手牌或额外的底牌特征。输出为候选下标 `{"index":0}` 或 `{"error":"..."}`。推理过程不联网。

- 参照 [kwai/DouZero](https://github.com/kwai/DouZero/tree/718a5c920bf3361e34178a38f3b80458e176b351) 的特征布局和 LSTM 模型结构独立实现推理，沿用本项目的点数编码，复用同一局面的历史向量。上游许可见 [Apache-2.0](LICENSE.DouZero)。
- 采用以胜率为目标的 DouZero-WP 权重，来自 [DouZero_API 的固定提交](https://github.com/pineoncellar/DouZero_API/tree/ca8c841552e08d602ad326d2c7450b683bf41226/baselines/douzero_WP)。三个文件与[另一份公开镜像](https://github.com/tianqiraf/DouZero_For_HappyDouDiZhu/tree/c01062592f362cfb77d6af14a34c2cbcfa614fd2/baselines/douzero_WP) 的 Git 对象逐个一致。加载前重新校验，使用 `torch.load(weights_only=True)`。
