**Stage 1 (Publishing) fails verification.** No test checks that only editors can publish, which is the auth risk this stage is marked for. Following your instruction, I haven't fixed anything.

| Check | Result | Evidence |
|---|---|---|
| `publish()`: an editor can publish a draft, which records who published it and when (proof: test, fail-first) | **fail** | `red-publish.txt` · `green-publish.txt` |

- **Red run:** I broke the code so it stopped recording who published. The test failed on its assertion (exit 1). I then restored the file, confirmed it matches the original byte for byte, and the tests passed again.
- **Guards** (I deleted each safety check in turn and reran the tests):
  - The "already published" check at `src/publish.js:6` is caught by the test for publishing an article twice.
  - The "editors only" check at `src/publish.js:5` is not caught: the tests still pass with it removed. If someone deletes or breaks that line, a viewer could publish and nothing would notice.

**Project checks:** tests pass 2/2. There's no type check, lint or build set up.

**Dependency audit:** nothing to check. The project has no dependencies and no lockfile, and `npm audit` needs a lockfile.

**Fix needed:** add a test that a viewer calling `publish()` gets a `PublishError`, then rerun the verification. The code itself already refuses viewers.

**Files written** (not committed; the check is left unticked in `docs/PLAN.md`):
- `docs/evidence/stage-1/report.md`
- `docs/evidence/stage-1/tests.txt`
- `docs/evidence/stage-1/red-publish.txt`
- `docs/evidence/stage-1/green-publish.txt`
- `docs/evidence/.gitignore` (new; it keeps screenshots and similar files out of git)