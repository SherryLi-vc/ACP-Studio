# 安全边界与报告

ACP 面向可信、本机、单用户操作。项目角色、回环地址、文件校验和本机复核无法提供跨组织身份认证。不要将工作室端口公开。只启动审查过的执行器和验收器。在隔离环境给定最小权限，并由执行平台限制工作区、费用、并发和网络访问。

适配器连接只允许包外配置。远端使用 HTTPS，凭据由宿主环境注入。外发任务包含需求、约定和上游文件。切勿将不可信内容解释成宿主命令。撤权后核实所有服务与进程确已停止，人工复核之前保留冲突资源。运行记录不能证明模型身份和用量。

不要在公开问题中发布含秘密的复现材料。优先使用仓库的私密安全报告功能或维护者公布的私下渠道。请提供版本、影响范围、最小脱敏样例及预期行为。

## Security and private reporting

Use ACP Studio on a trusted, single-user machine. Keep the port on loopback. Roles, checksums and local review do not authenticate people across organizations. Review runners and validators before use. Limit workspace access, spending, concurrency and network access at the execution host.

Keep connection files outside the application. Use HTTPS for remote services and inject credentials through the host environment. Dispatch can transmit requirements, agreements and upstream files. Treat incoming content as data. After revoking access, verify that services and workers have stopped before releasing resources. Local activity alone cannot establish model identity or cost.

Please report vulnerabilities privately using [GitHub security advisories](https://github.com/SherryLi-vc/ACP-Studio/security/advisories/new) or a private channel published by a maintainer. Include the version, impact, a minimal redacted reproduction and expected behavior. Keep secrets and sensitive examples out of public issues.
