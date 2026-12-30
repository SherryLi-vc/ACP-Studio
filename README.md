# ACP Studio

[![自动验证 · Verify ACP Studio](https://github.com/SherryLi-vc/ACP-Studio/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/SherryLi-vc/ACP-Studio/actions/workflows/verify.yml)

**面向多智能体协作与交付验收的本地虚拟办公室**<br>
**A local virtual office for coordinating AI agents and reviewing deliverables**

ACP Studio 面向同时使用多个 AI 智能体和脚本的开发者。你可以在浏览器里查看每个工位的任务，打开交付文件，决定下一位能否使用这个版本。

ACP Studio is for developers who work with multiple AI agents and scripts. From your browser, you can see each worker’s assignment, inspect the files they produced and decide whether the next worker can use that version.

- **工位状态 · Live status**：点击工位，查看当前任务、等待原因和更新时间。<br>
  Select a desk to see the current task, what’s blocking it and when it last changed.
- **验收标准 · Acceptance criteria**：在任务书中写明预期值，并给出应通过和应拒绝的样例。<br>
  Define expected values in the brief and give examples that should pass or fail.
- **依赖与返修 · Dependencies and revisions**：上游文件退回返修时，依赖它的任务会等待新版。<br>
  When a file goes back for revision, dependent tasks wait for the new version.
- **跨会话交接 · Session handoffs**：切换会话前，生成包含当前目标、任务依赖和未解决问题的交接单。<br>
  Generate a handoff note with current goals, task dependencies and open questions before switching sessions.

<a id="start"></a>
## 快速开始 · Quick start

需要 Python 3.9+ 和现代浏览器。本机演示只用 Python 标准库，无需模型密钥。界面为中文，[双语指南](docs/guide.md)列出按钮对照。  
Use Python 3.9+ and a modern browser. The demo runs on the standard library without model credentials. The UI is in Chinese. The [bilingual guide](docs/guide.md) maps the controls to English.

```sh
git clone https://github.com/SherryLi-vc/ACP-Studio.git
cd ACP-Studio/ACP-Studio
python3 -IB verify_package.py
python3 -EsB acp.py --no-discovery --open
```

Windows 可用 `py -3` 替换 `python3`。浏览器打开后点击 **查看演示 → 演示交接**。按 Ctrl+C 停止服务。  
On Windows, substitute `py -3` for `python3`. Choose **查看演示 (View demo) → 演示交接 (Run handoff)**. Stop the server with Ctrl+C.

## 同一支队伍，九种场景 · One team, nine settings

![三省六部中的七个演示工位 · Seven demo workstations in the Imperial Court](docs/images/court.jpg)

| 精灵伙伴 · Spirits | 像素田园 · Pixel Farm | 写实空间 · Waterfront |
| --- | --- | --- |
| [![精灵伙伴 · Spirits](docs/images/ink.jpg)](docs/images/ink.jpg) | [![像素田园 · Pixel Farm](docs/images/pixel.jpg)](docs/images/pixel.jpg) | [![写实空间 · Waterfront](docs/images/studio.jpg)](docs/images/studio.jpg) |

[浏览全部九种场景和交接演示 → Browse all nine scenes and watch a handoff](docs/gallery.md)

画面取自内置模拟项目。气泡里的型号与活动仅供演示。真实项目请分别核对运行记录、模型来源、验收结果和人工接收。  
Screenshots use synthetic events. Model names and activity are illustrative. In a real project, check execution logs, model provenance, validation results and human acceptance separately.

## 使用与开发 · Using and extending ACP Studio

- [首次交付与项目接入 · First delivery and integration](docs/guide.md)
- [贡献与测试 · Contributing and tests](CONTRIBUTING.md) · [安全报告 · Report a vulnerability](SECURITY.md)
- [中文手册 · Chinese manual](ACP-Studio/README.md) · [事件接口 · Event API (中文)](ACP-Studio/office/API.md) · [升级 · Upgrading (中文)](ACP-Studio/验收与升级.md)

**2.8.3** 使用任务书协议 4。请在可信的单用户电脑上运行，保持端口仅本机可用。升级前备份旧目录和数据库，在新目录重建项目。  
**2.8.3** uses brief protocol 4. Run on a trusted single-user machine and keep the port local. Back up the previous installation and database, then recreate projects in a fresh directory.

ACP 自有代码采用 [Apache-2.0](LICENSE)。第三方素材保留原许可，详见 [NOTICE](NOTICE) 与[素材来源](ACP-Studio/ARTWORK.md)。  
Original code is licensed under [Apache-2.0](LICENSE). Third-party assets retain their own terms. See [NOTICE](NOTICE) and [asset credits](ACP-Studio/ARTWORK.md).
