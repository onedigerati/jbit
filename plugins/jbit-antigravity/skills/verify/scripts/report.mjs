#!/usr/bin/env node
// JBIT report: turns a stage's evidence report (docs/evidence/stage-<n>/report.md, the format in the verify skill's
// "Report" section) into one self-contained page beside it, report.html. Node built-ins only, no Markdown library.
// Every piece of report text is escaped; links are followed only to files inside the stage folder; text proof is shown
// inline, folded and capped; screenshots and videos are shown inline (a video as a player, linked, never embedded), beside
// their before/ file when there is one.
// The plan page (index.html in the evidence folder) pulls the plan's Goal, stages, decisions and open questions together
// with each stage's checks and results from its report.md, under the same escaping and link rules.
// Usage: node report.mjs stage <dir> | node report.mjs plan [plan-file] [evidence-dir]
import { closeSync, lstatSync, openSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)

/** Inline nesting (links in labels, bold, emphasis) past this renders as text; a link's label or target past LINK_SPAN is text. */
const MAX_DEPTH = 8
const LINK_SPAN = 1000
/** Caps on text proof shown inline. */
export const CAP = { lines: 200, bytes: 20 * 1024 }
export const TEXT_EXT = new Set(['.txt', '.log', '.json', '.md', '.diff', '.patch'])
export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp'])
/** Videos (motion evidence) get a player, linked by relative path like a screenshot. */
export const VIDEO_EXT = new Set(['.webm', '.mp4'])
const MEDIA = ext => IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext)

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
/** Escape text for HTML element content and quoted attribute values. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, c => ENTITIES[c])
}

/** Whether path p lies strictly inside folder base (not base itself). */
function inside(base, p) {
  const r = relative(base, p)
  return r !== '' && r !== '..' && !r.startsWith('..' + sep)
}

/**
 * Check a link target from the report. Returns the relative path (posix, inside the stage folder) or null when the
 * target has a scheme (URLs, javascript:, data:, a Windows drive), is absolute, holds a backslash, query, fragment or
 * control character, leaves the folder once resolved, or (when it exists) resolves through a symlink to outside.
 */
export function safeTarget(dir, target) {
  const segs = targetSegs(target)
  if (!segs) return null
  const root = resolve(dir)
  return containedRel(root, resolve(root, ...segs))
}

/**
 * A link target written relative to folder `from` (the plan's folder), checked as safeTarget checks it but against
 * folder `dir` (the evidence folder): the posix path relative to dir, or null when it isn't inside dir.
 */
export function rebaseTarget(from, dir, target) {
  const segs = targetSegs(target)
  if (!segs) return null
  return containedRel(resolve(dir), resolve(from, ...segs))
}

