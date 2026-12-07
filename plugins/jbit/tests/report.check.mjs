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
import { renderStage, mdToHtml, escapeHtml, safeTarget, CAP, main } from '../skills/verify/scripts/report.mjs'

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
  'figure', 'figcaption', 'img'])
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
  const ok = spawnSync(process.execPath, [SCRIPT, 'stage', d], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(readFileSync(join(d, 'report.html'), 'utf8'), renderStage(d))
  const again = spawnSync(process.execPath, [SCRIPT, 'stage', d], { encoding: 'utf8' })
  assert.equal(again.status, 0)
  assert.equal(readFileSync(join(d, 'report.html'), 'utf8'), renderStage(d), 'deterministic')
  for (const args of [['plan', d], ['bogus'], [], ['stage', join(tmp, 'nowhere')]]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
    assert.notEqual(r.status, 0, args.join(' '))
    assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr)
  }
  const empty = join(tmp, 'empty'); mkdirSync(empty)
  assert.notEqual(spawnSync(process.execPath, [SCRIPT, 'stage', empty]).status, 0)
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
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"/)
})

test('bad use gets the usage line and exit 2; a missing or non-file report.md says which', () => {
  const d = stage('# T\n')
  for (const args of [['stage'], ['stage', d, 'extra']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
    assert.equal(r.status, 2, args.join(' '))
    assert.match(r.stderr, /^usage: node report.mjs stage <dir>/)
  }
  assert.equal(existsSync(join(d, 'report.html')), false, 'extra arguments render nothing')
  const none = spawnSync(process.execPath, [SCRIPT, 'stage', join(tmp, 'nowhere')], { encoding: 'utf8' })
  assert.match(none.stderr, /^report: no report\.md in /)
  const dirReport = join(tmp, `dir-report-${++n}`); mkdirSync(join(dirReport, 'report.md'), { recursive: true })
  const notFile = spawnSync(process.execPath, [SCRIPT, 'stage', dirReport], { encoding: 'utf8' })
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

test('adversarial lines render in well under a second', { timeout: 20000 }, () => {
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
    const ms = timed(() => mdToHtml(md, { dir: tmp }))
    assert.ok(ms < 500, `${name}: ${Math.round(ms)} ms`)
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
