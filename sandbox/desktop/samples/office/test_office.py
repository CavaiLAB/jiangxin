"""在办公镜像中回归正式的 jx-office 命令。"""

import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from docx import Document
from openpyxl import load_workbook
from pptx import Presentation


class OfficeCliTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)

    def cli(self, *args, code=0, env=None):
        result = subprocess.run(
            ["jx-office", *args], cwd=self.work, env=env, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, code, result.stderr)
        return result.stdout

    def test_ledger_recalculates_uncached_formula(self):
        self.cli("generate", "xlsx", "ledger.xlsx")
        source = self.work / "ledger.xlsx"
        sheet = load_workbook(source)["生产台账"]
        self.assertEqual([sheet[cell].value for cell in ("B3", "B4", "B5")], [12, 30, "=SUM(B3:B4)"])
        self.assertIsNone(load_workbook(source, data_only=True).active["B5"].value)
        self.cli("export", "ledger.xlsx", "ledger.pdf")
        text = self.cli("inspect", "ledger.pdf")
        self.assertEqual(text.splitlines()[0], "pages: 1")
        self.assertRegex(text, r"(?m)^\s*合计[ \t]+42[ \t]*$")

    def test_editable_document_and_presentation(self):
        self.cli("generate", "docx", "record.docx")
        doc = Document(self.work / "record.docx")
        self.assertIn("生产交接记录", [p.text for p in doc.paragraphs])

        self.cli("generate", "pptx", "brief.pptx")
        deck = Presentation(self.work / "brief.pptx")
        titles = [s.text for s in deck.slides[0].shapes if s.has_text_frame]
        self.assertIn("生产进度简报", titles)

    def test_failed_exports_preserve_pdf(self):
        self.cli("generate", "xlsx", "ledger.xlsx")
        self.cli("export", "ledger.xlsx", "ledger.pdf")
        target = self.work / "ledger.pdf"
        previous = target.read_bytes()

        (self.work / "broken.xlsx").write_bytes(b"broken")
        self.cli("export", "broken.xlsx", "ledger.pdf", code=1)
        self.assertEqual(target.read_bytes(), previous)

        # 模拟转换器正常退出，却未在本次输出目录生成文件。
        converter = self.work / "libreoffice"
        converter.write_text("#!/bin/sh\nexit 0\n")
        converter.chmod(0o755)
        env = {**os.environ, "PATH": str(self.work) + os.pathsep + os.environ["PATH"]}
        self.cli("export", "ledger.xlsx", "ledger.pdf", code=1, env=env)
        self.assertEqual(target.read_bytes(), previous)

    def test_invalid_arguments(self):
        self.cli("generate", "xlsx", "ledger.pdf", code=2)
        self.cli("export", "ledger.txt", "ledger.pdf", code=2)
        self.cli("inspect", code=2)


if __name__ == "__main__":
    unittest.main()