/** A target's path segments, %-decoded, or null for a scheme, absolute path, backslash, query, fragment or control character. */
function targetSegs(target) {
  const raw = String(target).trim()
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null // any scheme, Windows drive letters too
  if (raw.startsWith('/') || /[\\?#]/.test(raw)) return null // absolute or //host, backslash, raw query or fragment
  // Each segment %-decoded (so a#b.txt is linked as a%23b.txt); a segment that won't decode (p%q.txt) is taken as written.
  const segs = raw.split('/').map(s => { try { return decodeURIComponent(s) } catch { return s } })
  if (segs.some(s => /[\0-\x1f\x7f]/.test(s))) return null // control characters, %00 included
  return segs
}

/** A media fragment the player keeps: a time (`t=2`, `t=1.5,3`, `t=npt:0:02`), nothing that needs escaping. */
const TIME_FRAGMENT = /^t=(?:npt:)?[\d:.]+(?:,[\d:.]+)?$/

/**
 * An image or video link with a query or fragment, split as the commit hook reads it: the file part (checked as any
 * link is) and the `#t=…` time a player keeps (any other fragment, and the query, dropped). Null for any other link,
 * so a text file named with a raw ? or # is still refused.
 */
export function mediaParts(target) {
  const m = /^([^?#]*)([?#][\s\S]*)$/.exec(String(target).trim())
  if (!m || !MEDIA(extname(m[1]).toLowerCase())) return null
  const hash = m[2].indexOf('#')
  const frag = hash < 0 ? '' : m[2].slice(hash + 1)
  return { file: m[1], frag: TIME_FRAGMENT.test(frag) ? frag : '' }
}

/** A report link's checked path (opts.link or safeTarget, on the file part of a media link) and kept time fragment. */
function resolveLink(opts, target) {
  const parts = mediaParts(target)
  const want = parts ? parts.file : target
  const rel = opts.link ? opts.link(want) : safeTarget(opts.dir, want)
  return { rel, frag: rel && parts ? parts.frag : '' }
}

/** abs as a posix path relative to root when it lies inside root, through symlinks too; else null. */
function containedRel(root, abs) {
  if (!inside(root, abs)) return null // the containment check: ../, sub/../../, the folder itself
  let real = null
  try { real = realpathSync(abs) } catch {} // missing: nothing to follow
  if (real && !inside(realpathSync(root), real)) return null // a symlink that leaves the folder
  return relative(root, abs).split(sep).join('/')
}

/** The href for a checked relative path: each segment URI-encoded, so it holds no " < > & and is safe in a quoted attribute. */
export function hrefFor(rel) {
  return rel.split('/').map(s => encodeURIComponent(s)).join('/')
}

/** A regular file inside the folder (after symlinks), or null. */
function regularFile(dir, rel) {
  try {
    const abs = resolve(dir, ...rel.split('/'))
    const st = statSync(abs)
    return st.isFile() ? { abs, size: st.size } : null
  } catch { return null }
}

/** Read at most CAP.bytes of a file, and at most CAP.lines lines of that. Never reads the whole of a big file. */
export function readCapped(abs, size, cap = CAP) {
  const want = Math.min(size, cap.bytes)
  const buf = Buffer.alloc(want)
  let got = 0
  const fd = openSync(abs, 'r')
  try {
    while (got < want) {
      const n = readSync(fd, buf, got, want - got, got)
      if (n === 0) break
      got += n
    }
  } finally { closeSync(fd) }
  let text = new TextDecoder('utf-8', { fatal: false }).decode(buf.subarray(0, got))
  const byteCut = size > got
  const lines = text.split('\n')
  if (byteCut ? lines.length > 1 : lines.at(-1) === '') lines.pop() // a partial last line, or the end after a final newline
  let note = ''
  if (lines.length > cap.lines) {
    const rest = lines.length - cap.lines
    text = lines.slice(0, cap.lines).join('\n')
    note = byteCut ? `… truncated after ${cap.lines} lines (file is ${kb(size)})` : `… truncated, ${rest} more line${rest === 1 ? '' : 's'}`
  } else if (byteCut) {
    text = lines.join('\n')
    note = `… truncated after ${kb(cap.bytes)} (file is ${kb(size)})`
  }
  return { text, note }
}

const kb = n => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`

/**
 * Inline Markdown: code spans, links, **bold**, *emphasis*. Everything else is escaped text.
 * ctx (optional) collects attachments for linked files: { dir, shown:Set, attach:[], imageHere(rel) }.
 */
export function inlineToHtml(src, ctx = null, depth = 0) {
  if (depth > MAX_DEPTH) return escapeHtml(src)
  let out = ''
  let i = 0
  let text = ''
  const flush = () => { out += escapeHtml(text); text = '' }
  while (i < src.length) {
    const c = src[i]
    if (c === '\\' && i + 1 < src.length && /[\\`*_[\]()|#!<>-]/.test(src[i + 1])) { text += src[i + 1]; i += 2; continue }
    if (c === '`') {
      const run = /^`+/.exec(src.slice(i))[0]
      const end = src.indexOf(run, i + run.length)
      if (end > -1) {
        flush()
        let code = src.slice(i + run.length, end)
        if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1)
        out += `<code>${escapeHtml(code)}</code>`
        i = end + run.length
        continue
      }
      text += run; i += run.length; continue
    }
    if (c === '[') {
      const m = matchLink(src, i)
      if (m) { flush(); out += renderLink(m.label, m.target, ctx, depth); i = m.end; continue }
    }
    if (c === '*' && src[i + 1] === '*') {
      const end = src.indexOf('**', i + 2)
      if (end > i + 2) { flush(); out += `<strong>${inlineToHtml(src.slice(i + 2, end), ctx, depth + 1)}</strong>`; i = end + 2; continue }
    }
    if (c === '*' && src[i + 1] !== '*' && src[i + 1] !== ' ') {
      const end = src.indexOf('*', i + 1)
      if (end > i + 1 && src[end - 1] !== ' ') { flush(); out += `<em>${inlineToHtml(src.slice(i + 1, end), ctx, depth + 1)}</em>`; i = end + 1; continue }
    }
    text += c; i++
  }
  flush()
  return out
}

/**
 * `[label](target)` at i, with brackets in the label balanced and code spans in it skipped. The label and the target
 * are each searched at most LINK_SPAN characters, so a line of unclosed brackets costs linear time, not quadratic.
 */
export function matchLink(src, i) {
  let depth = 0
  let j = i
  const labelEnd = Math.min(src.length, i + LINK_SPAN)
  for (; j < labelEnd; j++) {
    const c = src[j]
    if (c === '\\') { j++; continue }
    if (c === '`') { const run = /^`+/.exec(src.slice(j))[0]; const e = src.indexOf(run, j + run.length); if (e > -1) { j = e + run.length - 1; continue } }
    if (c === '[') depth++
    else if (c === ']' && --depth === 0) break
  }
  if (j >= labelEnd || src[j + 1] !== '(') return null
  let close = j + 2
  const targetEnd = Math.min(src.length, close + LINK_SPAN)
  for (let d = 1; close < targetEnd; close++) { // the target may hold balanced parentheses
    if (src[close] === '(') d++
    else if (src[close] === ')' && --d === 0) break
  }
  if (close >= targetEnd) return null
  const target = src.slice(j + 2, close).trim().replace(/^<(.*)>$/, '$1')
  return { label: src.slice(i + 1, j), target, end: close + 1 }
}

/** The report's mark, right after a link, for a file git ignores: it stays local, so its text is never put on the page. */
const LOCAL = /^\s*\(local\)/

function renderLink(label, target, ctx, depth = 0) {
  const inner = inlineToHtml(label, null, depth + 1)
  const { rel, frag } = ctx?.dir ? resolveLink(ctx, target) : { rel: null, frag: '' }
  const ext = rel ? extname(rel).toLowerCase() : ''
  // Only text proof, raster images and videos are linked: other types (html, svg, ...) could carry script when opened.
  if (!rel || !(MEDIA(ext) || TEXT_EXT.has(ext))) return `<span class="nolink">${inner} <code>(${escapeHtml(target)})</code></span>`
  const file = regularFile(ctx.dir, rel)
  if (ctx.proof !== false && MEDIA(ext) && ctx.imageHere(rel) && !ctx.shown.has(rel)) { ctx.shown.add(rel); ctx.attach.push(imageHtml(ctx.dir, rel, file, VIDEO_EXT.has(ext), frag)) }
  if (!file) return `<span class="missing">${inner} <small>(not on this machine)</small></span>`
  if (ctx.proof !== false && TEXT_EXT.has(ext) && !ctx.shown.has(rel) && rel !== 'report.md') {
    ctx.shown.add(rel)
    if (ctx.local.has(rel)) { ctx.attach.push(`<p class="trunc">${escapeHtml(rel)}: local, not shown here</p>`); return `<a href="${hrefFor(rel)}">${inner}</a>` }
    let read
    try { read = readCapped(file.abs, file.size) } catch { return `<a href="${hrefFor(rel)}">${inner}</a> <small>(unreadable)</small>` }
    const { text, note } = read
    ctx.attach.push(`<details class="proof"><summary>${escapeHtml(rel)} <small>${kb(file.size)}</small></summary>` +
      `<pre>${escapeHtml(text)}</pre>${note ? `<p class="trunc">${note}</p>` : ''}</details>`)
  }
  return `<a href="${hrefFor(rel)}">${inner}</a>`
}

/**
 * A screenshot, or with video a player (src linked relatively, metadata only until played, starting at a kept `#t=`
 * time), beside its before/ file.
 */
function imageHtml(dir, rel, file, video = false, frag = '') {
  const name = basename(rel)
  const time = video && TIME_FRAGMENT.test(frag) ? `#${escapeHtml(frag)}` : ''
  const media = (r, cap) => video
    ? `<video controls preload="metadata" muted playsinline src="${hrefFor(r)}${time}" aria-label="${escapeHtml(`${cap}: ${name}`)}"><a href="${hrefFor(r)}">${escapeHtml(name)}</a></video>`
    : `<a href="${hrefFor(r)}"><img src="${hrefFor(r)}" loading="lazy" alt="${escapeHtml(`${cap}: ${name}`)}"></a>`
  const shot = (r, f, cap) => f
    ? `<figure>${media(r, cap)}<figcaption>${escapeHtml(cap)}</figcaption></figure>`
    : `<figure><div class="placeholder">${escapeHtml(name)} — local only, not on this machine</div><figcaption>${escapeHtml(cap)}</figcaption></figure>`
  const beforeRel = rel.startsWith('before/') ? null : safeTarget(dir, `before/${name}`)
  const before = beforeRel && regularFile(dir, beforeRel)
  if (before) return `<div class="shots pair">${shot(beforeRel, before, 'before')}${shot(rel, file, 'after')}</div>`
  return `<div class="shots">${shot(rel, file, rel)}</div>`
}

/**
 * The link targets in a line, found as inlineToHtml finds them (escapes and code spans skipped, matchLink's parsing);
 * with onlyLocal, just those marked `(local)` right after the link.
 */
export function linkTargets(src, onlyLocal = false) {
  const out = []
  for (let i = 0; i < src.length;) {
    const c = src[i]
    if (c === '\\') { i += 2; continue }
    if (c === '`') {
      const run = /`+/y; run.lastIndex = i; const r = run.exec(src)[0]
      const end = src.indexOf(r, i + r.length)
      i = end > -1 ? end + r.length : i + r.length
      continue
    }
    if (c === '[') {
      const m = matchLink(src, i)
      if (m) { if (!onlyLocal || LOCAL.test(src.slice(m.end, m.end + 12))) out.push(m.target); i = m.end; continue }
    }
    i++
  }
  return out
}

/** Split a table row on unescaped pipes; `\|` becomes a plain pipe in the cell, code spans included. */
export function splitRow(line) {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  const cells = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue }
    if (s[i] === '|') { cells.push(cur.trim()); cur = ''; continue }
    cur += s[i]
  }
  cells.push(cur.trim())
  return cells
}

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
/** A table's delimiter row (|---|:--:|), checked cell by cell: no regex with nested quantifiers to backtrack on. */
export function isSepRow(line) {
  let s = (line ?? '').trim()
  if (!s.includes('-')) return false
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').every(c => /^:?-+:?$/.test(c.trim()))
}

/** An ATX heading by string ops (CommonMark: a closing # run counts only after a space or tab), or null. */
export function parseHeading(line) {
  const m = /^#{1,6}(?=[ \t]|$)/.exec(line)
  if (!m) return null
  let text = line.slice(m[0].length).trim()
  let k = text.length
  while (k > 0 && text[k - 1] === '#') k--
  if (k === 0) text = ''
  else if (k < text.length && (text[k - 1] === ' ' || text[k - 1] === '\t')) text = text.slice(0, k).trim()
  return { level: m[0].length, text }
}

function resultBadge(cellSrc) {
  const plain = cellSrc.replace(/[`*]/g, '').trim().toLowerCase()
  const kind = plain === 'pass' ? 'pass' : plain === 'fail' ? 'fail' : 'other'
  const mark = { pass: '✓', fail: '✗', other: '•' }[kind]
  return `<span class="badge ${kind}"><span aria-hidden="true">${mark}</span> ${inlineToHtml(cellSrc)}</span>`
}

/**
 * Markdown blocks to HTML: headings, tables, lists, fenced code, paragraphs (one <p> per line, a leading `Label:` set
 * off). opts: { dir } to follow links into the stage folder and attach proof and screenshots; { link } to check targets
 * another way (target => path inside dir, or null); { proof: false } to link files without attaching them.
 */
export function mdToHtml(md, opts = {}) {
  const lines = String(md).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  // A screenshot is shown where a list item links it (the Screenshots list), else at its first link.
  const listed = new Set()
  if (opts.dir) for (const l of lines) if (LIST.test(l)) for (const t of linkTargets(l)) { const r = resolveLink(opts, t).rel; if (r) listed.add(r) }
  // A text file marked (local) anywhere in the report is linked, never inlined: git ignores it, and the page is committed.
  const local = new Set()
  if (opts.dir) for (const l of lines) for (const t of linkTargets(l, true)) { const r = resolveLink(opts, t).rel; if (r) local.add(r) }
  const shown = new Set()
  const mk = inList => ({ dir: opts.dir, link: opts.link, proof: opts.proof, shown, local, attach: [], imageHere: rel => inList || !listed.has(rel) })
  const inline = (s, inList = false) => { const ctx = opts.dir ? mk(inList) : null; return { html: inlineToHtml(s, ctx), attach: ctx ? ctx.attach.join('') : '' } }

  const out = []
  let title = null
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const fence = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fence) {
      const body = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++])
      i++
      out.push(`<pre class="code">${escapeHtml(body.join('\n'))}</pre>`)
      continue
    }
    const h = parseHeading(line)
    if (h) {
      const { level } = h
      const { html, attach } = inline(h.text)
      if (level === 1 && title === null) {
        title = h.text
        out.push(`<h1>${html}</h1>${attach}`)
        if (i + 1 < lines.length && /^Verified\b/.test(lines[i + 1])) { const v = inline(lines[i + 1]); out.push(`<p class="verified">${v.html}</p>${v.attach}`); i++ }
      } else out.push(`<h${level}>${html}</h${level}>${attach}`)
      i++
      continue
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && isSepRow(lines[i + 1])) {
      const head = splitRow(line)
      const resultCol = Math.max(0, head.findIndex(c => c.toLowerCase() === 'result'))
      const hasResult = head.some(c => c.toLowerCase() === 'result')
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = splitRow(lines[i++])
        while (cells.length < head.length) cells.push('')
        let attach = ''
        const tds = cells.map((src, k) => {
          const label = ` data-label="${escapeHtml((head[k] ?? '').replace(/[`*\\]/g, ''))}"`
          if (hasResult && k === resultCol) return `<td class="result"${label}>${resultBadge(src)}</td>`
          const r = inline(src)
          attach += r.attach
          return `<td${label}>${r.html}</td>`
        })
        rows.push(`<tr>${tds.join('')}</tr>`)
        if (attach) rows.push(`<tr class="attach"><td colspan="${cells.length}">${attach}</td></tr>`)
      }
      out.push(`<div class="table"><table><thead><tr>${head.map(c => `<th>${inlineToHtml(c)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`)
      continue
    }
    if (LIST.test(line)) {
      const ordered = /^\s*\d/.test(line)
      const items = []
      while (i < lines.length && lines[i].trim()) {
        const m = LIST.exec(lines[i])
        if (m) items.push(m[3])
        else if (items.length) items[items.length - 1] += ' ' + lines[i].trim()
        else break
        i++
      }
      const lis = items.map(s => { const r = inline(s, true); return `<li>${r.html}${r.attach}</li>` })
      out.push(ordered ? `<ol>${lis.join('')}</ol>` : `<ul>${lis.join('')}</ul>`)
      continue
    }
    // Paragraph lines: each its own line, until a blank line or another block starts.
    while (i < lines.length && lines[i].trim() && !LIST.test(lines[i]) && !parseHeading(lines[i]) && !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
      !(lines[i].trim().startsWith('|') && isSepRow(lines[i + 1]))) {
      const l = lines[i++]
      const lab = /^([A-Za-z][A-Za-z ]{0,30}):(\s|$)(.*)$/.exec(l)
      if (lab) {
        const r = inline(lab[3])
        out.push(`<p class="line"><span class="label">${lab[1]}:</span> ${r.html}</p>${r.attach}`)
      } else {
        const r = inline(l)
        out.push(`<p>${r.html}</p>${r.attach}`)
      }
    }
  }
  return { html: out.join('\n'), title }
}

const STYLE = `
:root{color-scheme:light dark;--bg:#fbfbfa;--fg:#1d1d1f;--muted:#5f6368;--line:#d9d9de;--card:#ffffff;--code:#f1f1f3;
--pass-bg:#e3f4e8;--pass-fg:#14632f;--fail-bg:#fde7e7;--fail-fg:#9b1c1c;--other-bg:#fff2d6;--other-fg:#7a4b00;--link:#0b57d0}
@media (prefers-color-scheme: dark){:root{--bg:#141416;--fg:#e8e8ea;--muted:#a0a0a8;--line:#36363c;--card:#1d1d21;--code:#26262b;
--pass-bg:#173a24;--pass-fg:#8ee0a8;--fail-bg:#4a1d1d;--fail-fg:#ffb4b4;--other-bg:#43350f;--other-fg:#ffd98a;--link:#8ab4f8}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
main{max-width:1200px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:1.6rem;line-height:1.25;margin:0 0 4px}
h2{font-size:1.2rem;margin:32px 0 8px;padding-top:12px;border-top:1px solid var(--line)}
h3,h4,h5,h6{font-size:1rem;margin:24px 0 6px}
p{margin:6px 0;overflow-wrap:anywhere}
.verified{color:var(--muted);margin-bottom:20px}
.label{font-weight:600}
a{color:var(--link)}
code{font:0.88em/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code);padding:1px 4px;border-radius:4px;overflow-wrap:anywhere}
pre{font:12.5px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code);padding:10px 12px;border-radius:6px;overflow:auto;max-height:28em;margin:6px 0;white-space:pre}
.table{overflow-x:auto;border:1px solid var(--line);border-radius:8px;background:var(--card);margin:12px 0}
table{border-collapse:collapse;width:100%;min-width:640px}
th,td{text-align:left;vertical-align:top;padding:10px 12px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
th{font-size:.85rem;color:var(--muted);font-weight:600}
th:first-child{width:50%}
tbody tr:last-child td{border-bottom:0}
td.result{white-space:nowrap}
tr.attach td{padding-top:0;background:var(--card)}
tr:has(+ tr.attach) td{border-bottom:0}
.badge{display:inline-block;padding:2px 9px;border-radius:999px;font-weight:600;font-size:.85rem;border:1px solid currentColor}
.badge code{background:transparent;padding:0}
.pass{background:var(--pass-bg);color:var(--pass-fg)}
.fail{background:var(--fail-bg);color:var(--fail-fg)}
.other{background:var(--other-bg);color:var(--other-fg)}
.nolink code{color:var(--muted)}
.missing{color:var(--muted)}
details.proof{margin:6px 0;border:1px solid var(--line);border-radius:6px;padding:4px 10px;background:var(--card)}
details.proof summary{cursor:pointer;font:0.85rem ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
details.proof small{color:var(--muted)}
.trunc{color:var(--muted);font-size:.85rem;font-style:italic}
ul,ol{padding-left:22px}
li{margin:6px 0;overflow-wrap:anywhere}
.shots{display:grid;gap:12px;margin:10px 0;grid-template-columns:minmax(0,1fr)}
.shots.pair{grid-template-columns:repeat(2,minmax(0,480px))}
@media (max-width:640px){.shots.pair{grid-template-columns:minmax(0,1fr)}
.table{border:0;background:transparent}
table{min-width:0}
thead{display:none}
table,tbody,tr,td{display:block;width:auto}
tbody tr:not(.attach){border:1px solid var(--line);border-radius:8px 8px 0 0;background:var(--card);margin-top:12px}
tbody tr:not(.attach):not(:has(+ tr.attach)){border-radius:8px}
tr.attach{border:1px solid var(--line);border-top:0;border-radius:0 0 8px 8px}
td{border-bottom:0;padding:6px 12px}
td[data-label]::before{content:attr(data-label);display:block;font-size:.75rem;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}
tr.attach td{padding:4px 12px 8px}}
figure{margin:0}
figure img{display:block;max-width:100%;height:auto;max-height:80vh;object-fit:contain;border:1px solid var(--line);border-radius:6px;background:var(--card)}
.shots:not(.pair) img,.shots:not(.pair) video{max-width:min(100%,900px)}
figure video{display:block;width:100%;max-height:80vh;border:1px solid var(--line);border-radius:6px;background:#000}
figcaption{font-size:.8rem;color:var(--muted);margin-top:4px;overflow-wrap:anywhere}
.stage{border:1px solid var(--line);border-radius:8px;background:var(--card);padding:4px 16px 8px;margin:16px 0}
.stage h3{margin:12px 0 4px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;overflow-wrap:anywhere}
.stage .summary{color:var(--muted)}
.stage .table{background:var(--bg)}
table.checks th:first-child{width:auto}
table.checks td.result{width:1%}
.stagelink{font-weight:600}
.placeholder{display:flex;align-items:center;justify-content:center;min-height:120px;padding:16px;text-align:center;border:1px dashed var(--line);border-radius:6px;color:var(--muted);background:var(--card);overflow-wrap:anywhere}
`

/** The page shell: one file, one inline stylesheet, no script, no external URL. */
export function pageShell(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`
}

const MAX_REPORT = 2 * 1024 * 1024

/** Read a Markdown file that must be a regular file (not a symlink) of at most 2 MB; `missing` is the message when absent. */
export function readRegular(path, missing) {
  let st
  try { st = lstatSync(path) } catch { throw new Error(missing) }
  if (st.isSymbolicLink()) throw new Error(`${path} is a symlink; it must be a regular file`)
  if (!st.isFile()) throw new Error(`${path} is not a file`)
  if (st.size > MAX_REPORT) throw new Error(`${path} is over 2 MB`)
  return readFileSync(path, 'utf8')
}

/** Write <dir>/<name> by a new temp file renamed over it: a symlink planted at either name is replaced, not followed. */
export function writeReplacing(dir, name, html) {
  const tmp = join(dir, `.${name}.${process.pid}.tmp`)
  writeFileSync(tmp, html, { flag: 'wx' })
  try { renameSync(tmp, join(dir, name)) } catch (err) { rmSync(tmp, { force: true }); throw err }
  return join(dir, name)
}

/** Render <dir>/report.md as a page; returns the HTML. Throws if there is no report.md. */
export function renderStage(dir) {
  const md = readRegular(join(dir, 'report.md'), `no report.md in ${dir}`)
  const { html, title } = mdToHtml(md, { dir })
  return pageShell((title ?? basename(resolve(dir))).replace(/[`*]/g, ''), html)
}

/** Caps on the plan page: stages shown, and check rows read from each stage's report. */
export const MAX_STAGES = 100
export const MAX_ROWS = 500

const mdLines = md => String(md).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')

/**
 * A plan file's parts: { title, sections: Map(lower-case name -> body text), stages: [{ k, done, name, summary }] }.
 * Sections are the `## ` headings outside fenced code; stages are `- [x] 1. Name — summary` lines in `## Stages`.
 */
export function parsePlan(md) {
  let title = null
  let cur = null
  let fence = null
  const sections = new Map()
  for (const line of mdLines(md)) {
    const f = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fence) { if (line.trim().startsWith(fence)) fence = null }
    else if (f) fence = f[1]
    else {
      const h = parseHeading(line)
      if (h?.level === 1 && title === null && cur === null) { title = h.text; continue }
      if (h?.level === 2) { cur = h.text.toLowerCase(); if (!sections.has(cur)) sections.set(cur, []); continue }
    }
    if (cur !== null) sections.get(cur).push(line)
  }
  const stages = []
  const seen = new Set()
  let more = 0
  for (const line of sections.get('stages') ?? []) {
    const m = /^[-*+]\s+\[([ xX])\]\s+(\d{1,6})\.\s+(.*)$/.exec(line) // top level only: an indented sub-item is not a stage
    if (!m) continue
    const k = String(Number(m[2]))
    if (seen.has(k)) continue // a repeated number: the first one stands
    seen.add(k)
    if (stages.length >= MAX_STAGES) { more++; continue }
    const cut = m[3].indexOf(' — ')
    stages.push({ k, done: m[1] !== ' ', name: cut > -1 ? m[3].slice(0, cut) : m[3], summary: cut > -1 ? m[3].slice(cut + 3) : '' })
  }
  return { title, sections: new Map([...sections].map(([k, v]) => [k, v.join('\n')])), stages, more }
}

/**
 * The checks in a report's first table with Check and Result columns: { rows: [{ check, result }] (cell source, `\|`
 * unescaped), more }: at most `max` rows are read, and `more` counts the table's rows past them.
 */
export function reportChecks(md, max = MAX_ROWS) {
  const ls = mdLines(md)
  for (let i = 0; i + 1 < ls.length; i++) {
    if (!ls[i].trim().startsWith('|') || !isSepRow(ls[i + 1])) continue
    const head = splitRow(ls[i]).map(c => c.replace(/[`*]/g, '').toLowerCase())
    const ci = head.indexOf('check'), ri = head.indexOf('result')
    if (ci < 0 || ri < 0) continue
    const rows = []
    let more = 0
    for (let j = i + 2; j < ls.length && ls[j].trim().startsWith('|'); j++) {
      if (rows.length >= max) { more++; continue }
      const cells = splitRow(ls[j])
      rows.push({ check: cells[ci] ?? '', result: cells[ri] ?? '' })
    }
    return { rows, more }
  }
  return { rows: [], more: 0 }
}

/** A file in the evidence folder at a fixed relative path, checked by safeTarget's rules and a regular file; else null. */
function evidenceFile(evDir, rel) {
  const r = safeTarget(evDir, rel)
  return regularFile(evDir, r) ? r : null
}

const STATUS = {
  true: '<span class="badge pass"><span aria-hidden="true">✓</span> done</span>',
  false: '<span class="badge other"><span aria-hidden="true">•</span> not done</span>',
}

/** One stage: number, name, done or not, summary, its checks and results from its report.md, and a link to its page. */
function stageHtml(st, evDir, inline) {
  const dir = `stage-${st.k}`
  let md = null
  let unread = ''
  if (safeTarget(evDir, dir)) { // the stage folder stays inside, through symlinks; readRegular refuses a symlinked report.md
    try { md = readRegular(join(evDir, dir, 'report.md'), '') } catch (err) {
      if (err.message) unread = '<p class="missing">report.md not read: it must be a regular file of at most 2 MB</p>'
    }
  }
  const page = evidenceFile(evDir, `${dir}/report.html`)
  const link = page ? `<a href="${hrefFor(page)}">Stage page</a>`
    : md !== null ? `<a href="${hrefFor(`${dir}/report.md`)}">report.md</a> <small>(no stage page yet)</small>`
      : '<span class="missing">no report yet</span>'
  let checks = ''
  if (md !== null) {
    const { rows: found, more } = reportChecks(md)
    const rows = found.map(c =>
      `<tr><td data-label="Check">${inlineToHtml(c.check)}</td><td class="result" data-label="Result">${resultBadge(c.result)}</td></tr>`)
    checks = rows.length
      ? `<div class="table"><table class="checks"><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` +
        (more ? `<p class="trunc">… ${more} more checks, not shown</p>` : '')
      : '<p class="missing">no checks table in its report</p>'
  }
  return `<div class="stage"><h3><span>${escapeHtml(st.k)}. ${inline(st.name)}</span> ${STATUS[st.done]}</h3>` +
    (st.summary ? `<p class="summary">${inline(st.summary)}</p>` : '') + checks + unread + `<p class="stagelink">${link}</p></div>`
}

/**
 * Render the plan page for the evidence folder; returns the HTML. Links in the plan are written from the plan's folder:
 * each is rebased to the evidence folder and followed only when it stays inside it. Throws for a missing or irregular plan.
 */
export function renderPlan(planFile, evDir) {
  const plan = parsePlan(readRegular(planFile, `no plan file at ${planFile}`))
  const from = dirname(resolve(planFile))
  const opts = { dir: evDir, link: t => rebaseTarget(from, evDir, t), proof: false }
  const inline = src => inlineToHtml(src, { ...opts, shown: new Set(), attach: [], imageHere: () => false })
  const section = name => {
    const src = plan.sections.get(name)
    return src?.trim() ? mdToHtml(src, opts).html : '<p class="missing">none</p>'
  }
  const title = plan.title ?? 'Plan'
  const body = [
    `<h1>${inline(title)}</h1>`,
    '<h2>Goal</h2>', section('goal'),
    '<h2>Stages</h2>', plan.stages.length ? plan.stages.map(st => stageHtml(st, evDir, inline)).join('\n') +
      (plan.more ? `\n<p class="trunc">… ${plan.more} more stages, not shown</p>` : '') : '<p class="missing">no stages</p>',
    '<h2>Decisions</h2>', section('decisions'),
    '<h2>Open questions</h2>', section('open questions'),
  ].join('\n')
  return pageShell(title.replace(/[`*]/g, ''), body)
}

const USAGE = 'usage: node report.mjs stage <dir>   (reads <dir>/report.md, writes <dir>/report.html)' +
  ' | node report.mjs plan [plan-file] [evidence-dir]   (defaults docs/PLAN.md docs/evidence; writes <evidence-dir>/index.html)'

export function main(argv) {
  const [cmd, ...args] = argv
  const ok = (cmd === 'stage' && args.length === 1 && args[0]) || (cmd === 'plan' && args.length <= 2 && args.every(Boolean))
  if (!ok) {
    console.error(USAGE)
    return 2
  }
  try {
    if (cmd === 'stage') {
      console.log(`wrote ${writeReplacing(args[0], 'report.html', renderStage(args[0]))}`)
      return 0
    }
    const [planFile = 'docs/PLAN.md', evDir = 'docs/evidence'] = args
    const { stages } = parsePlan(readRegular(planFile, `no plan file at ${planFile}`))
    let st
    try { st = statSync(evDir) } catch { throw new Error(`no evidence folder at ${evDir}`) }
    if (!st.isDirectory()) throw new Error(`${evDir} is not a folder`)
    // each listed stage's page first, so the plan page links every one; a report that can't be read is skipped here,
    // and the plan page says so
    for (const { k } of stages) {
      const dir = `stage-${k}`
      if (!safeTarget(evDir, dir)) continue
      let html
      try { html = renderStage(join(evDir, dir)) } catch { continue }
      console.log(`wrote ${writeReplacing(join(evDir, dir), 'report.html', html)}`)
    }
    console.log(`wrote ${writeReplacing(evDir, 'index.html', renderPlan(planFile, evDir))}`)
    return 0
  } catch (err) {
    console.error(`report: ${err.message}`)
    return 1
  }
}

const realOrSame = p => { try { return realpathSync(p) } catch { return resolve(p) } }
if (process.argv[1] && realOrSame(process.argv[1]) === realOrSame(SELF)) process.exitCode = main(process.argv.slice(2))
