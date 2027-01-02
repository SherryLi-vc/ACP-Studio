# ACP Studio

<h2 align="center">
  <a href="https://sherryli-vc.github.io/ACP-Studio/?lang=zh-CN">▶ 立即在线体验</a> ·
  <a href="https://sherryli-vc.github.io/ACP-Studio/?lang=en">▶ Try the live demo</a>
</h2>

<p align="center">
  让 Ruby 把初稿送给 Pixel，再换个场景试试审稿。<br>
  Send Ruby’s draft to Pixel, switch offices and review a draft yourself.<br>
  <strong>无需安装、注册或 API Key · No installation, sign-up or API key required</strong>
</p>

[![自动验证 · Verify ACP Studio](https://github.com/SherryLi-vc/ACP-Studio/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/SherryLi-vc/ACP-Studio/actions/workflows/verify.yml)

**给多个 AI 助手分工、看交接、审文件的本地虚拟办公室**<br>
A local virtual office for assigning AI tasks, tracking handoffs and reviewing files.

同时用几个 AI 助手做项目时，点开工位就知道谁在忙、谁在等你。界面可切换中英文，换到[其他场景](#scenes)也能接着做。<br>
Working with several AI agents? Select a desk to see who’s busy and who needs you. Switch between English and Chinese or try [nine office styles](#scenes) without losing your place.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/animal-handoff.jpg">
    <img src="docs/images/animal-handoff.gif" alt="可爱动物演示中，Ruby 从带 Grok 标志的电脑前起身，把初稿送到 Pixel 的 Kimi 工位 · In Animal Office, Ruby leaves the Grok desk and brings a draft to Pixel at the Kimi desk">
  </picture>
  <br>
  <sub>模拟交接 · Simulated handoff</sub><br>
  <a href="https://github.com/SherryLi-vc/ACP-Studio/raw/refs/heads/main/docs/media/acp-studio-en.mp4">下载 42 秒英文演示 · Download the 42-second English demo (MP4)</a>
</p>

- **认模型 · Identify models**：电脑背面的标志跟着模型变。休息或等待时，气泡用「上次」标出最近交付用的模型。<br>
  The logo on each monitor follows the model in use. For idle or waiting agents, “Last” identifies the model behind their last delivery.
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

需要 Git、Python 3.9+ 和现代浏览器。本机演示只用 Python 标准库，无需模型密钥。顶部点 **EN** 或 **中文** 切换界面语言。[使用指南](docs/guide.md)<br>
Use Git, Python 3.9+ and a modern browser. The demo runs on the standard library without model credentials. Select **EN** or **中文** in the top bar to switch languages. [Quick guide](docs/guide.md)

```sh
git clone https://github.com/SherryLi-vc/ACP-Studio.git
cd ACP-Studio/ACP-Studio
python3 -IB verify_package.py
python3 -EsB acp.py --no-discovery --open
```

Windows 可用 `py -3` 替换 `python3`。浏览器打开后点击 **查看演示 → 演示交接**。按 Ctrl+C 停止服务。  
On Windows, substitute `py -3` for `python3`. Choose **View demo → Play demo**. Stop the server with Ctrl+C.

<a id="scenes"></a>
## 九种场景皮肤 · Nine office styles

首页点办公室下方的左右箭头就能换场景，点名字可以一次看全。进入项目后，点顶部的调色板。换个场景，任务和进度都保留。<br>
Use the arrows below the office to try a different look, or select the scene name to see all nine. Inside a project, open the palette in the top bar. Your tasks and progress stay in place.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/grove.jpg">
    <img src="docs/images/scenes.gif" alt="同一支演示团队换遍九种场景，电脑上的模型标志保持一致 · The same demo team and model logos across nine office styles">
  </picture>
</p>

| 可爱动物 · Animal Office | 像素田园 · Pixel Farm | 精灵伙伴 · Spirit Greenhouse |
| :--- | :--- | :--- |
| [![可爱动物 · Animal Office](docs/images/grove.jpg)](docs/images/grove.jpg)<br>看电脑上的标志，就知道哪张桌子用 Kimi。<br>Spot the Kimi logo on Pixel’s desk. | [![像素田园 · Pixel Farm](docs/images/pixel.jpg)](docs/images/pixel.jpg)<br>窗外是农田，文件装进像素信封。<br>Farm views and pixel envelopes. | [![精灵伙伴 · Spirit Greenhouse](docs/images/ink.jpg)](docs/images/ink.jpg)<br>小精灵在水彩温室里工作。<br>Little spirits in a watercolor greenhouse. |
| **三省六部 · Imperial Court** | **魔法学院 · Magic Academy** | **日式动漫 · Anime Studio** |
| [![三省六部 · Imperial Court](docs/images/court.jpg)](docs/images/court.jpg)<br>工位变官署，文件变卷轴。<br>Departments and sealed scrolls. | [![魔法学院 · Magic Academy](docs/images/meadow.jpg)](docs/images/meadow.jpg)<br>巫师在尖拱窗下开会。<br>Wizards meet beneath arched windows. | [![日式动漫 · Anime Studio](docs/images/anime.jpg)](docs/images/anime.jpg)<br>斜窗、粉色画室和动漫人物。<br>Anime coworkers in a pink city loft. |
| **积木小人 · Brick Workshop** | **写实空间 · Waterfront Office** | **火柴人 · Stick Figures** |
| [![积木小人 · Brick Workshop](docs/images/toy.jpg)](docs/images/toy.jpg)<br>积木小人用钳形手传递文件。<br>Brick figures pass files with claw hands. | [![写实空间 · Waterfront Office](docs/images/studio.jpg)](docs/images/studio.jpg)<br>落地窗外就是河岸和城市。<br>Life-sized figures overlooking the waterfront. | [![火柴人 · Stick Figures](docs/images/orbit.jpg)](docs/images/orbit.jpg)<br>几笔线条，画出表情和动作。<br>Faces and gestures drawn in a few strokes. |

[像素田园交接 · Pixel Farm handoff](docs/images/delivery.gif)　/　[看大图和精灵对话动图 · Full gallery and animated conversation](docs/gallery.md)　/　[试试自定义皮肤 · Try a custom skin](ACP-Studio/examples/star-library.acpskin.json)

## 一起做个网页 · Build a page together

![读书会网页项目，左侧派发工作，右侧列出两份待检查的文件 · Book club demo with two deliveries ready for review](docs/images/book-club.jpg)

在「协作建站」里，两个本地程序分别写介绍、做样式。你检查两份文件后，第三个程序才会把它们拼成网页。<br>
In the website example, two local programs write the copy and styles. A third assembles the page once you approve both files.

[跟着做一次 · Try the walkthrough](docs/guide.md)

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
