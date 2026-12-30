# ACP Studio

[![自动验证 · Verify ACP Studio](https://github.com/SherryLi-vc/ACP-Studio/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/SherryLi-vc/ACP-Studio/actions/workflows/verify.yml)

**用于给多个 AI 助手分工、检查文件的本地虚拟办公室**<br>
A local virtual office for assigning tasks to AI agents and reviewing their files.

如果你同时用几个 AI 助手或脚本做一个项目，打开浏览器就能看见谁在做什么、谁在等你检查文件。<br>
If you work with several AI agents or scripts, open the office in your browser to see who’s working and whose files need your review.

- **看进度 · Check progress**：点工位就能看任务、等待原因和更新时间。<br>
  Select a desk to see the task, what’s holding it up and when it last changed.
- **说清要求 · Set expectations**：给出一个合格的例子，再给一个应该退回的例子。<br>
  Show what should pass and what should go back for another try.
- **检查文件 · Review files**：确认后再交给下一位。文件退回修改时，用到它的任务会等新版。<br>
  Approve files before handing them on. Dependent tasks wait for revisions.
- **换个窗口继续 · Resume in another chat**：带上目标、任务顺序和没解决的问题。<br>
  Take a handoff note with your goals, dependencies and open questions.

<a id="start"></a>
## 快速开始 · Quick start

需要 Git、Python 3.9+ 和现代浏览器。本机演示只用 Python 标准库，无需模型密钥。界面为中文，[双语指南](docs/guide.md)列出按钮对照。<br>
Use Git, Python 3.9+ and a modern browser. The demo runs on the standard library without model credentials. The UI is in Chinese. The [bilingual guide](docs/guide.md) maps the controls to English.

```sh
git clone https://github.com/SherryLi-vc/ACP-Studio.git
cd ACP-Studio/ACP-Studio
python3 -IB verify_package.py
python3 -EsB acp.py --no-discovery --open
```

Windows 可用 `py -3` 替换 `python3`。浏览器打开后点击 **查看演示 → 演示交接**。按 Ctrl+C 停止服务。  
On Windows, substitute `py -3` for `python3`. Choose **查看演示 (View demo) → 演示交接 (Run handoff)**. Stop the server with Ctrl+C.

## 一起做个网页 · Build a page together

![读书会网页项目，左侧派发工作，右侧列出两份待检查的文件 · Book club demo with two deliveries ready for review](docs/images/book-club.jpg)

在「协作建站」里，两个本地程序分别写介绍、做样式。你检查两份文件后，第三个程序才会把它们拼成网页。<br>
In the website example, two local programs write the copy and styles. A third assembles the page once you approve both files.

[跟着做一次 · Try the walkthrough](docs/guide.md)　/　[看九种办公室和交接动图 · See all nine offices and a handoff](docs/gallery.md)

## 运行前须知 · Before you connect

- 演示使用模拟成员。真实项目中，请另行核实模型来源、用量和费用。<br>
  The demo uses simulated workers. Verify model identity, usage and costs separately for live projects.
- 天气默认关闭。搜索城市或使用定位会把城市名或大致坐标发给 Open-Meteo。[免费接口仅限非商业使用](https://open-meteo.com/en/terms)。<br>
  Weather is off by default. Enabling it sends a city query or rounded coordinates to Open-Meteo. [The free API is for non-commercial use only.](https://open-meteo.com/en/terms)
- 项目和文件以明文保存在本机。请勿上传数据库、接入卡或真实项目的工作目录。<br>
  Local project data is stored in plain text. Keep databases, access cards and working directories out of public repositories.

## 使用与开发 · Using and extending ACP Studio

- [首次交付与项目接入 · First delivery and integration](docs/guide.md)
- [贡献与测试 · Contributing and tests](CONTRIBUTING.md) · [安全报告 · Report a vulnerability](SECURITY.md)
- [中文手册 · Chinese manual](ACP-Studio/README.md) · [事件接口 · Event API (中文)](ACP-Studio/office/API.md) · [升级 · Upgrading (中文)](ACP-Studio/验收与升级.md)

**2.8.3** 使用任务书协议 4。请在可信的单用户电脑上运行，保持端口仅本机可用。升级前备份旧目录和数据库，在新目录重建项目。  
**2.8.3** uses brief protocol 4. Run on a trusted single-user machine and keep the port local. Back up the previous installation and database, then recreate projects in a fresh directory.

ACP 自有代码采用 [Apache-2.0](LICENSE)。第三方素材保留原许可，详见 [NOTICE](NOTICE) 与[素材来源](ACP-Studio/ARTWORK.md)。  
Original code is licensed under [Apache-2.0](LICENSE). Third-party assets retain their own terms. See [NOTICE](NOTICE) and [asset credits](ACP-Studio/ARTWORK.md).
