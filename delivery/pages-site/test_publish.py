"""Publisher rejects changed artifact bytes and preserves an explicit rollback."""
import hashlib
import io
import json
import os
import pathlib
import runpy
import tarfile
import tempfile
import unittest
import urllib.error
from unittest.mock import patch

SCRIPT = pathlib.Path(__file__).with_name("publish.py").read_text(encoding="utf-8")
SHA = "a" * 40
TAG = "pages-" + SHA
REPOSITORY = "lithdoo-labs/lrss-msc"
LEGACY_REPOSITORY = "lithdoo-labs/adventure-island"
ORIGIN = "https://lithdoo-labs.github.io"
RELEASE = {"draft": False, "tag_name": TAG, "assets": [
    {"name": name, "browser_download_url": "https://download.example/" + name}
    for name in ["pages-site.tgz", "pages-site.tgz.sha256"]]}


def archive(tamper=False, repository=REPOSITORY):
    files = {name: b"fixture" for name in ["index.html", ".nojekyll", ".well-known/assetlinks.json", "pwa/adventure-island/index.html"]}
    for product in ["world-travel", "boss-battle"]:
        files["twa/" + product + ".apk"] = b"fixture"
        for name in ["index.html", "window.js", "session-worker.js", "worker-runner.js", "service-worker.js", "generation.json", "installation-bundle.json", "installation-launch.json", "manifest.json", "icons/icon-192.png", "icons/icon-512.png", "bootstrap.js"]:
            files["pwa/" + product + "/" + name] = b"fixture"
    manifest = {"sourceSha": SHA, "sourceRepository": repository, "origin": ORIGIN,
                "files": {name: {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()} for name, data in files.items()}}
    files["release.json"] = json.dumps(manifest).encode()
    if tamper:
        files["pwa/world-travel/window.js"] = b"modified"
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as tar:
        for name, data in files.items():
            info = tarfile.TarInfo("./" + name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    return output.getvalue()


class PublisherTest(unittest.TestCase):
    def execute(self, folder, *, tamper=False, already=False, wanted="", repository=REPOSITORY):
        content = archive(tamper, repository)
        def respond(request, **kwargs):
            url = request.full_url
            if url == ORIGIN + "/.deployment.json":
                if not already:
                    raise urllib.error.HTTPError(url, 404, "Not found", {}, None)
                value = {"latestSeenRelease": TAG, "sourceSha": "b" * 40}
            elif url.endswith("releases?per_page=100"):
                value = [RELEASE]
            elif url.endswith("releases/tags/" + TAG):
                value = RELEASE
            elif "/compare/" in url:
                value = {"status": "identical"}
            elif "/actions/" in url:
                value = {"workflow_runs": [{"head_branch": "main", "status": "completed", "conclusion": "success"}]}
            elif url.endswith(".sha256"):
                return io.BytesIO((hashlib.sha256(content).hexdigest() + "  pages-site.tgz\n").encode())
            elif url.endswith(".tgz"):
                return io.BytesIO(content)
            else:
                raise AssertionError(url)
            return io.BytesIO(json.dumps(value).encode())
        script = folder / "publish.py"
        script.write_text(SCRIPT, encoding="utf-8")
        with patch.dict(os.environ, {"GH_TOKEN": "test-only", "SOURCE_SHA": wanted, "GITHUB_OUTPUT": str(folder / "output")}), patch("urllib.request.urlopen", respond):
            runpy.run_path(str(script), run_name="__main__")

    def test_valid_complete_artifact(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            self.execute(root)
            self.assertEqual(json.loads((root / "site/.deployment.json").read_text())["sourceSha"], SHA)
            self.assertIn("changed=true", (root / "output").read_text())

    def test_changed_bytes_rejected_before_writing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            with self.assertRaises(AssertionError):
                self.execute(root, tamper=True)
            self.assertFalse((root / "site").exists())

    def test_scheduled_check_preserves_rollback(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            with self.assertRaises(SystemExit) as exit:
                self.execute(root, already=True)
            self.assertEqual(exit.exception.code, 0)
            self.assertFalse((root / "site").exists())
            self.assertEqual((root / "output").read_text(), "changed=false\n")

    def test_explicit_selection_republishes(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            self.execute(root, already=True, wanted=SHA)
            self.assertTrue((root / "site/release.json").exists())

    def test_release_recorded_before_repository_rename_still_republishes(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            self.execute(root, already=True, wanted=SHA, repository=LEGACY_REPOSITORY)
            self.assertTrue((root / "site/release.json").exists())

    def test_other_source_repository_rejected_before_writing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            with self.assertRaises(AssertionError):
                self.execute(root, wanted=SHA, repository="lithdoo-labs/another-repository")
            self.assertFalse((root / "site").exists())


if __name__ == "__main__":
    unittest.main()
