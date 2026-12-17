// Checks on the verify skill's report page script: `node --test plugins/jbit/tests/report.check.mjs`.
// `claude plugin test` runs in a sandbox with no file access; these run with Node's own runner, on temp folders.
// They cover the page's structure, escaping of hostile report text, which links are followed, inline proof and
// screenshots, and that the page is one self-contained file.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderStage, renderPlan, rebaseTarget, mdToHtml, escapeHtml, safeTarget, CAP, MAX_STAGES, MAX_ROWS, main } from '../skills/verify/scripts/report.mjs'

const plugin = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(plugin, 'skills', 'verify', 'scripts', 'report.mjs')
const tmp = mkdtempSync(join(tmpdir(), 'jbit-report-'))
after(() => rmSync(tmp, { recursive: true, force: true }))
let n = 0
/** A stage folder holding report.md and the given files ({ name: content }). */
function stage(report, files = {}) {
  const d = join(tmp, `stage-${++n}`)
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, 'report.md'), report)
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(d, name)), { recursive: true })
    writeFileSync(join(d, name), body)
  }
  return d
}
/** Every tag in the page; escaped report text has no raw '<', so each one is the script's own. */
const tags = html => html.match(/<[a-zA-Z!][^>]*>/g) || []
const ALLOWED = new Set(['!doctype', 'html', 'head', 'meta', 'title', 'style', 'body', 'main', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span',
  'small', 'strong', 'em', 'code', 'a', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'ul', 'ol', 'li', 'details', 'summary', 'pre',
  'figure', 'figcaption', 'img', 'video'])
const PNG = Buffer.from('89504e470d0a1a0a', 'hex')

const REPORT = `# Stage 2 · Cart totals — evidence
Verified 2026-12-06 on abc1234, plus uncommitted changes

| Check | Result | Evidence |
|---|---|---|
| Totals sum in cents, \`a \\| b\` kept | pass | [cli-sample.txt](cli-sample.txt) |
| Refund total | fail | [tests.txt](tests.txt): \`sums amounts in cents\` expected 139, got 138 |
| Empty cart at phone width | not run | [empty-cart-390-dark.png](empty-cart-390-dark.png) (local), described below |

Project checks: type check pass · lint pass · tests 12/12 ([tests.txt](tests.txt)) · build pass
Audit: \`npm audit --omit=dev\`: 0 high, 0 critical

Review: [review.md](review.md) and **bold** and *soft*

Screenshots:
- [empty-cart-390-dark.png](empty-cart-390-dark.png): the empty cart at phone width, dark theme.
- [gone-1280-light.png](gone-1280-light.png) (local): not on this machine.

## History
- 2026-12-06 · Refund total failed: off by one. Fixed: rounding.
`
const FILES = {
  'cli-sample.txt': '$ cart total\n1.39\nexit 0\n',
  'tests.txt': 'not ok 1 sums amounts in cents\n',
  'review.md': '# Review\nfine\n',
  'empty-cart-390-dark.png': PNG,
  'before/empty-cart-390-dark.png': PNG,
}

test('the CLI writes report.html from report.md; bad use and a missing report exit non-zero with one line', () => {
  const d = stage(REPORT, FILES)
  const ok = spawnSync(process.execPath, [SCRIPT, 'stage', d], { encoding: 'utf8', cwd: tmp })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(readFileSync(join(d, 'report.html'), 'utf8'), renderStage(d))
  const again = spawnSync(process.execPath, [SCRIPT, 'stage', d], { encoding: 'utf8', cwd: tmp })
  assert.equal(again.status, 0)
  assert.equal(readFileSync(join(d, 'report.html'), 'utf8'), renderStage(d), 'deterministic')
  for (const args of [['plan', d], ['bogus'], [], ['stage', join(tmp, 'nowhere')]]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: tmp })
    assert.notEqual(r.status, 0, args.join(' '))
    assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr)
  }
  const empty = join(tmp, 'empty'); mkdirSync(empty)
  assert.notEqual(spawnSync(process.execPath, [SCRIPT, 'stage', empty], { cwd: tmp }).status, 0)
  assert.equal(existsSync(join(empty, 'report.html')), false)
})

test('structure: title, verified line, table with marked results, project checks, audit, review, screenshots, history', () => {
  const html = renderStage(stage(REPORT, FILES))
  assert.match(html, /<title>Stage 2 · Cart totals — evidence<\/title>/)
  assert.match(html, /<h1>Stage 2 · Cart totals — evidence<\/h1>/)
  assert.match(html, /<p class="verified">Verified 2026-12-06 on abc1234/)
  assert.match(html, /<th>Check<\/th><th>Result<\/th><th>Evidence<\/th>/)
  assert.equal((html.match(/<tr><td/g) || []).length, 3, 'three check rows')
  for (const row of html.match(/<tr><td.*?<\/tr>/g)) assert.equal((row.match(/<td/g) || []).length, 3, 'three cells')
  assert.match(html, /<code>a \| b<\/code> kept/, 'escaped pipe stays in its cell')
  assert.match(html, /<span class="badge pass">.*?pass<\/span>/)
  assert.match(html, /<span class="badge fail">.*?fail<\/span>/)
  assert.match(html, /<span class="badge other">.*?not run<\/span>/)
  assert.match(html, /<span class="label">Project checks:<\/span> type check pass/)
  assert.match(html, /<span class="label">Audit:<\/span> <code>npm audit --omit=dev<\/code>/)
  assert.match(html, /<span class="label">Review:<\/span> <a href="review.md">review.md<\/a> and <strong>bold<\/strong> and <em>soft<\/em>/)
  assert.match(html, /<span class="label">Screenshots:<\/span>/)
  assert.match(html, /<h2>History<\/h2>\s*<ul><li>2026-12-06 · Refund total failed/)
})

const HOSTILE = `# Stage <script>alert(1)</script> "x" & 'y'
Verified <img src=x onerror=alert(1)>

| Check <b onmouseover=alert(1)>h</b> | Result | Evidence |
|---|---|---|
| <script>alert(2)</script> "><svg onload=alert(3)> | pass | [click "me" <i>](javascript:alert(4)) · [x](proof.txt) |
| <iframe src=//evil.example></iframe> | <b>pass</b> | [a" onclick="alert(5)](proof.txt" onclick="alert(5)) |

Project checks: <style>body{display:none}</style>
Audit: [data](data:text/html,<script>alert(6)</script>)

Screenshots:
- [<img src=x onerror=alert(7)>](shot.png): "><svg onload=alert(8)>

## <script>alert(9)</script>
- <a href="javascript:alert(10)">x</a> <details open ontoggle=alert(11)>

\`\`\`
</pre><script>alert(12)</script>
\`\`\`
`

test('hostile report text is escaped: no script, no event attribute, no tag from the report reaches the page', () => {
  const d = stage(HOSTILE, { 'proof.txt': '</pre><script>alert(13)</script><img src=x onerror=alert(14)>\n', 'shot.png': PNG })
  const html = renderStage(d)
  assert.doesNotMatch(html, /<script/i)
  for (const t of tags(html)) {
    assert.ok(ALLOWED.has(/^<([a-zA-Z!][\w-]*)/.exec(t)[1].toLowerCase()), `unexpected tag ${t}`)
    assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i, `event handler attribute in ${t}`)
  }
  for (const tag of ['svg', 'iframe', 'img src=x', 'b>', 'i>', 'style>body', 'details open', 'a href="javascript'])
    assert.ok(!html.includes(`<${tag}`), `<${tag} from the report reached the page`)
  assert.doesNotMatch(html, /href="(javascript|data):/i)
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot; &amp; &#39;y&#39;'), 'title text escaped')
  assert.ok(html.includes('&lt;/pre&gt;&lt;script&gt;alert(13)'), 'proof text escaped inside its <pre>')
  assert.ok(html.includes('&lt;img src=x onerror=alert(7)&gt;'), 'link text escaped')
  assert.equal((html.match(/<pre/g) || []).length, (html.match(/<\/pre>/g) || []).length)
  assert.ok(html.includes('<pre class="code">&lt;/pre&gt;&lt;script&gt;alert(12)'), 'fenced code escaped')
})

