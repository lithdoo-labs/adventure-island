import hashlib,json,subprocess,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class ReviewedBytesTests(unittest.TestCase):
    def test_reviewed_hashes_and_checkout_attributes(self):
        game=ROOT/'projects/world-travel'
        records=json.loads((game/'content/reviewed-text-bytes.json').read_text())['files']
        self.assertGreaterEqual(len(records),10)
        self.assertEqual(len({r["path"] for r in records}),len(records))
        for record in records:
            with self.subTest(path=record['path']):
                p=game/record['path']
                self.assertEqual(hashlib.sha256(p.read_bytes()).hexdigest(),record['sha256'])
                attr=subprocess.check_output(['git','check-attr','eol','--',p.relative_to(ROOT).as_posix()],cwd=ROOT).decode()
                self.assertTrue(attr.strip().endswith(': eol: crlf'),attr)
if __name__=='__main__':unittest.main()
