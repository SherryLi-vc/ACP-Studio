import unittest

from src.atm_delivery_gap import classify


def facts(**overrides):
    result = {
        "terminal": True,
        "receipt": "ABSENT",
        "handoff": "ABSENT",
        "verified": "ABSENT",
    }
    result.update(overrides)
    return result


class ClassifyTests(unittest.TestCase):
    def test_unknown_and_precedence(self):
        cases = [
            (facts(terminal=False), "UNKNOWN"),
            (facts(receipt="UNKNOWN"), "UNKNOWN"),
            (facts(handoff="PRESENT", receipt="PRESENT", verified="PRESENT"), "RECONCILE"),
            (facts(receipt="PRESENT", verified="PRESENT"), "CHECK_DELIVERY"),
        ]
        for supplied, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(classify(supplied), expected)

    def test_remaining_decisions(self):
        cases = [
            (facts(receipt="PRESENT"), "CHECK_RECEIPT"),
            (facts(verified="PRESENT"), "RECONCILE"),
            (facts(), "NO_RECEIPT"),
        ]
        for supplied, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(classify(supplied), expected)

    def test_invalid_shape_and_values(self):
        invalid = [
            None,
            {},
            facts(extra="ABSENT"),
            facts(terminal=1),
            facts(receipt=True),
            facts(handoff="present"),
            facts(verified=None),
        ]
        for supplied in invalid:
            with self.subTest(supplied=supplied):
                with self.assertRaises(ValueError):
                    classify(supplied)

    def test_rejects_subclasses_and_non_exact_keys(self):
        class DictSubclass(dict):
            pass

        class StringSubclass(str):
            pass

        invalid = [
            DictSubclass(facts()),
            facts(receipt=StringSubclass("PRESENT")),
            {StringSubclass("terminal"): True, "receipt": "ABSENT",
             "handoff": "ABSENT", "verified": "ABSENT"},
            {1: True, "receipt": "ABSENT", "handoff": "ABSENT", "verified": "ABSENT"},
        ]
        for supplied in invalid:
            with self.subTest(supplied=supplied):
                with self.assertRaises(ValueError):
                    classify(supplied)


if __name__ == "__main__":
    unittest.main()
