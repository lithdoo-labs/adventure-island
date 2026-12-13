"""Fetch one successful main release; validate every file before Pages upload."""
import hashlib, io, json, os, pathlib, re, tarfile, urllib.request, urllib.error
ROOT = pathlib.Path(__file__).resolve().parent
REPOSITORY = "lithdoo-labs/lrss-msc"
# Releases published before the repository was renamed record its previous name.
LEGACY_REPOSITORY = "lithdoo-labs/adventure-island"
ORIGIN = "https://lithdoo-labs.github.io"

def request(url, binary=False):
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    # The site token reads public source metadata; it has no source-repo write permission.
    if url.startswith("https://api.github.com/"):
        headers["Authorization"] = "Bearer " + os.environ["GH_TOKEN"]
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120) as response:
        data = response.read()
    return data if binary else json.loads(data)

def api(path):
    return request("https://api.github.com/repos/" + REPOSITORY + "/" + path)

wanted = os.environ.get("SOURCE_SHA", "")
if wanted and not re.fullmatch("[0-9a-f]{40}", wanted):
    raise ValueError("source_sha must be a full commit SHA")
latest = next((r for r in api("releases?per_page=100") if not r["draft"] and re.fullmatch("pages-[0-9a-f]{40}", r["tag_name"])), None)
assert latest is not None, "No qualified release exists yet"
try:
    live = request(ORIGIN + "/.deployment.json")
except urllib.error.HTTPError as error:
    if error.code != 404: raise
    live = {}
if not wanted and live.get("latestSeenRelease") == latest["tag_name"]:
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out: out.write("changed=false\n")
    print("Already processed this release; preserve the active deployment, including explicit rollback.")
    raise SystemExit(0)
releases = [api("releases/tags/pages-" + wanted)] if wanted else [latest]
release = next((r for r in releases if not r["draft"] and re.fullmatch("pages-[0-9a-f]{40}", r["tag_name"])), None)
if release is None:
    raise ValueError("No qualified Pages release exists yet")
sha = release["tag_name"][6:]
comparison = api("compare/" + sha + "...main")
assert comparison["status"] in ("ahead", "identical"), "Release is not on source main history"
runs = api("actions/workflows/pwa-ci.yml/runs?head_sha=" + sha + "&event=push&per_page=30")["workflow_runs"]
assert any(r["head_branch"] == "main" and r["status"] == "completed" and r["conclusion"] == "success" for r in runs), "Exact main commit has not passed release CI"
assets = {a["name"]: a for a in release["assets"]}
archive = request(assets["pages-site.tgz"]["browser_download_url"], binary=True)
checksum = request(assets["pages-site.tgz.sha256"]["browser_download_url"], binary=True).decode().strip().split()
assert len(checksum) == 2 and checksum[1] == "pages-site.tgz"
assert hashlib.sha256(archive).hexdigest() == checksum[0]
files = {}
with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
    for member in tar:
        name = member.name.removeprefix("./")
        if member.isdir():
            continue
        assert member.isfile() and not member.issym() and not member.islnk()
        path = pathlib.PurePosixPath(name)
        assert not path.is_absolute() and ".." not in path.parts and "\\" not in name and name not in files
        assert member.size < 1000000000
        files[name] = tar.extractfile(member).read()
assert sum(map(len, files.values())) < 1000000000
manifest = json.loads(files["release.json"])
assert manifest["sourceSha"] == sha and manifest["sourceRepository"] in (REPOSITORY, LEGACY_REPOSITORY) and manifest["origin"] == ORIGIN
assert set(files) == set(manifest["files"]) | {"release.json"}
allowed_root = {"index.html", ".nojekyll", ".well-known/assetlinks.json", "pwa/adventure-island/index.html"}
allowed_product = {"index.html", "window.js", "session-worker.js", "worker-runner.js", "service-worker.js", "generation.json", "installation-bundle.json", "installation-launch.json", "manifest.json", "icons/icon-192.png", "icons/icon-512.png"}
allowed = set(allowed_root)
for product, bootstrap in [("world-travel", "bootstrap.js"), ("boss-battle", "bootstrap.js")]:
    allowed |= {"pwa/" + product + "/" + n for n in allowed_product | {bootstrap}}
    allowed.add("twa/" + product + ".apk")
assert set(manifest["files"]) == allowed, "Unexpected or missing publishable files"
for name, identity in manifest["files"].items():
    assert len(files[name]) == identity["bytes"] and hashlib.sha256(files[name]).hexdigest() == identity["sha256"], name
output = ROOT / "site"
assert not output.exists(), "Publisher requires a fresh output directory"
for name, body in files.items():
    target = output / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(body)
(output / ".deployment.json").write_text(json.dumps({"sourceSha": sha, "latestSeenRelease": latest["tag_name"]}) + "\n", encoding="utf-8")
with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
    out.write("source_sha=" + sha + "\nchanged=true\n")
print(json.dumps({"sourceSha": sha, "files": len(files), "bytes": sum(map(len, files.values()))}))