test('escapeHtml escapes & < > " \' and the page escapes plain text through it', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;')
  assert.equal(mdToHtml('a <b> & "c"').html, '<p>a &lt;b&gt; &amp; &quot;c&quot;</p>')
  assert.equal(mdToHtml('`<script>x</script>` and ``a ` <b>``').html, '<p><code>&lt;script&gt;x&lt;/script&gt;</code> and <code>a ` &lt;b&gt;</code></p>')
})

test('links are followed only inside the stage folder; others show as text', () => {
  const outside = join(tmp, `outside-${++n}.txt`)
  writeFileSync(outside, 'secret outside\n')
  const d = stage([
    '# T',
    '- [in](sub/in.txt) [sp](my%20file.txt)',
    '- [up](../x.txt) [abs](/etc/passwd) [web](https://example.com/a.txt) [js](javascript:alert(1))',
    '- [proto](//example.com/x.png) [bs](..\\x.txt) [drive](C:/x.txt) [file](file:///etc/passwd) [deep](sub/../../x.txt) [link](escape.txt)',
  ].join('\n'), { 'sub/in.txt': 'inside proof\n', 'my file.txt': 'spaced\n' })
  symlinkSync(outside, join(d, 'escape.txt'))
  const rejected = ['../x.txt', '/etc/passwd', 'https://example.com/a.txt', 'javascript:alert(1)', '//example.com/x.png', 'file:///etc/passwd',
    'sub/../../x.txt', '..\\x.txt', 'C:/x.txt', 'sub\\in.txt', 'sub/in.txt?x=1', 'sub/in.txt#top', 'sub/in%00.txt', '%E0%A4%A', '', '.', '..', 'sub/..',
    join(d, 'sub', 'in.txt')]
  writeFileSync(join(d, 'report.md'), readFileSync(join(d, 'report.md'), 'utf8') + '\n\n' + rejected.map(t => `- [r](${t})`).join('\n') + '\n')
  const html = renderStage(d)
  assert.match(html, /<a href="sub\/in.txt">in<\/a>/)
  assert.match(html, /<a href="my%20file.txt">sp<\/a>/)
  assert.match(html, /inside proof/)
  const hrefs = [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map(m => m[1])
  assert.deepEqual(hrefs.sort(), ['my%20file.txt', 'sub/in.txt'])
  for (const t of rejected)
    assert.ok(html.includes(`<code>(${escapeHtml(t)})</code>`), `${t} shown as text`)
  assert.doesNotMatch(html, /secret outside/, 'a symlink out of the folder is not followed')
  assert.equal(safeTarget(d, 'escape.txt'), null)
  assert.equal(safeTarget(d, 'sub/in.txt'), 'sub/in.txt')
  assert.equal(safeTarget(d, 'C:\\x.txt'), null)
  assert.equal(safeTarget(d, './sub//in.txt'), 'sub/in.txt')
  for (const t of ['', '.', './', 'sub/..', '..']) assert.equal(safeTarget(d, t), null, `the folder or its parent: ${t}`)
})

test('file names from the report are escaped and encoded wherever they reach the page', () => {
  const evil = 'q" onclick="alert(1) <b>x'
  const d = stage([
    '# T',
    `- [t](${evil}.txt)`,
    `- [shot](${evil}.png)`,
    `- [gone](${evil}-gone.png)`,
  ].join('\n'), { [`${evil}.txt`]: 'proof\n', [`${evil}.png`]: PNG })
  const html = renderStage(d)
  for (const t of tags(html)) {
    assert.ok(ALLOWED.has(/^<([a-zA-Z!][\w-]*)/.exec(t)[1].toLowerCase()), `unexpected tag ${t}`)
    assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i, `event handler attribute in ${t}`)
  }
  const enc = encodeURIComponent(evil)
  assert.ok(html.includes(`<a href="${enc}.txt">t</a>`), 'href encoded')
  assert.ok(html.includes(`<summary>${escapeHtml(evil)}.txt`), 'proof summary escaped')
  assert.ok(html.includes(`<img src="${enc}.png" loading="lazy" alt="${escapeHtml(evil)}.png: ${escapeHtml(evil)}.png">`), 'image src encoded, alt escaped')
  assert.ok(html.includes(`<figcaption>${escapeHtml(evil)}.png</figcaption>`), 'caption escaped')
  assert.ok(html.includes(`${escapeHtml(evil)}-gone.png — local only`), 'placeholder escaped')
})

test('text proof is shown inline once, folded, capped, and only for regular files', () => {
  const big = Array.from({ length: CAP.lines + 50 }, (_, i) => `line ${i + 1}`).join('\n') + '\n'
  const huge = 'x'.repeat(CAP.bytes * 3) + '\nTAIL-MARKER\n'
  const d = stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [big.txt](big.txt) |\n| b | pass | [big.txt](big.txt) · [huge.log](huge.log) |\n\nAlso [dir](sub) [dev](zero.txt)\n',
    { 'big.txt': big, 'huge.log': huge, 'sub/x.txt': 'x' })
  symlinkSync('/dev/zero', join(d, 'zero.txt'))
  const html = renderStage(d)
  assert.equal((html.match(/<summary>big.txt/g) || []).length, 1, 'shown once')
  assert.match(html, /<tr class="attach"><td colspan="3"><details class="proof"><summary>big.txt/, 'folded under its row')
  assert.match(html, /line 200<\/pre>/)
  assert.doesNotMatch(html, /line 201\b/)
  assert.match(html, /truncated, 50 more lines/)
  assert.doesNotMatch(html, /TAIL-MARKER/)
  assert.match(html, /<summary>huge.log.*?<\/details>/s)
  assert.ok(html.length < CAP.bytes * 2 + 30000, 'huge file capped')
  assert.doesNotMatch(html, /<summary>(sub|zero.txt)/, 'no inline content for a folder or /dev/zero')
})

test('screenshots: inline beside their before shot, placeholder when missing, never embedded', () => {
  const d = stage(REPORT, FILES)
  const html = renderStage(d)
  assert.match(html, /<div class="shots pair"><figure>.*?<img src="before\/empty-cart-390-dark.png" loading="lazy"[^>]*>.*?before.*?<img src="empty-cart-390-dark.png" loading="lazy"[^>]*>.*?after/s)
  assert.equal((html.match(/<img src="empty-cart-390-dark.png"/g) || []).length, 1, 'shown once, in the Screenshots list')
  assert.match(html, /<li><a href="empty-cart-390-dark.png">empty-cart-390-dark.png<\/a>: the empty cart.*?<div class="shots pair">/s)
  assert.match(html, /gone-1280-light.png — local only, not on this machine/)
  assert.doesNotMatch(html, /src="gone/)
  assert.doesNotMatch(html, /data:/)
  const solo = renderStage(stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [s.png](s.png) |\n', { 's.png': PNG }))
  assert.match(solo, /<tr class="attach"><td colspan="3"><div class="shots"><figure><a href="s.png"><img src="s.png"/)
})

test('videos: a linked .webm or .mp4 gets a player, linked relatively, never embedded', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  const d = stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [clip.mp4](clip.mp4) |\n\nScreenshots:\n- [drawer-390-light.webm](drawer-390-light.webm): the drawer opening\n',
    { 'drawer-390-light.webm': WEBM, 'clip.mp4': WEBM })
  const html = renderStage(d)
  assert.ok(html.includes('<div class="shots"><figure><video controls preload="metadata" muted playsinline src="drawer-390-light.webm"'), 'player, relative src')
  const li = /<li><a href="drawer-390-light.webm">drawer-390-light.webm<\/a>: the drawer opening[\s\S]*?<\/li>/.exec(html)?.[0]
  assert.ok(li, 'the Screenshots list item')
  assert.ok(li.includes('<video controls preload="metadata" muted playsinline src="drawer-390-light.webm"'), 'the player sits inside that list item')
  assert.equal((li.match(/<li>/g) || []).length, 1, 'one list item, not a run past its end')
  assert.match(html, /<tr class="attach"><td colspan="3"><div class="shots"><figure><video controls preload="metadata" muted playsinline src="clip.mp4"/)
  assert.equal((html.match(/<video /g) || []).length, 2, 'one player each')
  assert.doesNotMatch(html, /data:|base64|<source|<img/, 'never embedded')
  assert.ok(html.length < 20000)
})

