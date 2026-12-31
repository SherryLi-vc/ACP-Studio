import unittest

from adapters.errors import error_payload


class ErrorPayloadTests(unittest.TestCase):
    def test_exact_builtin_match(self):
        message = "状态已变化，请刷新后重试"
        self.assertEqual(
            error_payload(message),
            {"error": message, "code": "STALE_STATE", "params": {}},
        )

    def test_check_failed_valid_range(self):
        for index in range(1, 17):
            message = f"第 {index} 条检查未通过，请查看文件并退回修正"
            with self.subTest(index=index):
                self.assertEqual(
                    error_payload(message),
                    {
                        "error": message,
                        "code": "CHECK_FAILED",
                        "params": {"index": index},
                    },
                )

    def test_check_failed_invalid_counts(self):
        for count in ("0", "17", "01", "001", "-1", "１", "1.0", "999"):
            message = f"第 {count} 条检查未通过，请查看文件并退回修正"
            with self.subTest(count=count):
                self.assertEqual(
                    error_payload(message),
                    {"error": message, "code": "UNKNOWN", "params": {}},
                )

    def test_unknown_and_no_substring_matches(self):
        messages = (
            "",
            "something else",
            "前缀状态已变化，请刷新后重试",
            "状态已变化，请刷新后重试后缀",
            "第 1 条检查未通过，请查看文件并退回修正。",
        )
        for message in messages:
            with self.subTest(message=message):
                self.assertEqual(
                    error_payload(message),
                    {"error": message, "code": "UNKNOWN", "params": {}},
                )

    def test_english_locale_preserves_original_error(self):
        message = "任务不存在"
        self.assertEqual(
            error_payload(message, locale="en"),
            {"error": message, "code": "MISSING_TASK", "params": {}},
        )


if __name__ == "__main__":
    unittest.main()
