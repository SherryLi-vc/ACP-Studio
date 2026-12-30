"""Pure versioned handoff view for the local project panel.

Computes the state of every consumed input edge (upstream task -> downstream
task) within one trusted project scope. ``CURRENT`` describes only the exact
direct input commit; it is never product signoff nor execution authorization.
No IO, config, execution or credentials; input is never mutated.
"""

import graphlib
import re

_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
_SHA64 = re.compile(r"[0-9a-f]{64}")

_STATES = frozenset(("SUBMITTED", "ACCEPTED", "INTEGRATED"))
_FIELDS = frozenset(("project_id", "task_id", "owner", "state", "revision",
                     "commit", "inputs"))


def _is_id(value):
    return isinstance(value, str) and _ID.fullmatch(value) is not None


def _is_commit(value):
    return isinstance(value, str) and _SHA64.fullmatch(value) is not None


def project_links(project_id, records):
    """Return the list of consumed input edges for ``project_id``.

    Each edge is a fresh dict ``{upstream, downstream, source_owner,
    target_owner, expected, actual, status}`` sorted by downstream then
    upstream. Status is MISSING (upstream absent), STALE (commit mismatch),
    PENDING (match but upstream SUBMITTED) or CURRENT (exact upstream
    ACCEPTED/INTEGRATED). Raises ValueError on any invalid input.
    """
    if not _is_id(project_id):
        raise ValueError("invalid project_id")
    if not isinstance(records, list):
        raise ValueError("records must be a list")

    by_task = {}
    edges = []  # (upstream, downstream, expected)
    for record in records:
        if not isinstance(record, dict) or set(record) != _FIELDS:
            raise ValueError("record must have exactly the expected fields")
        if record["project_id"] != project_id:
            raise ValueError("cross-project record")
        if not _is_id(record["task_id"]):
            raise ValueError("invalid task_id")
        if record["task_id"] in by_task:
            raise ValueError("duplicate task_id")
        if not isinstance(record["owner"], str) or \
                not _is_id(record["owner"]):
            raise ValueError("invalid owner")
        if not isinstance(record["state"], str) or \
                record["state"] not in _STATES:
            raise ValueError("invalid state")
        revision = record["revision"]
        if isinstance(revision, bool) or not isinstance(revision, int) \
                or revision <= 0:
            raise ValueError("invalid revision")
        if not _is_commit(record["commit"]):
            raise ValueError("invalid commit")
        inputs = record["inputs"]
        if not isinstance(inputs, dict):
            raise ValueError("inputs must be a mapping")
        for upstream, expected in inputs.items():
            if not _is_id(upstream):
                raise ValueError("invalid upstream task_id")
            if not _is_commit(expected):
                raise ValueError("invalid expected commit")
            if upstream == record["task_id"]:
                raise ValueError("self edge")
            edges.append((upstream, record["task_id"], expected))
        by_task[record["task_id"]] = record

    # Cycles among present records only; absent upstreams are MISSING.
    graph = {}
    for upstream, downstream, _ in edges:
        if upstream in by_task:
            graph.setdefault(downstream, set()).add(upstream)
    try:
        # static_order() is lazy; consume it so CycleError is raised here.
        tuple(graphlib.TopologicalSorter(graph).static_order())
    except graphlib.CycleError as exc:
        raise ValueError("cycle among handoff records") from exc

    links = []
    for upstream, downstream, expected in sorted(
            edges, key=lambda e: (e[1], e[0])):
        source = by_task.get(upstream)
        target = by_task[downstream]
        if source is None:
            source_owner, actual, status = None, None, "MISSING"
        else:
            source_owner, actual = source["owner"], source["commit"]
            if actual != expected:
                status = "STALE"
            elif source["state"] == "SUBMITTED":
                status = "PENDING"
            else:
                status = "CURRENT"
        links.append({"upstream": upstream, "downstream": downstream,
                      "source_owner": source_owner,
                      "target_owner": target["owner"],
                      "expected": expected, "actual": actual,
                      "status": status})
    return links
