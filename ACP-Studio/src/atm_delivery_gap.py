"""Classify delivery gaps for terminal, non-deadline blocked ACP tasks."""

_KEYS = frozenset(("terminal", "receipt", "handoff", "verified"))
_STATES = frozenset(("PRESENT", "ABSENT", "UNKNOWN"))


def classify(facts: dict) -> str:
    """Return the delivery triage action for trusted, pre-read task facts."""
    if type(facts) is not dict:
        raise ValueError("facts must be an exact dict")
    if any(type(key) is not str for key in facts):
        raise ValueError("fact keys must be exact strings")
    if set(facts) != _KEYS:
        raise ValueError("facts must contain exactly the required keys")

    terminal = facts["terminal"]
    if type(terminal) is not bool:
        raise ValueError("terminal must be an exact bool")
    for key in ("receipt", "handoff", "verified"):
        value = facts[key]
        if type(value) is not str or value not in _STATES:
            raise ValueError(f"{key} must be PRESENT, ABSENT, or UNKNOWN")

    if not terminal or any(
        facts[key] == "UNKNOWN" for key in ("receipt", "handoff", "verified")
    ):
        return "UNKNOWN"
    if facts["handoff"] == "PRESENT":
        return "RECONCILE"
    if facts["receipt"] == "PRESENT":
        if facts["verified"] == "PRESENT":
            return "CHECK_DELIVERY"
        return "CHECK_RECEIPT"
    if facts["verified"] == "PRESENT":
        return "RECONCILE"
    return "NO_RECEIPT"
