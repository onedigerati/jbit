# JS workspace layouts: where a workspace package's dependencies land on disk

Read 2026-12-03 for a plan that lets a Node script accept a Playwright install whose realpath is inside `<workspaceRoot>/node_modules/`, as well as `<projectDir>/node_modules/`. The script resolves with `createRequire(<projectDir>/x.js)`. Every answer below comes from the sources listed at the end, read on 2026-12-03. Anything taken from general knowledge instead of a source is labelled as such.

## 1. Which files mark a workspace root?

| Manager | Marker | Source |
|---|---|---|
| pnpm | `pnpm-workspace.yaml`, which "defines the root of the workspace". The `packages` field is optional. | [S1] |
| npm | The root `package.json` has a `workspaces` property, which is "an array of file patterns". | [S3][S4] |
| Yarn classic | The root `package.json` has `workspaces` (an array, globs accepted) and `"private": true`. The page shows only the array form. The object form `{packages, nohoist}` is known from general knowledge and was not confirmed on that page. | [S7] |
| Yarn Berry | The root `package.json` has a `workspaces` array of globs. | [S8] |
| Bun | The root `package.json` has `workspaces`, either as an array or as an object `{packages: [...], selfContained: [...]}`. | [S5] |

Lerna no longer touches `node_modules`: "Lerna is not responsible for adding or linking your dependencies", and it leaves that to the package manager's workspaces [S10]. So `lerna.json` does not change the layout and is not a marker we need. The same is likely true of Nx, which sits on top of the package manager, but that is general knowledge and no source was read for it.

**Confidence:** high for pnpm, npm and Bun. Medium for the Yarn object form.

**What it changes in the plan:** the markers are `pnpm-workspace.yaml`, or a `package.json` whose `workspaces` is a non-empty array or an object with a `packages` array. `lerna.json` and `nx.json` are not markers.

## 2. Where does a workspace package's dependency land?

- **pnpm `nodeLinker: isolated` (the default).** Dependencies are "symlinked from a virtual store at `node_modules/.pnpm`". The symlink `<pkg>/node_modules/playwright` therefore has a realpath of `<root>/node_modules/.pnpm/playwright@x/node_modules/playwright`, which is inside the root's `node_modules` even when the package declares the dependency itself [S2]. This is the main case the plan fixes. The claim that a workspace keeps a single virtual store at the root is general knowledge; the page gives the default path `node_modules/.pnpm` but does not say so in workspace terms.
- **pnpm `hoistPattern`** (default `['*']`) hoists into `node_modules/.pnpm/node_modules`, which is inside root `node_modules`. **`publicHoistPattern`** and **`shamefullyHoist`** (which equals `publicHoistPattern: ['*']`) hoist into root `node_modules` [S2]. All of these stay inside root.
- **pnpm `nodeLinker: hoisted`** builds "a flat `node_modules` without symlinks" at the root [S2]. It stays inside root, or inside the package's own `node_modules` when versions conflict (general knowledge).
- **pnpm cases that land outside:**
  - `virtualStoreDir` can be set outside the project; the docs' example is `C:\my-project-store`.
  - `enableGlobalVirtualStore` (`virtualStoreType: global`) is off by default, but `pnpm add -g` uses it. With it on, `node_modules` holds only symlinks into `<store-path>/links`, which is outside the project [S2].
  - `storeDir` does not move packages by itself. It holds the content-addressed files, which pnpm hard-links (or copies) into the virtual store, so the realpath stays inside the virtual store [S9]. That this holds is an inference: the page does not describe the realpath.
- **npm `install-strategy=hoisted` (the default):** "Install non-duplicated in top-level, and duplicated as necessary within directory structure". That puts the package in root `node_modules`, or nested in the workspace's own `node_modules` when versions conflict. `nested` and `shallow` also stay inside a `node_modules`. `linked` (experimental) installs "in node_modules/.store, link in place", which is still inside a `node_modules` [S6]. Workspaces themselves are symlinked into root `node_modules` [S3].
- **Yarn classic:** shared dependencies go "at the root of your project" [S7]. The page does not describe nesting on version conflict; the claim that a conflicting version is nested in the workspace's `node_modules` is general knowledge.
- **Yarn Berry:**
  - `nodeLinker: node-modules` makes "a regular node_modules folder just like in Yarn Classic or npm". With `nmHoistingLimits: workspaces`, dependencies stay in the workspace's own `node_modules` [S11].
  - `nodeLinker: pnpm` uses a store at `node_modules/.store`. The page contradicts itself here: its prose says `node_modules/.store` and the default it lists is `.cache/.store` [S11].
  - `nodeLinker: pnp` **is the default** [S11]. It produces no `node_modules` and loads packages from zip archives, so `createRequire().resolve` from plain Node will not find Playwright. That case already fails today, and the plan should report it, not accept it.
