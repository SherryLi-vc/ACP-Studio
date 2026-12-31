import unittest

from adapters.workspace_errors import workspace_error, _TABLE


class WorkspaceErrorsTest(unittest.TestCase):
    def test_table_integrity(self):
        import ast
        from pathlib import Path
        source = Path(__file__).resolve().parents[1] / 'src/workspace.py'
        tree = ast.parse(source.read_text(encoding='utf-8'))
        labels = {node.args[1].value for node in ast.walk(tree)
                  if isinstance(node, ast.Call) and getattr(node.func, 'id', '') == 'need'
                  and len(node.args) > 1 and isinstance(node.args[1], ast.Constant)}
        self.assertEqual(labels, {zh for zh, _, _ in _TABLE})
        self.assertEqual(len(labels), len(_TABLE))
        codes = [c for _, c, _ in _TABLE]
        self.assertEqual(len(codes), len(set(codes)))
        for code in codes:
            self.assertTrue(code.startswith("WORKSPACE_"))
            self.assertTrue(code.isupper() or code == code.upper())
            self.assertEqual(code, code.encode("ascii").decode("ascii"))

    def test_zh_default(self):
        out = workspace_error("素材限 4 MiB")
        self.assertEqual(out, {"error": "素材限 4 MiB",
                               "code": "WORKSPACE_MATERIAL_TOO_LARGE",
                               "params": {}})
        self.assertEqual(out, workspace_error("素材限 4 MiB", 'zh-CN'))

    def test_en_locale(self):
        for zh, code, en in _TABLE:
            out = workspace_error(zh, 'en')
            self.assertEqual(out["error"], en)
            self.assertEqual(out["code"], code)
            self.assertEqual(out["params"], {})
            self.assertEqual(out["error"], workspace_error(zh, 'en')["error"])

    def test_unknown_returns_none(self):
        self.assertIsNone(workspace_error("完全未知的消息"))
        self.assertIsNone(workspace_error("素材限 4 MiB "))
        self.assertIsNone(workspace_error(""))
        self.assertIsNone(workspace_error("素材限"))
        self.assertIsNone(workspace_error(None))
        self.assertIsNone(workspace_error(123))
        self.assertIsNone(workspace_error(["素材限 4 MiB"]))
        self.assertIsNone(workspace_error({"m": "素材限 4 MiB"}))

    def test_unsupported_locale_falls_back_to_original(self):
        for loc in ('fr-FR', 'ja', '', 'ZH-cn', 'en-US'):
            out = workspace_error("消息号冲突", loc)
            self.assertEqual(out["error"], "消息号冲突")
            self.assertEqual(out["code"], "WORKSPACE_MESSAGE_ID_CONFLICT")

    def test_stable_codes(self):
        self.assertEqual(workspace_error("找不到该素材")["code"],
                         "WORKSPACE_MATERIAL_NOT_FOUND")
        self.assertEqual(workspace_error("找不到本项目会话")["code"],
                         "WORKSPACE_PROJECT_SESSION_NOT_FOUND")


if __name__ == "__main__":
    unittest.main()
