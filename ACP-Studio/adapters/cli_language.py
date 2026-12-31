import argparse
from pathlib import Path


_MESSAGES = {
    "conflict": {
        "zh-CN": "请选择独立项目和外部连接，不能混用执行模式",
        "en": "Select one project and its external connection. Do not combine execution modes.",
    },
    "created": {
        "zh-CN": "已生成项目配置。编辑后使用 --profile 打开。",
        "en": "Project configuration created. Edit it, then open it with --profile.",
    },
    "invalid": {
        "zh-CN": "项目配置或数据源无效，请检查接入说明",
        "en": "Check the project configuration and data source.",
    },
    "stop": {
        "zh-CN": "Control+C 停止",
        "en": "Press Control+C to stop",
    },
}

_HELP = {
    "zh-CN": {
        "heading": "选项", "help": "显示帮助并退出", "version": "显示版本并退出",
        "lang": "命令行语言，可选 en 或 zh-CN（默认 zh-CN）", "data": "数据目录",
        "observe": "观察输入路径", "codex": "主控绑定本机 Codex 会话 UUID，或 current 使用当前终端的会话",
        "codex-project": "只绑定一个已有项目 ID、observed 或 v5",
        "codex-task": "本轮可公开的任务短句，结束后自动撤下",
        "event-map": "仅与 --observe 配合，显式加载包外事件映射",
        "profile": "显式选择包外的项目 JSON，独立保存，不自动执行",
        "init-profile": "在包外生成可编辑的初始项目 JSON，已存在时退出",
        "verifier": "仅手动调用已批准的包外 Python 验收程序",
        "pool": "显式批准加载包外路由表，仅用于当前 profile",
        "no-discovery": "不查询本机模型元数据",
        "runner": "明确授权的自包含 Python 适配器。仅可信本机程序。",
        "v5-db": "v5 数据库路径", "v5-project": "v5 项目 ID", "port": "监听端口",
        "open": "打开界面", "connection": "外部连接配置路径",
    },
    "en": {
        "heading": "options", "help": "Show this help message and exit",
        "version": "Show the version and exit", "lang": "Command-line language, en or zh-CN (default zh-CN)",
        "data": "Data directory", "observe": "Observation input path",
        "codex": "Bind the controller to a local Codex session UUID, or use current for this terminal's session",
        "codex-project": "Bind only one existing project ID, observed, or v5",
        "codex-task": "Public short task description for this run. automatically removed afterward",
        "event-map": "Use only with --observe. explicitly load an event map outside the package",
        "profile": "Explicitly select a project JSON outside the package. save separately and never run automatically",
        "init-profile": "Create an editable initial project JSON outside the package. exit if it exists",
        "verifier": "Manually invoke only an approved Python acceptance program outside the package",
        "pool": "Explicitly approve loading a routing table outside the package, for the current profile only",
        "no-discovery": "Do not query local model metadata",
        "runner": "Explicitly authorized self-contained Python adapter. Trusted local programs only.",
        "v5-db": "v5 database path", "v5-project": "v5 project ID", "port": "Listening port",
        "open": "Open the interface", "connection": "External connection configuration path",
    },
}


def _language(argv):
    lang = "zh-CN"
    args = list(argv)
    for index, arg in enumerate(args):
        if arg == "--":
            break
        if arg == "--lang" and index + 1 < len(args) and args[index + 1] in _HELP:
            lang = args[index + 1]
        elif arg.startswith("--lang=") and arg[7:] in _HELP:
            lang = arg[7:]
    return lang


def message(key, lang):
    return _MESSAGES[key][lang]


def parser_for(argv, driver_factory=False, *, version=None):
    lang = _language(argv)
    text = _HELP[lang]
    cli = argparse.ArgumentParser(add_help=False)
    cli._optionals.title = text["heading"]
    cli.add_argument("-h", "--help", action="help", help=text["help"])
    cli.add_argument("--lang", choices=("en", "zh-CN"), default="zh-CN", help=text["lang"])
    if version is not None:
        cli.add_argument("--version", action="version", version="ACP Studio "+version, help=text["version"])
    cli.add_argument("--data", type=Path, default=Path.home() / ".acp-studio-2.8.3", help=text["data"])
    cli.add_argument("--observe", type=Path, help=text["observe"])
    cli.add_argument("--codex", help=text["codex"])
    cli.add_argument("--codex-project", help=text["codex-project"])
    cli.add_argument("--codex-task", help=text["codex-task"])
    cli.add_argument("--event-map", type=Path, help=text["event-map"])
    profiles = cli.add_mutually_exclusive_group()
    profiles.add_argument("--profile", type=Path, help=text["profile"])
    profiles.add_argument("--init-profile", type=Path, help=text["init-profile"])
    cli.add_argument("--verifier", type=Path, help=text["verifier"])
    cli.add_argument("--pool", type=Path, help=text["pool"])
    cli.add_argument("--no-discovery", action="store_true", help=text["no-discovery"])
    cli.add_argument("--runner", type=Path, help=text["runner"])
    cli.add_argument("--v5-db", type=Path, help=text["v5-db"])
    cli.add_argument("--v5-project", help=text["v5-project"])
    cli.add_argument("--port", type=int, default=0, help=text["port"])
    cli.add_argument("--open", action="store_true", help=text["open"])
    if driver_factory:
        cli.add_argument("--connection", required=True, type=Path, help=text["connection"])
    return cli
