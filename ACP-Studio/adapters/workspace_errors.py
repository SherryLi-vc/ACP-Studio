"""Workspace chat and materials error localization."""

_TABLE = (
    ("请检查内容和长度", "WORKSPACE_CONTENT_LENGTH_INVALID",
     "Please check the content and its length"),
    ("搜索条件无效", "WORKSPACE_SEARCH_FILTER_INVALID",
     "The search criteria are invalid"),
    ("筛选类型错误", "WORKSPACE_FILTER_TYPE_INVALID",
     "The filter type is invalid"),
    ("找不到本项目会话", "WORKSPACE_PROJECT_SESSION_NOT_FOUND",
     "The project session cannot be found"),
    ("分页位置失效", "WORKSPACE_PAGE_CURSOR_EXPIRED",
     "The pagination position is no longer valid"),
    ("该工位没有此素材权限", "WORKSPACE_SEAT_MATERIAL_FORBIDDEN",
     "This seat has no permission for this material"),
    ("素材缺失或内容变化", "WORKSPACE_MATERIAL_MISSING_OR_CHANGED",
     "The material is missing or its content has changed"),
    ("请先关联上一阶段，确认前可选择成果",
     "WORKSPACE_STAGE_LINK_REQUIRED",
     "Link the previous stage first; results can be chosen before confirmation"),
    ("外部历史交付须在原项目重新核实",
     "WORKSPACE_EXTERNAL_DELIVERY_REVERIFY",
     "External historical deliveries must be re-verified in the original project"),
    ("上阶段已换版，请重新核对来源", "WORKSPACE_STAGE_REVISED",
     "The previous stage was revised; please re-check the source"),
    ("约束超过 16 KiB，请改用单席任务卡",
     "WORKSPACE_CONSTRAINT_TOO_LARGE",
     "Constraints exceed 16 KiB; please use a single-seat task card"),
    ("项目索引无法校验原记录", "WORKSPACE_INDEX_RECORD_UNVERIFIABLE",
     "The project index cannot verify the original record"),
    ("增量游标无效", "WORKSPACE_DELTA_CURSOR_INVALID",
     "Refresh the conversation to load new messages."),
    ("没有该会话权限", "WORKSPACE_SESSION_FORBIDDEN",
     "You do not have permission for this session"),
    ("会话已归档或目标已变更", "WORKSPACE_SESSION_ARCHIVED_OR_CHANGED",
     "The session is archived or its target has changed"),
    ("会话操作无效", "WORKSPACE_SESSION_ACTION_INVALID",
     "The session action is invalid"),
    ("仅在任务书确认前可调整原始素材",
     "WORKSPACE_MATERIAL_ADJUST_WINDOW_CLOSED",
     "Raw materials can only be adjusted before the task brief is confirmed"),
    ("请使用不含目录的文件名", "WORKSPACE_FILENAME_HAS_DIRECTORY",
     "Please use a file name without directories"),
    ("分组标签或置顶值无效", "WORKSPACE_GROUP_PIN_VALUE_INVALID",
     "The group tag or pinned value is invalid"),
    ("未授权的输入", "WORKSPACE_INPUT_UNAUTHORIZED",
     "Unauthorized input"),
    ("必需信息超过任务卡上限", "WORKSPACE_TASK_CARD_LIMIT_EXCEEDED",
     "Required information exceeds the task card limit"),
    ("会话范围无效", "WORKSPACE_SESSION_SCOPE_INVALID",
     "The session scope is invalid"),
    ("会话页无效", "WORKSPACE_SESSION_PAGE_INVALID",
     "The session page is invalid"),
    ("请选择有效工位", "WORKSPACE_SEAT_SELECTION_INVALID",
     "Select a member of this project."),
    ("请先归档不用的讨论", "WORKSPACE_STALE_DISCUSSIONS_OPEN",
     "Please archive unused discussions first"),
    ("计划已变，请重新选择成员", "WORKSPACE_PLAN_CHANGED",
     "The plan changed. Select the team again."),
    ("会话版本失效", "WORKSPACE_SESSION_VERSION_EXPIRED",
     "The session version is no longer valid"),
    ("已读位置无效", "WORKSPACE_READ_POSITION_INVALID",
     "Refresh the chat to update your reading position."),
    ("收件人不属于本会话", "WORKSPACE_RECIPIENT_NOT_MEMBER",
     "The recipient does not belong to this session"),
    ("只能绑定尚未关联的任务会话",
     "WORKSPACE_SESSION_ALREADY_LINKED",
     "Only task sessions not yet linked can be bound"),
    ("仅填外部名称和会话编号", "WORKSPACE_EXTERNAL_FIELDS_ONLY",
     "Enter only the external name and session number"),
    ("该会话已绑定其他任务", "WORKSPACE_SESSION_BOUND_ELSEWHERE",
     "This session is already bound to another task"),
    ("有新消息，请阅读最新内容再交接",
     "WORKSPACE_UNREAD_MESSAGES_BEFORE_HANDOFF",
     "Read the new messages before handing off."),
    ("主会话按目标换版，任务会话按执行轮次换版",
     "WORKSPACE_REVISION_RULE_MISMATCH",
     "Main sessions are revised by target, task sessions by execution round"),
    ("本组已满 32 条，主控需提炼交接后另开窗口",
     "WORKSPACE_GROUP_FULL",
     "This group has 32 messages. Ask the lead to summarize them and start a new chat."),
    ("素材名重复或超过八份", "WORKSPACE_MATERIAL_NAME_DUPLICATE_OR_LIMIT",
     "A material name is duplicated or there are more than eight files"),
    ("素材限 4 MiB", "WORKSPACE_MATERIAL_TOO_LARGE",
     "Materials are limited to 4 MiB"),
    ("上传的素材摘要不符", "WORKSPACE_MATERIAL_DIGEST_MISMATCH",
     "The file changed during upload. Check the original file."),
    ("找不到该素材", "WORKSPACE_MATERIAL_NOT_FOUND",
     "The material cannot be found"),
    ("消息号冲突", "WORKSPACE_MESSAGE_ID_CONFLICT",
     "There is a message number conflict"),
    ("上阶段未交付该文件", "WORKSPACE_STAGE_FILE_NOT_DELIVERED",
     "The previous stage did not deliver this file"),
)

_BY_MESSAGE = {zh: (code, en) for zh, code, en in _TABLE}


def workspace_error(message, locale='zh-CN'):
    """Localize a known workspace error message.

    Returns None for unknown or non-string input; otherwise a dict with
    error, code and empty params.
    """
    if not isinstance(message, str):
        return None
    entry = _BY_MESSAGE.get(message)
    if entry is None:
        return None
    code, english = entry
    text = english if locale == 'en' else message
    return {"error": text, "code": code, "params": {}}
