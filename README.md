# ACP Studio

**让多 Agent 项目的每一次交接都看得见。**  
**See who has the work, who’s waiting, and what changed hands.**

[快速开始 · Quick start](#start)　/　[首次交付 · First delivery](docs/guide.md)　/　[九种场景 · Gallery](docs/gallery.md)　/　[安全 · Security](SECURITY.md)

![三省六部中的七个演示工位 · Seven demo workstations in the Imperial Court](docs/images/court.jpg)

ACP Studio 是一款在本机运行的多 Agent 协作与交付工作台。你可以把已有的 Agent 和脚本放进同一间虚拟办公室，按依赖分配任务，查看谁在等谁，核对文件后再交给下一位。

ACP Studio is a local workspace for coordinating AI agents and scripts. Bring your existing tools into one virtual office, assign work by dependency, and review the actual files before the next worker gets them.

## 从任务到交付 · From task to delivery

| 你想知道什么？ / What do you need to know? | 在工作室里看哪里？ / Where to look |
| --- | --- |
| 谁在等我？ / Who needs me? | 点击工位查看任务、等待原因和更新时间。<br>Click a desk to inspect the task, blocker and last update. |
| 怎样算完成？ / What counts as done? | 在任务书中写下要求、预期值和正反例。<br>Define the expected values and passing and failing examples in the brief. |
| 下游拿到了什么？ / What did the next worker receive? | 核对交付文件，允许下游使用，再从回放追踪交接。<br>Review the files, approve them for reuse, then trace the handoff in replay. |
| 换个会话怎么继续？ / How do I resume in another session? | 打开项目会话，生成换窗交接单。<br>Open project sessions and prepare a handoff note for the next conversation. |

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
