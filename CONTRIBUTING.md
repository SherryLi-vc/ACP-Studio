# 参与开发

请在仓库根目录运行下面的命令。发布清单对应解压后的完整程序。开始修改前先核对已有内容。新增软件包文件需逐项登记到 ACP-Studio/verify_package.py 的 ALLOW。同步修改 VERSION、页面标题、元数据和版本文档。审阅差异、第三方许可、私有内容和文件范围后，才可使用 `python3 -IB tools/reseal.py --reviewed` 更新 SHA256SUMS。不要使用该命令为来路不明的文件建立信任。

```sh
python3 -IB ACP-Studio/verify_package.py
(cd ACP-Studio && python3 -EsB -m unittest discover -s tests -q)
node --test ACP-Studio/office/verify_collaboration.mjs
python3 -IB ACP-Studio/verify_package.py --pack ../studio.zip
python3 -IB tools/check_release.py ACP-Studio ../studio.zip
```

建议使用 Node.js 22 或更高版本。打包路径必须是新文件。最后一条使用独立的标准库程序校验 ZIP 与目录。追加 --port 和正在运行的 ACP 本机端口可比对服务响应、页面标题和静态资源。CI 不需要任何外部账号。试验外部系统请使用隔离实例和[试点流程](ACP-Studio/外部执行.md)，另行验证网络故障、历史交付、取消、真实进程与业务规则。不要在公共 CI 里调用付费工具。

可确定的计算使用程序和规则。自然语言理解与业务歧义交给主控。改动必须给出能独立复现的正例和反例。请在提交中标明实际运行的检查和未验证范围，代码与文档沿用项目许可。

## 2.8.3 离线故障回放

在仓库根目录执行。输出目录必须位于程序包外且事先不存在。全程使用临时数据库和隔离执行端。第二条命令不导入 ACP，按独立预期核对四岗候选并变造两份副本。第三条重放复审反例，要求本机有 Node.js。仅在逐字比对受信示例后执行该示例。

```sh
python3 -IB tools/scenarios/regression.py ACP-Studio ../acp-evidence
python3 -IB tools/scenarios/independent.py ../acp-evidence
python3 -IB tools/scenarios/patch281.py ACP-Studio
```

## Contributing

Run the first command block above from the repository root with Python 3.9+, Git and preferably Node.js 22+. Use a fresh output path for the ZIP. The last check compares the archive with the directory. Add `--port` and the local server port to check the running application too.

Verify the original manifest before editing. Register each new runtime file in `ALLOW` in `ACP-Studio/verify_package.py`. Keep VERSION, page titles, metadata and version notes consistent. Review the diff, third-party terms and file list for private content before running `python3 -IB tools/reseal.py --reviewed`. Never reseal an untrusted package to silence errors.

Use deterministic checks for rules and calculations. Flag ambiguous requirements for human or lead-agent review. Include reproducible positive and negative cases. Describe what you ran and what remains untested. Contributions follow the project license.

### Offline regression replay

Use the second command block above with a new evidence directory outside the application. The scripts use temporary databases and isolated workers. The independent check tests the four-role candidate and two altered copies without importing ACP. The final script replays earlier failures using Node.js. Review executable examples against trusted originals first.

Keep paid services out of public CI. Test external integrations in isolation, including network failures, stale deliveries, cancellation, actual worker shutdown and business rules.
