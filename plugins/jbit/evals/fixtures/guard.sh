# Sourced first by every eval scaffold, before any write:
#   . "$(dirname "$0")/../fixtures/guard.sh"; jbit_scaffold_guard
# Refuses, with one line on stderr and nothing written, to lay a project out in a
# folder that is not empty or that sits inside a git work tree, so a scaffold run by
# hand in the wrong place (this repo, a home folder) cannot litter it or commit into it.

jbit_scaffold_guard() {
  local here
  here=$(pwd -P)
  if [ -n "$(ls -A . 2>/dev/null)" ]; then
    echo "scaffold: refusing to run in $here: the folder is not empty; run it in a new empty folder" >&2
    exit 1
  fi
  if git rev-parse --git-dir >/dev/null 2>&1; then
    # The one work tree allowed is the harness's own. `claude plugin eval --scaffold`
    # runs the scaffold in an empty <run>/home/cwd, with HOME=<run>/home and
    # TMPDIR=<run>/tmp, and puts an empty decoy git repo at HOME, so that folder is
    # inside a work tree whose top is HOME. The scaffold's own `git init` makes a
    # nested repo in cwd, so nothing is committed into the decoy.
    local top home
    top=$(git rev-parse --show-toplevel 2>/dev/null || true)
    home=$(cd "${HOME:-/nonexistent}" 2>/dev/null && pwd -P || true)
    if [ -z "$home" ] || [ "$top" != "$home" ] || [ "$here" != "$home/cwd" ] \
      || [ "$(cd "${TMPDIR:-/nonexistent}" 2>/dev/null && pwd -P || true)" != "$(dirname "$home")/tmp" ]; then
      echo "scaffold: refusing to run in $here: it is inside the git work tree ${top:-of a repository}; run it in a new empty folder outside any repo" >&2
      exit 1
    fi
  fi
}
