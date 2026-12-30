"""Conservative, read-only dependency admission for one project batch."""

import re
from graphlib import CycleError, TopologicalSorter


_IDENTIFIER = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}", re.ASCII)
_FIELDS = frozenset({"project_id", "task_id", "deps", "state"})
_STATES = frozenset(
    {
        "READY",
        "CLAIMED",
        "RUNNING",
        "SUBMITTED",
        "ACCEPTED",
        "INTEGRATED",
        "BLOCKED",
        "CHANGES_REQUESTED",
        "UNCERTAIN",
        "NEEDS_MASTER",
    }
)
_COMPLETE_STATES = frozenset({"ACCEPTED", "INTEGRATED"})


def _validate_identifier(value, field):
    if not isinstance(value, str) or _IDENTIFIER.fullmatch(value) is None:
        raise ValueError(f"invalid {field}: {value!r}")


def inspect_dag(project_id, tasks):
    """Return sorted READY admissions without changing the supplied batch.

    A node is completely resolved only when it and every predecessor are
    ACCEPTED or INTEGRATED. Propagating that property in topological order
    makes admission fail closed across arbitrarily deep dependency chains.
    """
    _validate_identifier(project_id, "project_id")
    if not isinstance(tasks, list):
        raise ValueError("tasks must be a list")

    by_id = {}
    for record in tasks:
        if not isinstance(record, dict) or set(record) != _FIELDS:
            raise ValueError("each task must be a dict with exactly four fields")

        task_id = record["task_id"]
        record_project_id = record["project_id"]
        deps = record["deps"]
        state = record["state"]

        _validate_identifier(task_id, "task_id")
        _validate_identifier(record_project_id, "task project_id")
        if record_project_id != project_id:
            raise ValueError("cross-project task record")
        if task_id in by_id:
            raise ValueError(f"duplicate task_id: {task_id!r}")
        if not isinstance(deps, list):
            raise ValueError("deps must be a list")
        if not isinstance(state, str) or state not in _STATES:
            raise ValueError(f"invalid state: {state!r}")

        seen_deps = set()
        for dependency_id in deps:
            _validate_identifier(dependency_id, "dependency task_id")
            if dependency_id == task_id:
                raise ValueError(f"self dependency: {task_id!r}")
            if dependency_id in seen_deps:
                raise ValueError(f"duplicate dependency: {dependency_id!r}")
            seen_deps.add(dependency_id)

        by_id[task_id] = record

    for task_id, record in by_id.items():
        for dependency_id in record["deps"]:
            if dependency_id not in by_id:
                raise ValueError(
                    f"missing dependency {dependency_id!r} for task {task_id!r}"
                )

    sorter = TopologicalSorter()
    for task_id, record in by_id.items():
        sorter.add(task_id, *record["deps"])
    try:
        order = tuple(sorter.static_order())
    except CycleError as exc:
        raise ValueError("task dependency graph contains a cycle") from exc

    complete = {}
    for task_id in order:
        record = by_id[task_id]
        complete[task_id] = record["state"] in _COMPLETE_STATES and all(
            complete[dependency_id] for dependency_id in record["deps"]
        )

    ready = []
    waiting = []
    for task_id in sorted(by_id):
        record = by_id[task_id]
        if record["state"] != "READY":
            continue
        if all(complete[dependency_id] for dependency_id in record["deps"]):
            ready.append(task_id)
        else:
            waiting.append(task_id)

    return {"ready": ready, "waiting": waiting}