- **Bun:**
  - The hoisted linker hoists shared dependencies to root `node_modules` [S5].
  - The isolated linker is the default in workspaces under `configVersion = 1`. It puts packages in `node_modules/.bun/pkg@ver/`, with the top-level entries as symlinks to it [S12].
  - `install.globalStore` is off by default. With it on, `node_modules/.bun/<pkg>@<ver>` becomes a symlink into `<cache>/links/`, which is outside the project [S12].
  - A `selfContained` workspace gets its own real copies under its own `node_modules` [S5].

**Is the realpath always inside `<pkg>/node_modules` or `<root>/node_modules`?** Yes for every default and common setting. The exceptions are pnpm `enableGlobalVirtualStore`, pnpm `virtualStoreDir` set outside the project, Bun `install.globalStore`, and Yarn PnP. The first three put the realpath in a global store or cache. Yarn PnP has nothing to resolve from plain Node.

**Confidence:** high for pnpm and Bun, medium-high for npm and Yarn Berry, medium for the Yarn classic conflict behaviour.

**What it changes in the plan:**
- Accepting `<root>/node_modules/` covers the default pnpm workspace, which is the main win.
- Global-store setups (pnpm global virtual store, Bun `globalStore`) will still be rejected. Either keep rejecting them with a clear message naming the setting, or decide on purpose to accept them. Accepting them weakens the "this project's own install" guarantee, and a check like "the symlink is inside root `node_modules`" would not be the same as checking the realpath.
- Yarn PnP should get its own diagnostic.

## 3. Does a `.git` file need special handling?

A `.git` file (a *gitfile*) is a plain text file containing `gitdir: <path>`. It is "usually managed via git submodule and git worktree" [S13]. Treating any `.git` entry, whether a file or a folder, as the top level matches `git rev-parse --show-toplevel`, which shows "the top-level directory of the working tree" [S14]. The file needs no parsing.

**Pitfalls:**
1. **A submodule inside a monorepo.** If a package lives in a submodule (it has its own `.git` file) and the workspace root (with `pnpm-workspace.yaml` and the shared `node_modules`) is in the superproject above it, stopping at the nearest `.git` misses the workspace root. Git can report this case with `--show-superproject-working-tree` [S14]. It is rare, and the result is a false rejection, never a false acceptance, so stopping at the nearest `.git` is the safe choice. Mention it in the error message.
2. **A worktree outside the main repo** (for example `../repo-wt`) has its own `.git` file and its own `node_modules`. Stopping there is correct.
3. **No `.git` anywhere** (a tarball checkout). The plan needs a fallback: either do not search upward at all, or stop at the filesystem root or the home directory. Pick one explicitly.

**Confidence:** high.

**What it changes in the plan:** test for a `.git` file as well as a `.git` folder (`existsSync`, without requiring a directory), decide the no-git fallback, and accept the submodule case as a known false rejection.

## 4. Which pattern forms are common?

The documented examples are:
- pnpm: `my-app`, `packages/*`, `components/**`, `!**/test/**` [S1].
- npm: `./packages/*` [S4].
- Yarn: `packages/*` [S7][S8].
- Bun: `packages/*`, `apps/*`, `packages/**`, and the negation `!packages/**/test/**` [S5].

No source gives usage frequencies. From the examples, `<dir>/*` is the dominant form, and `**` and `!` appear mainly in pnpm and Bun.

**Confidence:** medium, because frequency is inferred from documentation examples only.

**What it changes in the plan:** the plan does not need the workspace's package list at all. The check only asks whether the realpath is under `<root>/node_modules`, and the root is found by walking up from `projectDir`. Listing candidate packages from `<dir>/*` patterns is only worth it for a diagnostic such as "projectDir is not listed as a workspace". If that is added, keep it best-effort: support `<dir>/*` and literal paths, and skip `**` and `!` patterns. Skipping a pattern never causes a wrong acceptance.

## Sources (all read 2026-12-03)

- S1 https://pnpm.io/pnpm-workspace_yaml
- S2 https://pnpm.io/settings/node-modules
- S3 https://docs.npmjs.com/cli/v10/using-npm/workspaces
- S4 https://docs.npmjs.com/cli/v10/configuring-npm/package-json
- S5 https://bun.sh/docs/install/workspaces
- S6 https://docs.npmjs.com/cli/v10/using-npm/config (`install-strategy`)
- S7 https://classic.yarnpkg.com/lang/en/docs/workspaces/
- S8 https://yarnpkg.com/features/workspaces
- S9 https://pnpm.io/settings/store
- S10 https://lerna.js.org/docs/faq
- S11 https://yarnpkg.com/configuration/yarnrc
- S12 https://bun.sh/docs/install/isolated
- S13 https://git-scm.com/docs/gitrepository-layout
- S14 https://git-scm.com/docs/git-rev-parse

Also read but not useful: https://pnpm.io/npmrc (authentication only) and https://pnpm.io/settings (an index page).

No page contained instructions aimed at the reader or agent.