test('videos: with before/ under the same name, before and after players sit side by side, labelled', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  const d = stage('# T\n\nScreenshots:\n- [drawer-390-light.webm](drawer-390-light.webm): drawer\n',
    { 'drawer-390-light.webm': WEBM, 'before/drawer-390-light.webm': WEBM })
  const html = renderStage(d)
  assert.match(html, /<div class="shots pair"><figure><video controls preload="metadata" muted playsinline src="before\/drawer-390-light.webm"[^>]*>.*?<figcaption>before<\/figcaption><\/figure><figure><video controls preload="metadata" muted playsinline src="drawer-390-light.webm"[^>]*>.*?<figcaption>after<\/figcaption><\/figure><\/div>/s)
  assert.doesNotMatch(html, /data:/)
})

test('videos: a report linking before/x.webm directly shows it once, never paired with itself', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  const html = renderStage(stage('# T\n\nScreenshots:\n- [x](before/x.webm): the old drawer\n', { 'before/x.webm': WEBM, 'before/before/x.webm': WEBM }))
  assert.doesNotMatch(html, /shots pair/)
  assert.equal((html.match(/<video /g) || []).length, 1)
  assert.ok(html.includes('<div class="shots"><figure><video controls preload="metadata" muted playsinline src="before/x.webm"'))
  assert.doesNotMatch(html, /src="before\/before\/x.webm"/)
})

test('media links with a fragment or query resolve the file part, as the commit hook does; a video keeps its #t= time', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  const d = stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [clip](b.mp4#t=2) |\n| b | pass | [shot](x.png?v=2#top) |\n\nScreenshots:\n- [drawer](drawer.webm?raw=1#t=1.5,3): drawer\n- [odd](odd.webm#t=2%22onerror=x): odd\n- [other](other.webm#frag): other\n',
    { 'b.mp4': WEBM, 'x.png': PNG, 'drawer.webm': WEBM, 'before/drawer.webm': WEBM, 'odd.webm': WEBM, 'other.webm': WEBM })
  const html = renderStage(d)
  assert.ok(html.includes('<a href="b.mp4">clip</a>'), 'linked by its file part')
  assert.ok(html.includes('<video controls preload="metadata" muted playsinline src="b.mp4#t=2"'), 'player keeps the time')
  assert.ok(html.includes('<a href="x.png">shot</a>'))
  assert.ok(html.includes('<img src="x.png" loading="lazy"'), 'image: query and fragment dropped')
  assert.ok(html.includes('src="before/drawer.webm#t=1.5,3"') && html.includes('src="drawer.webm#t=1.5,3"'), 'query dropped, time kept on the pair')
  assert.ok(html.includes('src="odd.webm" '), 'a fragment that is not a plain time is dropped')
  assert.ok(html.includes('src="other.webm" '), 'any other fragment is dropped')
  assert.doesNotMatch(html, /onerror|raw=1|#top|#frag|v=2/)
  assert.doesNotMatch(html, /class="nolink"/)
  for (const t of tags(html)) assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i, `event handler attribute in ${t}`)
})

test('media links with a fragment or query get no player when the file part leaves the folder', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  const outside = join(tmp, `outside-${++n}.webm`)
  writeFileSync(outside, WEBM)
  const up = `../${outside.split('/').pop()}`
  const targets = [`${up}#t=2`, `sub/../${up}?x=1`, `${outside}#t=2`, 'escape.webm#t=2', 'escape.webm?v=1', `../gone.mp4#t=2`, 'https://example.com/v.webm#t=2', '#t=2', `${up.replace('.webm', '.png')}#x`]
  const d = stage('# T\n\nScreenshots:\n' + targets.map(t => `- [v](${t}): v\n`).join(''), { 'sub/x.txt': 'x' })
  symlinkSync(outside, join(d, 'escape.webm'))
  writeFileSync(join(tmp, outside.split('/').pop().replace('.webm', '.png')), PNG)
  const html = renderStage(d)
  assert.doesNotMatch(html, /<video|<img|— local only/)
  for (const t of targets) assert.ok(html.includes(`<code>(${escapeHtml(t)})</code>`), `${t} shown as text`)
  assert.doesNotMatch(html, /(?:href|src)="[^"]*\.(webm|mp4|png)/)
})

test('a text file linked with a raw fragment or query is still refused', () => {
  const html = renderStage(stage('# T\n- [a](a.txt#top) [b](b.log?x=1)\n', { 'a.txt': 'a\n', 'b.log': 'b\n' }))
  assert.ok(html.includes('<code>(a.txt#top)</code>') && html.includes('<code>(b.log?x=1)</code>'))
  assert.doesNotMatch(html, /href=/)
})

test('videos: a missing video gets a placeholder, no player', () => {
  const html = renderStage(stage('# T\n\nScreenshots:\n- [gone.webm](gone.webm): gone\n'))
  assert.match(html, /gone.webm — local only, not on this machine/)
  assert.doesNotMatch(html, /<video/)
})

test('videos: a file name holding < " & or spaces is escaped and encoded in the player markup', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  for (const evil of ['a<b', 'q"x', 'r&d', 'my clip', 'q" onclick="alert(1) <b>&x']) {
    const enc = encodeURIComponent(evil)
    const d = stage(`# T\n\nScreenshots:\n- [v](${enc}.webm): v\n`, { [`${evil}.webm`]: WEBM, [`before/${evil}.webm`]: WEBM })
    const html = renderStage(d)
    for (const t of tags(html)) {
      assert.ok(ALLOWED.has(/^<([a-zA-Z!][\w-]*)/.exec(t)[1].toLowerCase()), `unexpected tag ${t}`)
      assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i, `event handler attribute in ${t}`)
    }
    assert.ok(html.includes(`<video controls preload="metadata" muted playsinline src="${enc}.webm" aria-label="after: ${escapeHtml(evil)}.webm"><a href="${enc}.webm">${escapeHtml(evil)}.webm</a></video>`), `after player for ${evil}`)
    assert.ok(html.includes(`src="before/${enc}.webm" aria-label="before: ${escapeHtml(evil)}.webm"`), `before player for ${evil}`)
    assert.ok(!html.includes(`${evil}.webm`) || !/[<"&]/.test(evil), `raw name never on the page: ${evil}`)
  }
})

