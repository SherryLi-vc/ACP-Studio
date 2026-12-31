import re

_MESSAGES = {
    "状态已变化，请刷新后重试": "STALE_STATE",
    "输入版本已变化": "STALE_INPUT",
    "任务验收依据已变化，请重新核对": "STALE_REVIEW",
    "当前提交已变化，请重新核对": "STALE_SUBMISSION",
    "页面版本已变化，请刷新后重试": "STALE_BUILD",
    "约定或验收输入已变化": "STALE_CONTRACT",
    "请从启动入口重新连接": "SESSION_REQUIRED",
    "本次启动已绑定另一个浏览器。可在启动窗口停止后重新打开。": "SESSION_TAKEN",
    "只读入口不接受操作": "READ_ONLY",
    "请补全必填内容并检查长度": "REQUIRED",
    "请求字段无效，请检查格式": "INVALID_REQUEST",
    "执行器退出异常": "RUNNER_FAILED",
    "服务未完成操作，请检查本机数据目录": "SERVICE_FAILED",
    "成员名称或目录重复": "DUPLICATE_ROLE",
    "分工重复，请区分任务目标": "DUPLICATE_TASK",
    "检查配置无效": "INVALID_RULE",
    "任务不存在": "MISSING_TASK",
    "项目当前不允许执行，请刷新状态": "PROJECT_STOPPED",
}


def error_payload(message, locale="zh-CN"):
    code = _MESSAGES.get(message, "UNKNOWN")
    params = {}
    match = re.fullmatch(
        r"第 ([1-9]|1[0-6]) 条检查未通过，请查看文件并退回修正", message
    )
    if match:
        code = "CHECK_FAILED"
        params = {"index": int(match.group(1))}
    return {"error": message, "code": code, "params": params}
