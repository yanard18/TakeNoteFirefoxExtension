import base64
import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HOST = Path(__file__).resolve().parents[1] / "native" / "host.py"


class HostTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        # Never read or write the real config.json from a test.
        self.env = {"TAKENOTE_CONFIG": str(self.root / "config.json")}

    def tearDown(self):
        self.tmp.cleanup()

    def send(self, message):
        body = json.dumps(message).encode("utf-8")
        result = subprocess.run(
            [sys.executable, str(HOST)],
            input=struct.pack("=I", len(body)) + body,
            capture_output=True,
            env={**os.environ, "TAKENOTE_DIR": str(self.root), **self.env},
            check=True,
        )
        length = struct.unpack("=I", result.stdout[:4])[0]
        return json.loads(result.stdout[4 : 4 + length])

    def note(self, url, title):
        return {"type": "note", "file": "youtube", "key": f"]({url})", "markdown": f"## [{title}]({url})\n\n"}

    def test_appends_once_and_keeps_hand_edits(self):
        self.assertEqual(self.send(self.note("https://a/1", "Çalışma 🎵")), {"ok": True, "duplicate": False})
        path = self.root / "youtube.md"
        with path.open("a", encoding="utf-8") as f:
            f.write("my own remark")
        self.assertTrue(self.send(self.note("https://a/1", "again"))["duplicate"])
        self.send(self.note("https://a/2", "Second"))
        self.assertEqual(
            path.read_text(encoding="utf-8"),
            "# Saved youtube\n\n## [Çalışma 🎵](https://a/1)\n\nmy own remark\n\n## [Second](https://a/2)\n\n",
        )

    def test_images_are_not_overwritten_or_duplicated(self):
        def image(data):
            return self.send({"type": "image", "name": "cat.png", "data": base64.b64encode(data).decode()})

        self.assertEqual(image(b"one")["name"], "cat.png")
        self.assertEqual(image(b"two")["name"], "cat-2.png")
        self.assertEqual(image(b"one"), {"ok": True, "duplicate": True, "name": "cat.png"})
        self.assertEqual((self.root / "images" / "cat.png").read_bytes(), b"one")

    def test_address_variations_are_duplicates(self):
        self.send(self.note("https://www.site.com/post/?b=2&a=1", "t"))
        for url in [
            "http://site.com/post?a=1&b=2",
            "https://SITE.com/post?a=1&b=2#comments",
            "https://site.com/post?a=1&b=2&utm_source=x",
        ]:
            self.assertTrue(self.send(self.note(url, "t"))["duplicate"], url)
        for url in ["https://site.com/post?a=2&b=2", "https://site.com/Post?a=1&b=2", "https://site.com/post?a=1&b=2#/other"]:
            self.assertFalse(self.send(self.note(url, "t"))["duplicate"], url)

    def test_hash_list_remembers_moved_and_removed_items(self):
        image = {"type": "image", "name": "cat.png", "data": base64.b64encode(b"cat").decode()}
        self.send(image)
        self.send(self.note("https://a/1", "t"))
        (self.root / "images" / "cat.png").unlink()
        (self.root / "youtube.md").unlink()
        self.assertEqual(self.send(image), {"ok": True, "duplicate": True, "name": "cat.png"})
        self.assertTrue(self.send(self.note("https://a/1", "t"))["duplicate"])
        self.assertFalse((self.root / "youtube.md").exists())

    def test_hash_list_is_built_from_existing_files(self):
        (self.root / "images" / "sorted").mkdir(parents=True)
        (self.root / "images" / "sorted" / "old.png").write_bytes(b"old")
        (self.root / "pages.md").write_text("## [Old](https://a/old)\n", encoding="utf-8")
        self.send(self.note("https://a/new", "t"))
        (self.root / "pages.md").unlink()
        self.assertTrue(self.send(self.note("https://a/old", "t"))["duplicate"])
        image = {"type": "image", "name": "x.png", "data": base64.b64encode(b"old").decode()}
        self.assertEqual(self.send(image)["name"], "old.png")

    def test_changing_the_folder(self):
        self.env["TAKENOTE_DIR"] = ""  # use the configured folder
        target = str(self.root / "Notlar ğ" / "refs")
        self.assertEqual(self.send({"type": "set_folder", "folder": f'"{target}"'})["folder"], target)
        self.assertEqual(self.send({"type": "get_folder"})["folder"], target)
        self.send(self.note("https://a/1", "t"))
        self.assertTrue((Path(target) / "youtube.md").exists())
        self.assertFalse(self.send({"type": "set_folder", "folder": "relative/path"})["ok"])
        self.assertEqual(self.send({"type": "get_folder"})["folder"], target)

    def test_rejects_bad_names(self):
        self.assertFalse(self.send({**self.note("u", "t"), "file": "../x"})["ok"])
        self.assertFalse(self.send({"type": "image", "name": "run.bat", "data": ""})["ok"])


if __name__ == "__main__":
    unittest.main()