test('videos: a link leaving the stage folder gets no player', () => {
  const WEBM = Buffer.from('1a45dfa3', 'hex')
  const outside = join(tmp, `outside-${++n}.webm`)
  writeFileSync(outside, WEBM)
  const up = `../${outside.split('/').pop()}`
  const d = stage(`# T\n\nScreenshots:\n- [up](${up}): up\n- [deep](sub/../${up}): deep\n- [abs](${outside}): abs\n- [web](https://example.com/v.webm): web\n- [link](escape.webm): link\n- [linkdir](sub/escape.mp4): linkdir\n`, { 'sub/x.txt': 'x' })
  symlinkSync(outside, join(d, 'escape.webm'))
  symlinkSync(tmp, join(d, 'sub', 'dir'))
  symlinkSync(outside, join(d, 'sub', 'escape.mp4'))
  writeFileSync(join(d, 'report.md'), readFileSync(join(d, 'report.md'), 'utf8') + '- [via](sub/dir/' + outside.split('/').pop() + '): via\n- [gone](../gone.webm): gone\n- [gone2](sub/../../gone.mp4): gone\n')
  const html = renderStage(d)
  assert.doesNotMatch(html, /<video/)
  assert.doesNotMatch(html, /(?:href|src)="[^"]*\.(webm|mp4)"/)
  for (const t of [up, `sub/../${up}`, outside, 'https://example.com/v.webm', 'escape.webm', 'sub/escape.mp4', '../gone.webm', 'sub/../../gone.mp4'])
    assert.ok(html.includes(`<code>(${escapeHtml(t)})</code>`), `${t} shown as text`)
  assert.doesNotMatch(html, /gone\.(webm|mp4) — local only/, 'a missing file outside the folder gets no placeholder either')
  assert.equal(safeTarget(d, 'escape.webm'), null)
  assert.equal(safeTarget(d, up), null)
})

test('the page is one self-contained file, readable in light and dark', () => {
  const html = renderStage(stage(REPORT, FILES))
  assert.doesNotMatch(html, /<script/i)
  assert.doesNotMatch(html, /<link\b/i)
  assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//i)
  assert.doesNotMatch(html, /url\(|@import|https?:\/\//i)
  for (const t of tags(html)) assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i)
  assert.equal((html.match(/<style>/g) || []).length, 1)
  assert.match(html, /@media \(prefers-color-scheme: dark\)/)
  assert.match(html, /<meta name="color-scheme" content="light dark">/)
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/)
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'"/)
})

test('bad use gets the usage line and exit 2; a missing or non-file report.md says which', () => {
  const d = stage('# T\n')
  for (const args of [['stage'], ['stage', d, 'extra']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: tmp })
    assert.equal(r.status, 2, args.join(' '))
    assert.match(r.stderr, /^usage: node report.mjs stage <dir>/)
  }
  assert.equal(existsSync(join(d, 'report.html')), false, 'extra arguments render nothing')
  const none = spawnSync(process.execPath, [SCRIPT, 'stage', join(tmp, 'nowhere')], { encoding: 'utf8', cwd: tmp })
  assert.match(none.stderr, /^report: no report\.md in /)
  const dirReport = join(tmp, `dir-report-${++n}`); mkdirSync(join(dirReport, 'report.md'), { recursive: true })
  const notFile = spawnSync(process.execPath, [SCRIPT, 'stage', dirReport], { encoding: 'utf8', cwd: tmp })
  assert.equal(notFile.status, 1)
  assert.match(notFile.stderr, /report\.md is not a file/)
})

test('brackets that are not a whole link stay as text', () => {
  assert.equal(mdToHtml('- [x] done (see notes)').html, '<ul><li>[x] done (see notes)</li></ul>')
  assert.equal(mdToHtml('see [a](b c and more').html, '<p>see [a](b c and more</p>')
  assert.equal(mdToHtml('step [x] a) b').html, '<p>step [x] a) b</p>')
})

// Review fixes, each test written red first.
const timed = fn => { const t = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t) / 1e6 }

/**
 * This machine's speed, for the timing tests: the best of five runs of a fixed workload that is linear in its
 * input, in ms. A budget is a multiple of it rather than a fixed number of ms, so a slow or busy machine gets a
 * matching allowance, while a renderer gone quadratic on adversarial input, hundreds of times slower, still fails.
 */
