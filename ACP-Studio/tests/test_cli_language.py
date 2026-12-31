import io
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from adapters.cli_language import message, parser_for


class CliLanguageTests(unittest.TestCase):
    def parse(self, argv, driver=False):
        return parser_for(argv, driver).parse_args(argv)

    def help_text(self, argv):
        output = io.StringIO()
        with redirect_stdout(output), self.assertRaises(SystemExit) as stopped:
            self.parse(argv)
        self.assertEqual(stopped.exception.code, 0)
        return " ".join(output.getvalue().split())

    def test_defaults_and_flags(self):
        args = self.parse([])
        self.assertEqual(args.lang, "zh-CN")
        self.assertEqual(args.data, Path.home() / ".acp-studio-2.8.3")
        self.assertEqual(args.port, 0)
        self.assertFalse(args.open)
        self.assertFalse(args.no_discovery)
        self.assertFalse(hasattr(args, "connection"))
        args = self.parse(["--lang=en", "--open", "--no-discovery", "--port", "8080"])
        self.assertEqual((args.lang, args.port), ("en", 8080))
        self.assertTrue(args.open and args.no_discovery)
        self.assertEqual(self.parse(["--lang", "en"]).lang, "en")

    def test_paths_and_exclusive_profiles(self):
        args = self.parse(["--data", "d", "--observe", "o", "--event-map", "e", "--profile", "p"])
        self.assertEqual((args.data, args.observe, args.event_map, args.profile),
                         (Path("d"), Path("o"), Path("e"), Path("p")))
        with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            self.parse(["--profile", "a", "--init-profile", "b"])

    def test_driver_connection_is_required_path(self):
        with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            self.parse([], True)
        self.assertEqual(self.parse(["--connection", "link.json"], True).connection,
                         Path("link.json"))

    def test_localized_help_regardless_of_order(self):
        for argv in (["--lang", "en", "--help"], ["--help", "--lang=en"]):
            text = self.help_text(argv)
            self.assertIn("options:", text)
            self.assertIn("Show this help message and exit", text)
            self.assertIn("Trusted local programs only.", text)
        text = self.help_text(["-h"])
        self.assertIn("选项:", text)
        self.assertIn("显示帮助并退出", text)
        self.assertIn("仅可信本机程序。", text)

    def test_messages(self):
        expected = {
            "conflict": "请选择独立项目和外部连接，不能混用执行模式",
            "created": "已生成项目配置。编辑后使用 --profile 打开。",
            "invalid": "项目配置或数据源无效，请检查接入说明",
            "stop": "Control+C 停止",
        }
        for key, value in expected.items():
            self.assertEqual(message(key, "zh-CN"), value)
            self.assertTrue(message(key, "en"))


if __name__ == "__main__":
    unittest.main()
