# ACP Studio 多语言升级 · Language support

## 第一阶段 · Chinese and English

先让使用者能用一种语言走完一次交付。首版覆盖简体中文和英语，范围包括首页、九种办公室、工位与交接、项目目录、协作面板、文件审核和示例网页。<br>
Start with one complete delivery in either Simplified Chinese or English. The first version covers the home screen, nine offices, desks, handoffs, projects, team tools, file review and sample pages.

![英语读书会项目，右侧显示待检查的文件 · English book club project with files awaiting review](images/english-office.jpg)

**怎样选择语言**　顶部点 EN 或中文。手动选择优先，其次按浏览器的语言顺序查找，没有匹配项时使用简体中文。刷新后回到原项目。更换本机地址或端口后，可能需要重新选择。<br>
**Language choice**　Select EN or 中文 at the top. Your saved choice comes first, then the first supported browser language, then Simplified Chinese. Switching reloads the current project. A different local address or port may require choosing again.

**哪些内容保留原文**　项目名称、任务说明、聊天、上传文件和外部工具的原始消息不自动翻译。新建网站和清单会沿用创建时的语言，审核途中切换界面不会改变它们。旧版建站项目仍使用当时绑定的程序。<br>
**Original content**　Project names, task descriptions, chats, files and external messages stay in their original language. Websites and checklists keep the language selected at creation, even if you switch during review. Existing website projects retain their original runner.

## 验收方法 · How to check

1. 用全新数据目录启动，选择英语。打开 View demo，查看正在等待的工位，再用 Play demo 跟随一次交接。<br>
   Start with fresh data and select English. Open View demo, inspect a waiting desk and follow a handoff with Play demo.
2. 打开场景选择器，核对九种场景名称。分别用手机、平板和桌面宽度查看项目名、工具栏和工位。<br>
   Check the names of all nine styles. Inspect the project title, toolbar and desks at phone, tablet and desktop widths.
3. 按[读书会示例](guide.md)建站，核对时间和样式，再检查下载的网页。切换语言，确认项目和文件没有变化。<br>
   Follow the [book club example](guide.md), review the time and styles, and open the downloaded page. Switch languages and check the project and files again.
4. 用中英文混合的书名试一次，检查尖括号和原文都保留。<br>
   Try a bilingual book title and check that angle brackets and the original text are preserved.

## 终端与错误提示 · Terminal and errors

在程序目录运行 `python3 -EsB acp.py --lang en --help` 查看英文帮助。用 `--lang zh-CN` 切回中文。这个参数只控制命令行帮助和启动提示，网页仍使用浏览器的语言选择。<br>
Run `python3 -EsB acp.py --lang en --help` in the app directory for English help. Use `--lang zh-CN` for Chinese. This flag controls terminal help and startup messages. The browser keeps its own language choice.

项目状态变化、检查未通过、会话过期和素材问题都有对应的提示。浏览器不会自动重发失败的操作。旧客户端仍可读取 error 字段，支持新协议的客户端还可以查看 code 和 params。<br>
Project changes, failed checks, expired sessions and file problems have specific messages. The browser does not automatically repeat failed actions. Older clients can still read error. New clients also receive code and params.

## 后续安排 · Next steps

**第二阶段**　继续整理高级接入和少见报错。由服务返回稳定的错误编号和参数，界面按编号显示对应语言。保留原始错误，方便排查。验收时加入断网、旧连接、执行失败和自定义审批。<br>
**Phase two**　Cover advanced connections and uncommon failures. Move remaining service messages to stable codes with parameters. Keep original diagnostics available. Test offline operation, stale sessions, failed runs and custom approvals.

**第三阶段**　在增加第三种语言前，把现有界面里的中英对照整理成按用途命名的词条，自动检查漏译、参数和文字长度。根据用户需求选择下一种语言，请熟悉该语言的人核对九种场景、操作用语和示例。<br>
**Phase three**　Before adding another language, move inline translations into named resources. Check missing translations, placeholders and layout automatically. Choose the next language from user demand and review the scenes, controls and examples with a fluent speaker.