const reference = () => {
  const s = 'ab(c)$"d" \\x'.repeat(50_000)
  let best = Infinity
  for (let k = 0; k < 5; k++) {
    const t = process.hrtime.bigint()
    let h = 0
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
    const out = s.replace(/[(\\$"]/g, '_').split(' ').map(p => p.toUpperCase()).join(',')
    best = Math.min(best, Number(process.hrtime.bigint() - t) / 1e6 + (h & 0) + (out.length & 0))
  }
  return best
}

/**
 * Times `fn` against a budget of `times` references, the first measured once per test and passed in. A run over
 * budget is retried twice, with the reference measured again, and the best time counts, so a moment of load on a
 * busy machine isn't a failure.
 */
const withinBudget = (fn, times, measured) => {
  let ms = timed(fn)
  let budget = times * measured
  for (let k = 0; k < 2 && ms >= budget; k++) {
    budget = Math.max(budget, times * reference())
    ms = Math.min(ms, timed(fn))
  }
  return { ms, budget, ok: ms < budget }
}

test('a byte order mark before report.md does not lose the title', () => {
  const html = renderStage(stage('﻿# Stage 9 · BOM\nVerified today\n'))
  assert.match(html, /<title>Stage 9 · BOM<\/title>/)
  assert.match(html, /<h1>Stage 9 · BOM<\/h1>\s*<p class="verified">/)
})

test('file names holding #, ? or a literal % can be linked; raw ? and # are still refused', () => {
  const d = stage('# T\n- [h](a%23b.txt) [q](c%3Fd.txt) [p](p%q.txt) [up](%2E%2E/x.txt) [slash](%2Fetc%2Fpasswd)\n- [rawh](a#b.txt) [rawq](c?d.txt)\n',
    { 'a#b.txt': 'hash file\n', 'c?d.txt': 'query file\n', 'p%q.txt': 'percent file\n' })
  const html = renderStage(d)
  assert.ok(html.includes('<a href="a%23b.txt">h</a>'), 'a#b.txt linked')
  assert.ok(html.includes('<a href="c%3Fd.txt">q</a>'), 'c?d.txt linked')
  assert.ok(html.includes('<a href="p%25q.txt">p</a>'), 'p%q.txt linked')
  for (const t of ['hash file', 'query file', 'percent file']) assert.ok(html.includes(t), `${t} shown inline`)
  for (const t of ['%2E%2E/x.txt', '%2Fetc%2Fpasswd', 'a#b.txt', 'c?d.txt']) assert.ok(html.includes(`<code>(${t})</code>`), `${t} shown as text`)
})

test('an unreadable proof file is marked unreadable and the rest of the page still renders', { skip: process.getuid?.() === 0 && 'root reads any file' }, () => {
  const d = stage('# T\n- [locked](locked.txt)\n- [ok](ok.txt)\n', { 'locked.txt': 'secret\n', 'ok.txt': 'fine proof\n' })
  chmodSync(join(d, 'locked.txt'), 0o000)
  try {
    const html = renderStage(d)
    assert.match(html, /<a href="locked.txt">locked<\/a> <small>\(unreadable\)<\/small>/)
    assert.ok(html.includes('fine proof'))
  } finally { chmodSync(join(d, 'locked.txt'), 0o600) }
})

test('the Screenshots list claims an image however its link is written', () => {
  const d = stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [s](shot(1).png) · [t](<t.png>) |\n\nScreenshots:\n- [shot(1).png](shot(1).png): one\n- [t.png](<t.png>): two\n',
    { 'shot(1).png': PNG, 't.png': PNG })
  const html = renderStage(d)
  assert.doesNotMatch(html, /<tr class="attach">/, 'no image in the table row')
  assert.match(html, /<li><a href="shot\(1\).png">shot\(1\).png<\/a>: one<div class="shots">/)
  assert.match(html, /<li><a href="t.png">t.png<\/a>: two<div class="shots">/)
})

test('headings keep a # that is part of the text; a closing # run after a space is dropped', () => {
  assert.equal(mdToHtml('## Fix C#').html, '<h2>Fix C#</h2>')
  assert.equal(mdToHtml('## Fix C# ##').html, '<h2>Fix C#</h2>')
  assert.equal(mdToHtml('### #').html, '<h3></h3>')
  assert.equal(mdToHtml('#nospace').html, '<p>#nospace</p>')
})

test('a missing image linked in a table row is marked not on this machine there too', () => {
  const html = renderStage(stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [gone.png](gone.png) |\n\nScreenshots:\n- [gone.png](gone.png): gone\n'))
  assert.match(html, /<td data-label="Evidence"><span class="missing">gone.png <small>\(not on this machine\)<\/small><\/span><\/td>/)
  assert.match(html, /gone.png — local only, not on this machine/)
})

test('report.html is replaced, never written through a symlink planted in its place', () => {
  const d = stage('# T\n')
  const victim = join(tmp, `victim-${++n}.txt`)
  writeFileSync(victim, 'keep me\n')
  symlinkSync(victim, join(d, 'report.html'))
  const r = spawnSync(process.execPath, [SCRIPT, 'stage', d], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(readFileSync(victim, 'utf8'), 'keep me\n')
  assert.ok(lstatSync(join(d, 'report.html')).isFile())
  assert.match(readFileSync(join(d, 'report.html'), 'utf8'), /<h1>T<\/h1>/)
  assert.deepEqual(readdirSync(d).sort(), ['report.html', 'report.md'], 'no temp file left behind')
})

test('a symlink planted at the temp file name is not written through either', () => {
  const d = stage('# T\n')
  const victim = join(tmp, `victim-${++n}.txt`)
  writeFileSync(victim, 'keep me\n')
  symlinkSync(victim, join(d, `.report.html.${process.pid}.tmp`))
  const err = console.error; console.error = () => {}
  try { assert.equal(main(['stage', d]), 1) } finally { console.error = err }
  assert.equal(readFileSync(victim, 'utf8'), 'keep me\n')
  assert.equal(existsSync(join(d, 'report.html')), false)
})

test('adversarial lines render well within budget', { timeout: 20000 }, () => {
  // 25 references: about 500 ms where one takes 15–20 ms
  const measured = reference()
  const N = 100000
  const lines = {
    'heading spaces': '# a' + ' '.repeat(N) + 'x',
    'heading hashes': '# ' + '#'.repeat(N) + ' x',
    'separator spaces': '| a |\n|--' + ' '.repeat(N) + 'x',
    'open brackets': '['.repeat(N),
    'open links': '[a]('.repeat(N / 4),
    'backtick runs': Array.from({ length: 400 }, (_, k) => '`'.repeat(400 - k) + 'a').join(''),
    'list spaces': '- ' + ' '.repeat(N) + 'x',
  }
  for (const [name, md] of Object.entries(lines)) {
    const { ms, budget, ok } = withinBudget(() => mdToHtml(md, { dir: tmp }), 25, measured)
    assert.ok(ok, `${name}: ${Math.round(ms)} ms, budget ${Math.round(budget)} ms`)
  }
})

test('deeply nested links render as text past a depth cap, without overflowing the stack', () => {
  const md = '['.repeat(4000) + 'x' + '](a.txt)'.repeat(4000)
  const { html } = mdToHtml(md, { dir: tmp })
  assert.ok(html.includes('x'))
  assert.doesNotMatch(html, /<script/)
  const deepEm = '**a *b* '.repeat(3000)
  mdToHtml(deepEm)
  // 60 levels fits inside one link's search span, so only the depth cap stops the nesting
  const nested = mdToHtml('['.repeat(60) + '<b>x' + '](a.txt)'.repeat(60)).html
  assert.ok(!nested.includes('<b>') && nested.includes('&lt;b&gt;x'), 'text past the cap is escaped')
  const spans = (nested.match(/class="nolink"/g) || []).length
  assert.ok(spans > 0 && spans <= 10, `nesting capped: ${spans} nested link spans`)
})

test('report.md must be a regular file, not a symlink, and at most 2 MB', () => {
  const outside = join(tmp, `outside-report-${++n}.md`)
  writeFileSync(outside, '# Secret outside\n')
  const d = join(tmp, `linked-${++n}`); mkdirSync(d)
  symlinkSync(outside, join(d, 'report.md'))
  const r = spawnSync(process.execPath, [SCRIPT, 'stage', d], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /^report: .*report\.md is a symlink/)
  assert.equal(r.stderr.trim().split('\n').length, 1)
  assert.equal(existsSync(join(d, 'report.html')), false)
  const big = stage('# Big\n' + 'x'.repeat(2 * 1024 * 1024))
  const b = spawnSync(process.execPath, [SCRIPT, 'stage', big], { encoding: 'utf8' })
  assert.equal(b.status, 1)
  assert.match(b.stderr, /^report: .*report\.md is over 2 MB/)
})

test('only text proof and raster images are linked; other file types in the folder show as text', () => {
  const files = { 'evil.html': '<script>alert(1)</script>', 'evil.svg': '<svg onload="alert(1)"/>', 'evil.htm': 'x', 'evil.xhtml': 'x', 'a.pdf': 'x', 'ok.txt': 'ok\n', 'ok.webp': PNG }
  const d = stage('# T\n- ' + Object.keys(files).map(f => `[${f}](${f})`).join(' ') + '\n', files)
  const html = renderStage(d)
  for (const f of ['evil.html', 'evil.svg', 'evil.htm', 'evil.xhtml', 'a.pdf']) {
    assert.ok(html.includes(`<code>(${f})</code>`), `${f} shown as text`)
    assert.ok(!html.includes(`href="${f}"`), `${f} not linked`)
  }
  assert.ok(html.includes('<a href="ok.txt">ok.txt</a>'))
  assert.ok(html.includes('<a href="ok.webp">ok.webp</a>'))
})

test('a link label longer than the search span stays as text, with no character dropped', () => {
  const line = '[' + 'a'.repeat(998) + 'QW(x.txt) end'
  assert.equal(mdToHtml(line).html, `<p>${line}</p>`)
})

// ---- The plan page: `report.mjs plan [plan-file] [evidence-dir]` writes <evidence-dir>/index.html.

const PLAN = `# Cart plan

## Goal
Totals in cents everywhere. Evidence: [stage 1 proof](evidence/stage-1/proof.txt) and [the folder](evidence/).

## Now
Stage 3 of 3 · Exports

## Stages
- [x] 1. Cart totals — sum in cents; \`cart total\` CLI
- [x] 2. Refunds — refunds in cents
- [ ] 3. Exports — CSV export

## Decisions
- 2026-12-06 · (pm) Cents, not floats. Why: rounding ([note](plans/old/evidence/stage-1/report.md)).

## Open questions
- Currency other than USD?
`
const STAGE1 = `# Stage 1 · Cart totals — evidence
Verified 2026-12-06 on abc1234

| Check | Result | Evidence |
|---|---|---|
| Totals sum in cents, \`a \\| b\` kept | pass | [proof.txt](proof.txt) |
| Refund total | fail | [proof.txt](proof.txt) |
`
const STAGE2 = `# Stage 2 · Refunds

| Evidence | Check | Result |
|---|---|---|
| x | Refunds in cents | not run |
`
/** A project folder: docs/PLAN.md and docs/evidence with stage-1 (report.md and report.html), stage-2 (report.md only). */
function project(plan = PLAN, { s1 = STAGE1, s2 = STAGE2, html1 = true } = {}) {
  const root = join(tmp, `project-${++n}`)
  const ev = join(root, 'docs', 'evidence')
  mkdirSync(join(ev, 'stage-1'), { recursive: true }); mkdirSync(join(ev, 'stage-2'))
  writeFileSync(join(root, 'docs', 'PLAN.md'), plan)
  writeFileSync(join(ev, 'stage-1', 'report.md'), s1)
  writeFileSync(join(ev, 'stage-1', 'proof.txt'), 'secret proof body\n')
  if (html1) writeFileSync(join(ev, 'stage-1', 'report.html'), '<!doctype html>')
  writeFileSync(join(ev, 'stage-2', 'report.md'), s2)
  return { root, plan: join(root, 'docs', 'PLAN.md'), ev }
}
const plan = p => spawnSync(process.execPath, [SCRIPT, 'plan', ...p.args ?? []], { encoding: 'utf8', cwd: p.cwd })

test('plan: the CLI writes index.html from docs/PLAN.md by default; bad use exits 2, a missing plan or folder 1, one line', () => {
  const p = project()
  const r = plan({ cwd: p.root })
  assert.equal(r.status, 0, r.stderr)
  const html = readFileSync(join(p.ev, 'index.html'), 'utf8')
  assert.equal(html, renderPlan(p.plan, p.ev))
  assert.equal(plan({ cwd: p.root }).status, 0)
  assert.equal(readFileSync(join(p.ev, 'index.html'), 'utf8'), html, 'deterministic')
  assert.equal(plan({ cwd: tmp, args: [p.plan, p.ev] }).status, 0, 'explicit paths')
  for (const args of [['a', 'b', 'c'], ['']]) {
    const u = plan({ cwd: p.root, args })
    assert.equal(u.status, 2, args.join(' '))
    assert.match(u.stderr, /^usage: .*plan \[plan-file\] \[evidence-dir\]/)
    assert.equal(u.stderr.trim().split('\n').length, 1)
  }
  for (const [args, msg] of [[[join(tmp, 'nowhere.md'), p.ev], /^report: no plan file at /], [[p.plan, join(tmp, 'no-ev')], /^report: no evidence folder at /],
    [[p.plan, p.plan], /is not a folder/], [[p.ev, p.ev], /is not a file/]]) {
    const m = plan({ cwd: tmp, args })
    assert.equal(m.status, 1, args.join(' '))
    assert.match(m.stderr, msg)
    assert.equal(m.stderr.trim().split('\n').length, 1, m.stderr)
  }
})

test('plan: Goal, each stage with its checks and results, links to existing stage pages, no report yet, decisions, open questions', () => {
  const p = project()
  mkdirSync(join(p.ev, 'stage-4'))
  writeFileSync(join(p.ev, 'stage-4', 'report.md'), '# Stage 4\nno table\n')
  writeFileSync(p.plan, PLAN.replace('- [ ] 3. Exports — CSV export', '- [ ] 3. Exports — CSV export\n- [ ] 4. Tableless'))
  const html = renderPlan(p.plan, p.ev)
  assert.match(html, /<title>Cart plan<\/title>/)
  assert.match(html, /<h1>Cart plan<\/h1>/)
  assert.match(html, /<h2>Goal<\/h2>\n<p>Totals in cents everywhere\./)
  assert.doesNotMatch(html, /Stage 3 of 3/, 'Now is not shown')
  const stages = html.split('<div class="stage">').slice(1)
  assert.equal(stages.length, 4)
  assert.match(stages[0], /<h3><span>1\. Cart totals<\/span> <span class="badge pass">.*done<\/span><\/h3>/)
  assert.match(stages[0], /<p class="summary">sum in cents; <code>cart total<\/code> CLI<\/p>/)
  assert.match(stages[0], /<td data-label="Check">Totals sum in cents, <code>a \| b<\/code> kept<\/td><td class="result" data-label="Result"><span class="badge pass">/)
  assert.match(stages[0], /Refund total<\/td><td class="result" data-label="Result"><span class="badge fail"><span aria-hidden="true">✗<\/span> fail/)
  assert.match(stages[0], /<a href="stage-1\/report.html">Stage page<\/a>/)
  assert.match(stages[1], /2\. Refunds/)
  assert.match(stages[1], /Refunds in cents<\/td><td class="result" data-label="Result"><span class="badge other">.*not run/, 'columns found by name')
  assert.match(stages[1], /<a href="stage-2\/report.md">report.md<\/a> <small>\(no stage page yet\)<\/small>/)
  assert.doesNotMatch(stages[1], /report.html/)
  assert.match(stages[2], /3\. Exports<\/span> <span class="badge other">.*not done/)
  assert.match(stages[2], /no report yet/)
  assert.doesNotMatch(stages[2], /href=/)
  assert.match(stages[3], /no checks table in its report/)
  assert.match(html, /<h2>Decisions<\/h2>\n<ul><li>2026-12-06 · \(pm\) Cents, not floats\./)
  assert.match(html, /<h2>Open questions<\/h2>\n<ul><li>Currency other than USD\?<\/li><\/ul>/)
  assert.doesNotMatch(html, /secret proof body/, 'proof is linked, not inlined, on the plan page')
})

const HOSTILE_PLAN = `# Plan <script>alert(1)</script>

## Goal
Goal <img src=x onerror=alert(2)> "q" & 'a' [x<svg onload=alert(3)>](evidence/stage-1/proof.txt)

## Stages
- [x] 1. Name <iframe src=javascript:alert(4)> — summary <b onclick=alert(5)>b</b>
- [ ] 2. <style>body{}</style>

## Decisions
- <details open ontoggle=alert(6)> decided [j](javascript:alert(7))

## Open questions
- <a href="javascript:alert(8)">open</a>
\`\`\`
</pre><script>alert(9)</script>
\`\`\`
`
const HOSTILE_STAGE = `# S
| Check | Result |
|---|---|
| <script>alert(10)</script> <img src=x onerror=alert(11)> | <b onmouseover=alert(12)>pass</b> |
`

test('plan: hostile plan and report text is escaped: no script, no event attribute, no tag from the text reaches the page', () => {
  const p = project(HOSTILE_PLAN, { s1: HOSTILE_STAGE, s2: HOSTILE_STAGE })
  const html = renderPlan(p.plan, p.ev)
  assert.doesNotMatch(html, /<script/i)
  for (const t of tags(html)) {
    assert.ok(ALLOWED.has(/^<([a-zA-Z!][\w-]*)/.exec(t)[1].toLowerCase()), `unexpected tag ${t}`)
    assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i, `event handler attribute in ${t}`)
  }
  for (const tag of ['svg', 'iframe', 'img', 'b>', 'b ', 'style>body', 'details open', 'a href="javascript'])
    assert.ok(!html.includes(`<${tag}`), `<${tag} from the text reached the page`)
  assert.doesNotMatch(html, /href="(javascript|data):/i)
  for (const s of ['Plan &lt;script&gt;alert(1)&lt;/script&gt;', 'Goal &lt;img src=x onerror=alert(2)&gt; &quot;q&quot; &amp; &#39;a&#39;',
    'x&lt;svg onload=alert(3)&gt;', 'Name &lt;iframe src=javascript:alert(4)&gt;', 'summary &lt;b onclick=alert(5)&gt;b&lt;/b&gt;',
    '&lt;style&gt;body{}&lt;/style&gt;', '&lt;details open ontoggle=alert(6)&gt;', '&lt;a href=&quot;javascript:alert(8)&quot;&gt;open&lt;/a&gt;',
    '&lt;/pre&gt;&lt;script&gt;alert(9)&lt;/script&gt;', '&lt;script&gt;alert(10)&lt;/script&gt; &lt;img src=x onerror=alert(11)&gt;',
    '&lt;b onmouseover=alert(12)&gt;pass&lt;/b&gt;'])
    assert.ok(html.includes(s), `escaped: ${s}`)
  assert.equal(html.split('<title>')[1].split('</title>')[0], 'Plan &lt;script&gt;alert(1)&lt;/script&gt;')
})

test('plan: links are rebased from the plan folder and followed only inside the evidence folder; others show as text', () => {
  const p = project()
  const outside = join(tmp, `outside-plan-${++n}.txt`)
  writeFileSync(outside, 'outside\n')
  symlinkSync(outside, join(p.ev, 'stage-1', 'escape.txt'))
  writeFileSync(join(p.root, 'docs', 'decisions.md'), 'x\n')
  writeFileSync(join(p.ev, 'stage-1', 'my file.txt'), 'spaced\n')
  const rejected = ['../x.txt', 'plans/old/evidence/stage-1/report.md', 'decisions.md', 'PLAN.md', 'evidence/../decisions.md', '/etc/passwd',
    'https://example.com/a.txt', 'javascript:alert(1)', '//example.com/x.png', 'file:///etc/passwd', 'evidence\\stage-1\\proof.txt',
    'evidence/stage-1/proof.txt?x', 'evidence/stage-1/proof.txt#a', 'evidence/stage-1/q.txt?x.txt', 'evidence/stage-1/a#b.txt', 'evidence/stage-1/x%00.txt', 'evidence/stage-1/a\\b.txt',
    'evidence/stage-1/escape.txt', 'evidence/stage-1/report.html', 'evidence', 'evidence/',
    join(p.ev, 'stage-1', 'proof.txt')]
  writeFileSync(p.plan, PLAN + '\n- [sp](evidence/stage-1/my%20file.txt)\n' + rejected.map(t => `- [r](${t})`).join('\n') + '\n')
  const html = renderPlan(p.plan, p.ev)
  assert.match(html, /<a href="stage-1\/proof.txt">stage 1 proof<\/a>/)
  const hrefs = [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map(m => m[1])
  assert.deepEqual(hrefs.sort(), ['stage-1/my%20file.txt', 'stage-1/proof.txt', 'stage-1/report.html', 'stage-2/report.md'])
  for (const t of rejected) assert.ok(html.includes(`<code>(${escapeHtml(t)})</code>`), `${t} shown as text`)
  assert.equal(rebaseTarget(join(p.root, 'docs'), p.ev, 'evidence/stage-1/proof.txt'), 'stage-1/proof.txt')
  assert.equal(rebaseTarget(join(p.root, 'docs'), p.ev, 'evidence/stage-1/escape.txt'), null, 'symlink out')
  assert.equal(rebaseTarget(join(p.root, 'docs'), p.ev, 'plans/x.txt'), null)
  assert.equal(rebaseTarget(join(p.root, 'docs'), p.ev, 'evidence'), null, 'the folder itself')
})

test('plan: a stage page or report symlinked out of the folder is neither linked nor read', () => {
  const p = project(PLAN, { html1: false })
  const page = join(tmp, `outside-page-${++n}.html`); writeFileSync(page, '<script>x</script>')
  symlinkSync(page, join(p.ev, 'stage-1', 'report.html'))
  const report = join(tmp, `outside-report-${++n}.md`); writeFileSync(report, '| Check | Result |\n|---|---|\n| leaked secret | pass |\n')
  rmSync(join(p.ev, 'stage-2', 'report.md')); symlinkSync(report, join(p.ev, 'stage-2', 'report.md'))
  const away = join(tmp, `outside-stage-${++n}`); mkdirSync(away)
  writeFileSync(join(away, 'report.md'), '| Check | Result |\n|---|---|\n| folder secret | pass |\n'); writeFileSync(join(away, 'report.html'), 'x')
  symlinkSync(away, join(p.ev, 'stage-3'))
  const html = renderPlan(p.plan, p.ev)
  assert.doesNotMatch(html, /folder secret/, 'a stage folder symlinked out is not read')
  assert.doesNotMatch(html, /href="stage-3/)
  assert.doesNotMatch(html, /href="stage-1\/report.html"/)
  assert.match(html, /<a href="stage-1\/report.md">report.md<\/a>/)
  assert.doesNotMatch(html, /leaked secret/)
  assert.doesNotMatch(html, /href="stage-2/)
  assert.match(html, /report.md not read: it must be a regular file of at most 2 MB/)
})

test('plan: the plan file must be a regular file, not a symlink, and at most 2 MB', () => {
  const p = project()
  const linked = join(p.root, 'docs', 'LINKED.md'); symlinkSync(p.plan, linked)
  const r = plan({ cwd: tmp, args: [linked, p.ev] })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /^report: .*LINKED\.md is a symlink/)
  assert.equal(existsSync(join(p.ev, 'index.html')), false)
  writeFileSync(p.plan, '# Big\n' + 'x'.repeat(2 * 1024 * 1024))
  const b = plan({ cwd: p.root })
  assert.equal(b.status, 1)
  assert.match(b.stderr, /^report: .*PLAN\.md is over 2 MB/)
})

test('plan: index.html is replaced, never written through a symlink planted in its place', () => {
  const p = project()
  const victim = join(tmp, `victim-${++n}.txt`); writeFileSync(victim, 'keep me\n')
  symlinkSync(victim, join(p.ev, 'index.html'))
  assert.equal(plan({ cwd: p.root }).status, 0)
  assert.equal(readFileSync(victim, 'utf8'), 'keep me\n')
  assert.ok(lstatSync(join(p.ev, 'index.html')).isFile())
  assert.deepEqual(readdirSync(p.ev).sort(), ['index.html', 'stage-1', 'stage-2'], 'no temp file left behind')
})

test('plan: the page is one self-contained file, readable in light and dark', () => {
  const p = project()
  const html = renderPlan(p.plan, p.ev)
  assert.doesNotMatch(html, /<script/i)
  assert.doesNotMatch(html, /<link\b/i)
  assert.doesNotMatch(html, /url\(|@import|https?:\/\//i)
  assert.equal((html.match(/<style>/g) || []).length, 1)
  assert.match(html, /@media \(prefers-color-scheme: dark\)/)
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/)
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'"/)
})

test('plan: headings inside fenced code are text; the first H1 before any section is the title, a later H1 is not', () => {
  const p = project(`# First title
# Second title

## Goal
Real goal.
\`\`\`
## Stages
- [x] 9. Fenced decoy — not a stage
\`\`\`

## Stages
- [x] 1. Cart totals — sum in cents

## Decisions
- Kept.
`)
  const html = renderPlan(p.plan, p.ev)
  assert.match(html, /<title>First title<\/title>/)
  assert.match(html, /<h1>First title<\/h1>/)
  assert.doesNotMatch(html, /Fenced decoy<\/span>/, 'a stage line inside a fence is not a stage')
  assert.equal(html.split('<div class="stage">').length - 1, 1)
  assert.match(html, /<h2>Decisions<\/h2>\n<ul><li>Kept\.<\/li><\/ul>/, 'the fence closes, so the next heading is a section')
  const q = project(`## Goal
# Heading inside the goal
Goal text.

## Stages
- [ ] 1. Only — one
`)
  const h2 = renderPlan(q.plan, q.ev)
  assert.match(h2, /<title>Plan<\/title>/, 'no H1 before the first section: the default title')
  assert.match(h2, /Heading inside the goal/, 'an H1 inside a section stays in it')
})

test('plan: a stage\'s checks come from its first real table with Check and Result columns, and stop at the table\'s end', () => {
  const p = project(PLAN, {
    s1: `# Stage 1
Check | Result
|---|---|
| no-leading-pipe decoy | pass |

| Check | Result |
| no-separator decoy | pass |

| Item | Result |
|---|---|
| no-check-column decoy | pass |

| Check | Evidence |
|---|---|
| no-result-column decoy | x |

| Check | Result | Evidence |
|---|---|---|
| Real check | pass | [proof.txt](proof.txt) |

Project checks: tests 3/3 | after the table
`,
  })
  const stages = renderPlan(p.plan, p.ev).split('<div class="stage">').slice(1)
  assert.doesNotMatch(stages[0], /decoy/)
  const rows = stages[0].match(/<td data-label="Check">[^<]*<\/td>/g)
  assert.deepEqual(rows, ['<td data-label="Check">Real check</td>'], 'one row: the line after the table is not a row')
  assert.doesNotMatch(stages[2], /not read/, 'a stage with no report says only that it has none')
})

test('plan: the plan page links a screenshot, it does not embed it', () => {
  const p = project(PLAN.replace('Totals in cents everywhere.', 'Totals in cents everywhere. [shot](evidence/stage-1/shot.png)'))
  writeFileSync(join(p.ev, 'stage-1', 'shot.png'), PNG)
  const html = renderPlan(p.plan, p.ev)
  assert.match(html, /<a href="stage-1\/shot.png">shot<\/a>/)
  assert.doesNotMatch(html, /<img|<figure/)
})

test('plan: only top-level stage lines count; a repeated number keeps the first and costs nothing', { timeout: 20000 }, () => {
  const bigRow = `| ${'c'.repeat(200)} | pass | x |\n`
  const big = `# S1\n\n| Check | Result | Evidence |\n|---|---|---|\n${bigRow.repeat(Math.floor(1.5 * 1024 * 1024 / bigRow.length))}`
  const repeats = '- [ ] 1. Again — repeated\n'.repeat(200)
  const p = project(PLAN.replace('- [x] 2. Refunds', `${repeats}  - [ ] 7. Sub-item — indented\n\t- [ ] 8. Tabbed — indented\n- [x] 2. Refunds`), { s1: big })
  const t0 = Date.now()
  const html = renderPlan(p.plan, p.ev)
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`)
  const stages = html.split('<div class="stage">').slice(1)
  assert.deepEqual(stages.map(s => /<h3><span>(\d+)\./.exec(s)[1]), ['1', '2', '3'])
  assert.match(stages[0], /Cart totals/, 'the first line for a number stands')
  assert.doesNotMatch(html, /Again|Sub-item|Tabbed/)
})

test('plan: stages are capped at MAX_STAGES and check rows at MAX_ROWS per report, each with a note of how many more', () => {
  const lines = Array.from({ length: MAX_STAGES + 7 }, (_, i) => `- [ ] ${i + 1}. S${i + 1}`).join('\n')
  const rows = Array.from({ length: MAX_ROWS + 3 }, (_, i) => `| row-${i + 1} | pass | x |`).join('\n')
  const p = project(PLAN.replace(/## Stages\n[\s\S]*?\n\n/, `## Stages\n${lines}\n\n`),
    { s1: `# S1\n\n| Check | Result | Evidence |\n|---|---|---|\n${rows}\n` })
  const html = renderPlan(p.plan, p.ev)
  assert.equal(html.split('<div class="stage">').length - 1, MAX_STAGES)
  assert.match(html, new RegExp(`\\. S${MAX_STAGES}<`))
  assert.doesNotMatch(html, new RegExp(`\\. S${MAX_STAGES + 1}<`))
  assert.match(html, /… 7 more stages, not shown/)
  assert.match(html, new RegExp(`>row-${MAX_ROWS}<`))
  assert.doesNotMatch(html, new RegExp(`>row-${MAX_ROWS + 1}<`))
  assert.match(html, /… 3 more checks, not shown/)
  const q = project()
  const few = renderPlan(q.plan, q.ev)
  assert.doesNotMatch(few, /more stages|more checks/, 'no note under the caps')
})

test('a text proof marked (local) is linked but never inlined, wherever else it is linked', () => {
  const d = stage('# T\n\n| Check | Result | Evidence |\n|---|---|---|\n| a | pass | [first](ign.txt) |\n| b | pass | [ign.txt](ign.txt) (local) |\n| c | pass | [kept.txt](kept.txt) |\n',
    { 'ign.txt': 'LOCAL-SECRET-BODY\n', 'kept.txt': 'KEPT-BODY\n' })
  const html = renderStage(d)
  assert.doesNotMatch(html, /LOCAL-SECRET-BODY/)
  assert.match(html, /<a href="ign.txt">first<\/a>/)
  assert.match(html, /ign.txt: local, not shown here/)
  assert.match(html, /<summary>kept.txt/, 'an unmarked proof is still inlined')
  assert.match(html, /KEPT-BODY/)
})

test('plan: a fence closes only at its own closing line, so a heading or stage on a later line inside it stays text', () => {
  const p = project(`# Fenced
## Goal
Goal.
\`\`\`
first line of code
## Stages
- [x] 9. Fenced decoy — not a stage
\`\`\`

## Stages
- [x] 1. Cart totals — sum in cents
`)
  const html = renderPlan(p.plan, p.ev)
  assert.doesNotMatch(html, /Fenced decoy<\/span>/)
  assert.equal(html.split('<div class="stage">').length - 1, 1)
})

test('plan: missing sections and stages say so; a stage with no report shows no checks-table note', () => {
  const p = project('# Bare\n\n## Goal\nOnly a goal.\n')
  const html = renderPlan(p.plan, p.ev)
  assert.match(html, /<h2>Stages<\/h2>\n<p class="missing">no stages<\/p>/)
  assert.match(html, /<h2>Decisions<\/h2>\n<p class="missing">none<\/p>/)
  assert.match(html, /<h2>Open questions<\/h2>\n<p class="missing">none<\/p>/)
  const q = project()
  const stages = renderPlan(q.plan, q.ev).split('<div class="stage">').slice(1)
  assert.match(stages[2], /no report yet/)
  assert.doesNotMatch(stages[2], /no checks table/, 'a stage with no report says only that it has none')
})

test('plan: when index.html cannot be replaced, the CLI exits 1 with one line, never "wrote" it', () => {
  const p = project()
  mkdirSync(join(p.ev, 'index.html', 'occupied'), { recursive: true })
  const r = plan({ cwd: p.root })
  assert.equal(r.status, 1, r.stdout)
  assert.doesNotMatch(r.stdout, /wrote .*index\.html/)
  assert.match(r.stderr, /^report: /)
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr)
  assert.ok(!readdirSync(p.ev).some(f => f.endsWith('.tmp')), 'no temp file left behind')
})

test('plan: the CLI renders each listed stage\'s page from its report.md before the plan page, so the plan page links every one', () => {
  const p = project(PLAN, { html1: false })
  const away = join(tmp, `outside-stage-${++n}`); mkdirSync(away)
  writeFileSync(join(away, 'report.md'), '# Away\n')
  symlinkSync(away, join(p.ev, 'stage-3'))
  mkdirSync(join(p.ev, 'stage-9')); writeFileSync(join(p.ev, 'stage-9', 'report.md'), '# Not in the plan\n')
  const r = plan({ cwd: p.root })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'),
    [`wrote ${join('docs', 'evidence', 'stage-1', 'report.html')}`, `wrote ${join('docs', 'evidence', 'stage-2', 'report.html')}`, `wrote ${join('docs', 'evidence', 'index.html')}`])
  assert.equal(readFileSync(join(p.ev, 'stage-1', 'report.html'), 'utf8'), renderStage(join(p.ev, 'stage-1')))
  assert.equal(readFileSync(join(p.ev, 'stage-2', 'report.html'), 'utf8'), renderStage(join(p.ev, 'stage-2')))
  assert.equal(existsSync(join(away, 'report.html')), false, 'a stage folder symlinked out is not written')
  assert.equal(existsSync(join(p.ev, 'stage-9', 'report.html')), false, 'only the stages the plan lists')
  const html = readFileSync(join(p.ev, 'index.html'), 'utf8')
  assert.match(html, /<a href="stage-1\/report.html">Stage page<\/a>/)
  assert.match(html, /<a href="stage-2\/report.html">Stage page<\/a>/)
  assert.doesNotMatch(html, /no stage page yet/)
})

test('plan: a stage whose report.md cannot be read is skipped quietly; the plan page still says so', () => {
  const p = project(PLAN, { html1: false })
  const report = join(tmp, `outside-report-${++n}.md`); writeFileSync(report, '# Leaked\n')
  rmSync(join(p.ev, 'stage-2', 'report.md')); symlinkSync(report, join(p.ev, 'stage-2', 'report.md'))
  const r = plan({ cwd: p.root })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, '')
  assert.equal(r.stdout.trim().split('\n').length, 2, r.stdout)
  assert.equal(existsSync(join(p.ev, 'stage-2', 'report.html')), false)
  assert.ok(existsSync(join(p.ev, 'stage-1', 'report.html')))
  assert.match(readFileSync(join(p.ev, 'index.html'), 'utf8'), /report.md not read: it must be a regular file of at most 2 MB/)
})
