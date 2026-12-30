import copy
import itertools
import unittest

from src.atm_dag import inspect_dag


def task(task_id, deps=(), state="READY", project_id="project"):
    return {
        "project_id": project_id,
        "task_id": task_id,
        "deps": list(deps),
        "state": state,
    }


class InspectDagTests(unittest.TestCase):
    def test_empty_project_is_valid(self):
        self.assertEqual(inspect_dag("project", []), {"ready": [], "waiting": []})

    def test_ready_requires_all_direct_and_transitive_predecessors_complete(self):
        tasks = [
            task("leaf", ["middle"]),
            task("root", state="INTEGRATED"),
            task("middle", ["root"], state="ACCEPTED"),
            task("other-root", state="ACCEPTED"),
            task("other-leaf", ["other-root"]),
        ]
        self.assertEqual(
            inspect_dag("project", tasks),
            {"ready": ["leaf", "other-leaf"], "waiting": []},
        )

    def test_ready_tasks_with_incomplete_predecessors_wait(self):
        tasks = [
            task("running", state="RUNNING"),
            task("direct", ["running"]),
            task("ready-predecessor"),
            task("transitive", ["ready-predecessor"]),
            task("submitted", state="SUBMITTED"),
            task("submitted-child", ["submitted"]),
        ]
        self.assertEqual(
            inspect_dag("project", tasks),
            {
                "ready": ["ready-predecessor"],
                "waiting": ["direct", "submitted-child", "transitive"],
            },
        )

    def test_accepted_descendant_does_not_hide_unaccepted_ancestor(self):
        tasks = [
            task("ancestor", state="READY"),
            task("accepted-descendant", ["ancestor"], state="ACCEPTED"),
            task("candidate", ["accepted-descendant"]),
        ]
        self.assertEqual(
            inspect_dag("project", tasks),
            {"ready": ["ancestor"], "waiting": ["candidate"]},
        )

    def test_submitted_never_qualifies_as_a_complete_predecessor(self):
        tasks = [
            task("submitted", state="SUBMITTED"),
            task("accepted-child", ["submitted"], state="ACCEPTED"),
            task("candidate", ["accepted-child"]),
        ]
        result = inspect_dag("project", tasks)
        self.assertEqual(result, {"ready": [], "waiting": ["candidate"]})
        self.assertNotIn("submitted", result["ready"])

    def test_only_ready_tasks_are_reported(self):
        states = [
            "CLAIMED",
            "RUNNING",
            "SUBMITTED",
            "ACCEPTED",
            "INTEGRATED",
            "BLOCKED",
            "CHANGES_REQUESTED",
            "UNCERTAIN",
            "NEEDS_MASTER",
        ]
        tasks = [task(state, state=state) for state in states]
        self.assertEqual(inspect_dag("project", tasks), {"ready": [], "waiting": []})

    def test_long_chain_is_processed_iteratively(self):
        length = 1205
        tasks = [task("n0000", state="INTEGRATED")]
        for index in range(1, length - 1):
            tasks.append(
                task(f"n{index:04d}", [f"n{index - 1:04d}"], state="ACCEPTED")
            )
        tasks.append(task(f"n{length - 1:04d}", [f"n{length - 2:04d}"]))
        tasks.reverse()
        self.assertEqual(
            inspect_dag("project", tasks),
            {"ready": [f"n{length - 1:04d}"], "waiting": []},
        )

    def test_long_chain_fails_closed_after_incomplete_ancestor(self):
        length = 1205
        tasks = [task("n0000")]
        for index in range(1, length):
            tasks.append(
                task(f"n{index:04d}", [f"n{index - 1:04d}"], state="ACCEPTED")
            )
        tasks.append(task("candidate", [f"n{length - 1:04d}"]))
        self.assertEqual(
            inspect_dag("project", tasks),
            {"ready": ["n0000"], "waiting": ["candidate"]},
        )

    def test_permutations_have_identical_sorted_results(self):
        tasks = [
            task("z-root", state="INTEGRATED"),
            task("a-accepted", ["z-root"], state="ACCEPTED"),
            task("m-ready", ["a-accepted"]),
            task("b-blocked", state="BLOCKED"),
            task("y-waiting", ["b-blocked"]),
            task("c-independent"),
        ]
        expected = {"ready": ["c-independent", "m-ready"], "waiting": ["y-waiting"]}
        for permutation in itertools.permutations(tasks):
            with self.subTest(order=[item["task_id"] for item in permutation]):
                self.assertEqual(inspect_dag("project", list(permutation)), expected)

    def test_input_is_not_mutated(self):
        tasks = [
            task("root", state="ACCEPTED"),
            task("child", ["root"]),
            task("blocked-child", ["child"]),
        ]
        original = copy.deepcopy(tasks)
        inspect_dag("project", tasks)
        self.assertEqual(tasks, original)

    def test_identifier_boundaries_are_accepted(self):
        longest = "a" + "Z_-" * 21
        self.assertEqual(len(longest), 64)
        tasks = [
            task("0", state="INTEGRATED"),
            task(longest, ["0"]),
        ]
        self.assertEqual(
            inspect_dag("project", tasks), {"ready": [longest], "waiting": []}
        )

    def test_invalid_project_ids_are_rejected(self):
        for project_id in [None, 1, "", "a" * 65, "_bad", "-bad", "a.b", "a b", "é"]:
            with self.subTest(project_id=project_id), self.assertRaises(ValueError):
                inspect_dag(project_id, [])

    def test_non_list_task_collections_are_rejected(self):
        for tasks in [None, (), {}, "tasks", {1, 2}]:
            with self.subTest(tasks=tasks), self.assertRaises(ValueError):
                inspect_dag("project", tasks)

    def test_malformed_task_records_are_rejected(self):
        valid = task("valid")
        malformed = [
            None,
            [],
            "task",
            {key: value for key, value in valid.items() if key != "state"},
            {**valid, "extra": True},
        ]
        for record in malformed:
            with self.subTest(record=record), self.assertRaises(ValueError):
                inspect_dag("project", [record])

    def test_invalid_task_and_dependency_ids_are_rejected(self):
        bad_ids = [None, 1, "", "a" * 65, "_bad", "-bad", "a.b", "a b", "é"]
        for bad_id in bad_ids:
            with self.subTest(field="task_id", value=bad_id), self.assertRaises(ValueError):
                inspect_dag("project", [task(bad_id)])
            with self.subTest(field="deps", value=bad_id), self.assertRaises(ValueError):
                inspect_dag("project", [task("root"), task("child", [bad_id])])

    def test_non_list_dependencies_are_rejected(self):
        for deps in [None, (), {}, "root", {1, 2}]:
            record = task("child")
            record["deps"] = deps
            with self.subTest(deps=deps), self.assertRaises(ValueError):
                inspect_dag("project", [record])

    def test_invalid_states_are_rejected(self):
        for state in [None, "", "ready", "DONE", 1, [], {}, set()]:
            with self.subTest(state=state), self.assertRaises(ValueError):
                inspect_dag("project", [task("node", state=state)])

    def test_duplicate_nodes_and_edges_are_rejected(self):
        invalid_batches = [
            [task("same"), task("same", state="BLOCKED")],
            [task("root"), task("child", ["root", "root"])],
        ]
        for tasks in invalid_batches:
            with self.subTest(tasks=tasks), self.assertRaises(ValueError):
                inspect_dag("project", tasks)

    def test_missing_self_and_cross_project_references_are_rejected(self):
        invalid_batches = [
            [task("child", ["missing"])],
            [task("self", ["self"])],
            [task("node", project_id="other")],
        ]
        for tasks in invalid_batches:
            with self.subTest(tasks=tasks), self.assertRaises(ValueError):
                inspect_dag("project", tasks)

    def test_cycles_are_rejected_including_disconnected_cycles(self):
        invalid_batches = [
            [task("a", ["b"]), task("b", ["a"])],
            [
                task("root", state="INTEGRATED"),
                task("ready", ["root"]),
                task("a", ["c"]),
                task("b", ["a"]),
                task("c", ["b"]),
            ],
        ]
        for tasks in invalid_batches:
            with self.subTest(tasks=tasks), self.assertRaises(ValueError):
                inspect_dag("project", tasks)


if __name__ == "__main__":
    unittest.main()
