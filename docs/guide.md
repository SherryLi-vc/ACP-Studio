# 第一次交付 · Your first delivery

[首页与启动命令 · Start here](../README.md#start) / [场景图集 · Gallery](gallery.md)

![首页的左右箭头可切换办公室 · Use the arrows below the office to switch scenes](images/home.jpg)

首页点办公室下方的箭头来回切换，点场景名查看全部样式。进入项目后，点顶部的调色板。<br>
On the start screen, use the arrows to switch offices or select the scene name to see them all. Inside a project, use the palette at the top.

## 切换语言 · Switch languages

第一次打开时，工作室按浏览器的语言顺序选择中文或英语。顶部点 **EN** 切到英语，点 **中文** 切回中文。页面会重新加载，回到当前项目。同一个浏览器和本机地址会记住你的选择。换端口后可能需要重新选择。

Studio starts in the first supported language in your browser preferences. Select **EN** for English or **中文** for Simplified Chinese. The page reloads and reopens your project. Your choice is saved in this browser for this local address and port.

新建清单或网站时，当前语言决定生成页面的按钮和提示。之后切换界面语言不会改写项目内容或已交付的文件。外部工具消息、原始记录和部分错误提示可能保留原文。

New checklists and websites use the language selected at creation. Switching later leaves project content and delivered files intact. External messages, original records and some errors may appear in their original language.

[英语界面与升级计划 · English UI and roadmap](languages.md)

## 先看一次交接 · Follow a handoff

点击 **查看演示**，找到正在等待的工位。点开成员，查看等待原因、信息来源和时间。点击 **演示交接**，跟随信件移动，再点 **全景** 回到团队视角。  
Select **View demo**. Click a waiting worker to see the reason, source and timestamp. Select **Play demo** to follow a letter and **Overview** to return to the team.

![可爱动物办公室里的工作与等待 · Active and waiting workers in Animal Office](images/grove.jpg)

**电脑上的标志怎么看？** 工作时，标志对应工具上报的模型。等待或休息时，看气泡里的「上次」，它指的是上次交付用的模型。同一个工具可以使用不同模型。没有可识别的记录时，电脑显示通用图案。本地程序显示终端符号。<br>
**What does the logo mean?** While an agent works, the monitor shows the model reported by its tool. When it waits or rests, “Last” refers to the previous delivery. One tool can run different models. Unrecognized models get a neutral symbol, and local scripts get a terminal symbol.

图中团队和模型记录均为演示数据。标志不能证明模型身份或费用。<br>
The screenshots use sample teams and simulated model reports. Logos do not verify model identity or billing.

| 标记 · Indicator | 读法 · Meaning |
| --- | --- |
| 绿色跳动条 · Green bars | 工作中 · Working |
| 琥珀色时钟 · Amber clock | 等待输入或决定 · Waiting for input or a decision |
| 蓝灰色月亮 · Blue moon | 休息 · Resting |
| 灰色问号 · Grey question mark | 状态未知 · Unknown |

## 生成一个可以打开的网页 · Build a page you can open

内置建站流程使用三个本地程序。下面的例子不需要购买模型服务。  
Three local programs run this exercise. No paid model service is needed.

1. **新建项目 → 协作建站**。名称填写「周末读书会」，介绍填写「周六下午三点，带上你最近读完的一本书」。  
   **New project → Website.** Try “Weekend Book Club” and “Saturday at 3 pm. Bring a book you just finished.”
2. **开始合作建站**。前两个工位分别生成内容和样式。<br>
   **Build website.** One writes the content and another prepares the styling.
3. **查看交付**。打开两份文件，检查活动信息和样式，再点「确认文件，允许下一步使用」。第三个程序会组装首页。<br>
   **View files.** Inspect each file and select **Approve files and continue**. Once both files are approved, the third program builds the page.
4. 核对最后一份交付，点「下载试用版 ZIP」并解压，打开 `page/index.html`。检查时间、活动说明和页面样式。<br>
   Review the final delivery, select **Download ZIP**, extract the files, then open `page/index.html`. Check the time, description and layout.
5. 如未生成首页，打开 **证据** 检查两份上游文件是否都已核对，再用 **回放** 查看领取和汇报顺序。  
   If the page is missing, open **证据 (Evidence)** to check both approvals. Use **回放 (Replay)** to trace claims and reports.

## 接入自己的团队 · Connect your own team

**只看状态 · Observe**  
已有调度器时，保留一个写入方。先参考[办公室配置](../ACP-Studio/examples/office.json)和[事件接口](../ACP-Studio/office/API.md)，将配置放在程序目录外。  
Keep your existing scheduler as the sole writer. Start with the [office example](../ACP-Studio/examples/office.json) and [event contract](../ACP-Studio/office/API.md). Keep configuration outside the package.

**分配任务 · Coordinate**  
选择 **新建项目 → 自定义**。在 **协作与决策** 写明上下游文件、共享约定和验收标准。选择 **确认任务书**，从业务规格独立填写预期、正例和反例。  
Choose **New project → Custom**. In **Collaboration and decisions**, define dependencies, shared agreements and acceptance criteria. In **Confirm brief**, derive expectations and positive and negative examples from the specification independently of the implementation.

**外部执行 · External execution**  
连接外部平台前，确认外发范围、费用和停止机制。普通 Paperclip 连接不派发有前置依赖的任务。详见[外部执行](../ACP-Studio/外部执行.md)。  
Confirm the data scope, cost limits and shutdown procedure before enabling external workers. Standard Paperclip connections skip tasks with prerequisites. See the [integration notes in Chinese](../ACP-Studio/外部执行.md).

## 数据与退出 · Data and shutdown

默认数据目录为 `~/.acp-studio-2.8.3`。如需隔离试用，可在程序目录执行下方命令，指定全新的数据目录。按 Ctrl+C 退出。启动时绑定了另一个浏览器的情况下，请先停止原服务再重启。  
The default data directory is `~/.acp-studio-2.8.3`. For a separate trial, run the command below from the application directory with a fresh data path. Stop with Ctrl+C. If another browser owns the session, stop and restart the server.

```sh
python3 -EsB acp.py --no-discovery --open --data ../trial-data
```
