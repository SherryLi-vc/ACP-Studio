# 把 Orca 和 T3 Code 接入同一间办公室

先看[四席配置](examples/collaboration.json)和[样例快照生成器](examples/write_collaboration.py)。已授权的程序在本机更新一份 JSON，办公室只读它。可以接入一种工具，也可以混用两种，其他成员仍可用 [v1](API.md) 的 agents 和 events。

## 在干净目录验证

需要 Python 3.9+ 和 Node.js 18+。不依赖 npm、账号或上游桌面应用。以下命令在解压目录执行。

```sh
node --test verify_collaboration.mjs
python3 -B examples/write_collaboration.py
python3 -B office.py --config "$HOME/.acp-studio/samples/collaboration.json" --open
```

应出现两人在做事、一人在等人回复、一人在休息。点「交接 → 按任务 → UI-8」看 Ruby 和 Pixel 的往返。停止更新 30 秒后应变成未知。再次运行第二条命令即可更新样例。样例写入包外的 ~/.acp-studio/samples/collaboration-input.json，标有 example，禁止用作实况。按 Control+C 停止服务。

## 替换为当前项目的来源

1. 从样例复制配置到独立位置，替换工位、负责人及 source.path、source.bindings。路径相对于配置文件。改为真实配置时移除配置内的 example。保留样例文件的标识并单独存放。
2. 使用目标项目已经授权的只读观察程序，按下面的字段清单生成新的 version 为 1 的 JSON。外层 t3、orca、project 各自携带独立的 Unix 毫秒采样时间 at。先写同目录临时文件再原子替换。禁止用文件修改时间、页面刷新或轮询时刻更新旧观测。文件上限 1 MiB。
3. 只发布允许显示的短句和所需元数据。剔除原文、密钥、终端内容、路径及不相关的会话。不要把完整的 CLI 输出文件交给网页。导出失败就保留原时间或撤下这一来源。系统不探测端口、不登录、不读终端、不消费收件箱，也不自动启动管理器。没有导出程序时，由目标项目的 Agent 按现有授权对接读取端。
4. 用 `python3 -B office.py --config office.json --check` 检查，再以 `--open` 启动。只在输入变化时由 Python 调用固定的 bridge.mjs。未变化的快照仍逐次检查过期。采样中断、冲突或字段不足时查看未知项。用另一条已有的原始信号运行 [现场核验](API.md#独立现场核验)。

## 哪些字段决定状态

| 来源 | 绑定和快照 | 规则 |
| --- | --- | --- |
| T3 Code | 每席用 provider=t3、projectId 和 threadId 绑定。t3.list 为完整行数组或含 threads 的对象。行中保留项目、线程、status、waitingForInput、blockedOnThreadWait、pendingBackgroundTasks 以及已有的 movedTo、archivedAt | 明确等待时区分等人和等系统。只有完整的 running 信号才触发敲键盘。子任务和明确 awaited 的命令会阻止结束，普通监视器不会。缺字段的旧版本或精简结果可能只能显示未知。 |
| T3 Code 任务 | 同次采样的 t3.shells 可含 id、projectId、activeRunId、activityRunStatus、blockedOnThreadWait、pendingRuntimeRequest、pendingBackgroundTasks | tasks 按 activeRunId 提取短句，拒绝将最新排队轮次当成本轮。没有可核对的轮次时不填短句。明确 blocking=false 的提问允许执行继续。 |
| Orca | 每席用 provider=orca、hostId、runId、dispatchId 绑定。orca.list 采用完整 worker-list 的 ok、result.workers、partialHostErrors 结构。保留派发和任务标识、workerState、dispatchStatus、server.repaired、projection 的身份、host、stage、outcome、liveness、attention 与 evidence | ready 和 dispatched 之外，还要求进行中、活动工作、可确认存活、证据新鲜且无等待。实际时间取 at 和 lastObservedAt 的较早者。明确等模型、后台、批准或指示时单列。已停止、失联、部分主机出错或证据不足均不会冒充休息。 |
| Orca 任务 | tasks 按 worker 和 projection 一致的 taskId 匹配 | 每个绑定对应一次派发。换派发时须更新身份配置，不按显示名自动改绑。 |

T3 Code 的命令行列表会过滤部分子线程。需要完整可见范围时使用获准的完整线程投影，保留明确的项目身份。Orca 的精简结果可能缺少 projection，需要完整视图。对两个来源都需处理分页并限制到已授权的工位。未覆盖的成员不能按零活动计数。

## 交接及动态短句

- T3 Code 的 t3.reads 为有权读取的线程结果数组。thread 提供 projectId 和 threadId。items 保留 itemId、visibility、sourceThreadId、senderThreadId、createdBy、status、type、updatedAt。仅接收本线程 local、agent 创建、已完成且发件人明确的消息。更新时间按带时区的 ISO 8601 读取。继承记录、工具输出和未完成消息不投放。
- Orca 的 orca.hostId 确认收件箱来源，orca.inbox 使用只读 inbox 的 ok、result.messages。消息保留 id、run_id、from_handle、to_handle、type、delivery_contract、created_at。两端都必须有唯一 handle 绑定。忽略心跳、旧式投递和仅审计记录。dispatch 显示派单，handoff 显示交接，worker_done 只显示汇报，不决定是否通过。不要调用会改变已读状态的 check。
- 仅使用接收座位 messages 中按原消息 ID 批准的 text 和可选 ref。T3 Code 可指定 type，默认 message。分别用 dispatch、handoff 和 report 指明真实派单、交接与汇报。两端统一使用同一轮明确的 ref，不要跨项目重复。只有反向唯一可匹配时才回放往返。
- 在绑定中提供稳定任务说明，或在每份快照外层增加 published 数组，以便新增轮次和消息无需重启。只匹配当前绑定的完整身份。绑定中已有的同号说明优先。重复身份的动态说明失效，不能通过此字段新增成员、指定路由或改变状态。以下片段放在快照根对象内。

```json
{
  "published":[
    {"provider":"t3","projectId":"shop","threadId":"t1","tasks":{"r2":"我在确认更新能不能安装"}},
    {"provider":"orca","hostId":"local","runId":"release","dispatchId":"d1",
     "messages":{"m3":{"ref":"UI-9","text":"新版本已经打包好，请试装。"}}}
  ]
}
```

## 复用范围

[Orca 固定版本](https://github.com/stablyai/orca/tree/569920d7f2b6a88ab80af5e890d4ade8c5f2cf93) 和 [T3 Code 固定版本](https://github.com/pingdotgg/t3code/tree/4d80454a7b9924853d1dba92e447d03dd12f29aa) 的六个 TypeScript 文件中，选取独立函数，移除类型注解并保留出处和两份 MIT 许可，见 [collab.js](public/collab.js)。本地 [bridge.mjs](bridge.mjs) 负责来源匹配、字段选择和保守降级。上游升级后先对照实际契约，复测消息方向、等待、冲突与过期，再启用新映射。合成样例只验证转换和显示，现场准确度取决于实际采样覆盖和独立核验。
