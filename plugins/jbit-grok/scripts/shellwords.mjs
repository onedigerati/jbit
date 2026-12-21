// Reads a shell command line the way the ~/.grok guard needs it: word by word, with quotes, backslash escapes, plain
// variables (`$X`, `${X}`, `${X:-word}`), `*`/`?`/simple `[…]` globs and flat `{a,b}` braces kept as what they are, so a
// spelling that only reaches `~/.grok` once the shell expands it (`~/.gr?k/auth.json`, `~/.g\rok`, `~/.gr[o]k`,
// `gr""ok plugin …`, `g=grok; $g plugin …`) is judged by where it could land, not by its letters. A word it can't pin
// down counts as reaching whatever it could reach; a nested or sequence brace and a class it can't match exactly read as
// globs. What it doesn't model (substitutions it can't work out, backquotes, arithmetic, other parameter expansions,
// ANSI-C escapes, a heredoc body's substitutions) it reports in `opts.flags`, and the text of every command it finds
// inside them in `subs`; the guard (map.mjs UNMODELED) adds the rest it finds in the text.
import { isAbsolute, posix } from 'node:path'

/** A token of a word: literal text, a glob (`*`, `?`, `[…]`), anything (an expansion it can't resolve), or braces. */
const lit = v => ({ t: 'l', v })
const glob = v => ({ t: 'g', v })
const ANY = { t: 'a' }

const NAME = /^[A-Za-z_][A-Za-z0-9_]*/

/**
 * The end (index past the close) of a balanced `open…close` starting at `i` (at `open`), or -1. A bracket inside quotes
 * doesn't count, and in double quotes a backslash escapes the next character, as in bash. (An unquoted backslash before
 * a bracket isn't read: the text cut either way is judged, as a substitution or as the rest of the line, and a `(( … ))`
 * holding one is refused.)
 */
function balanced(s, i, open, close) {
  let depth = 0
  for (let j = i; j < s.length; j++) {
    const c = s[j]
    if (c === "'") {
      const k = s.indexOf("'", j + 1)
      if (k < 0) return -1
      j = k
    } else if (c === '"') {
      // in double quotes a backslash escapes the next character (`"\""` is one quote), as in bash
      let k = j + 1
      while (k < s.length && s[k] !== '"') k += s[k] === '\\' ? 2 : 1
      j = k
    } else if (c === open) depth++
    else if (c === close && --depth === 0) return j + 1
  }
  return -1
}

/**
 * Every `$(…)` and backquoted command inside text the reader doesn't read word by word (an arithmetic or operator
 * expansion, a heredoc body the shell expands): the caller judges them as commands of their own. Whether any was found.
 */
function innerSubs(text, subs) {
  let found = false
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '$' && text[i + 1] === '(' && text[i + 2] !== '(') {
      const end = balanced(text, i + 1, '(', ')')
      subs.push(text.slice(i + 2, end < 0 ? text.length : end - 1))
      found = true
    } else if (text[i] === '`') {
      const k = text.indexOf('`', i + 1)
      subs.push(text.slice(i + 1, k < 0 ? text.length : k))
      found = true
      i = k < 0 ? text.length : k
    }
  }
  return found
}

/**
 * A heredoc delimiter as bash takes it from the word as written: nothing expanded (`<<$HOME` ends at a line `$HOME`), and
 * quotes removed: `'…'`, `"…"`, `\\x`, and `$'…'` and `$"…"` (`<<$'A'` ends at `A`). `expands`: no quote of any kind, so
 * the body expands. Undefined for one it can't read exactly (an escape inside `$'…'`, an unclosed quote).
 */
export function heredocDelim(raw) {
  let delim = ''
  let quoted = false
  for (let i = 0; i < raw.length; ) {
    const c = raw[i]
    if (c === '$' && (raw[i + 1] === "'" || raw[i + 1] === '"')) {
      const q = raw[i + 1]
      const k = raw.indexOf(q, i + 2)
      if (k < 0) return undefined
      const body = raw.slice(i + 2, k)
      if (/[\\$`]/.test(body)) return undefined
      delim += body
      quoted = true
      i = k + 1
    } else if (c === "'") {
      const k = raw.indexOf("'", i + 1)
      if (k < 0) return undefined
      delim += raw.slice(i + 1, k)
      quoted = true
      i = k + 1
    } else if (c === '"') {
      let k = i + 1
      while (k < raw.length && raw[k] !== '"') {
        if (raw[k] === '\\' && /[$`"\\\n]/.test(raw[k + 1] ?? '')) k++
        delim += raw[k++]
      }
      if (k >= raw.length) return undefined
      quoted = true
      i = k + 1
    } else if (c === '\\') {
      if (i + 1 >= raw.length) return undefined
      delim += raw[i + 1]
      quoted = true
      i += 2
    } else {
      delim += c
      i++
    }
  }
  return { delim, expands: !quoted }
}

/** The flag for a `(( … ))` the reader can't be sure is arithmetic (map.mjs refuses a line holding one). */
export const AMBIGUOUS = 'a `(( … ))` that may be subshells'

/** Splits a flat brace body at its commas, or null when it has none (a nested brace reads as a glob, and as unmodeled). */
function braceOptions(body) {
  const out = body.split(',')
  return out.length > 1 && !/[{}]/.test(body) ? out : null
}

/**
 * The line's simple commands, in order: `{ words, redirs, stdin }`, each word `{ tokens, plain, quoted }` (`plain`: no quote,
 * escape, expansion, glob or brace touched it; `quoted`: it opens with a quote), `redirs` the words a `>`-style redirect
 * writes to, `stdin` what a here-string or heredoc feeds it (`{ word }`, or a body's `{ text, expands }`). `subs` collects the text of every `$(…)` and backquote, which the caller judges as commands of their own.
 * `vars.get(name)` resolves `$NAME` (tokens, or undefined when unset); `opts.sub(text)` may give a substitution's value
 * as tokens (else it reads as anything). A backslash-newline is a line continuation, unquoted and in double quotes.
 */
export function parseLine(s, vars, subs = [], opts = {}) {
  const commands = []
  let cmd = { words: [], redirs: [], stdin: [] }
  let word = null
  let redirect = null // 'w' (write target next), 'r' (read target, ignored), 'h' (heredoc delimiter), 's' (here-string)
  const heredocs = []
  const startWord = () => {
    if (!word) word = { tokens: [], plain: true, quoted: s[i] === "'" || s[i] === '"' || (s[i] === '$' && s[i + 1] === "'"), start: i }
  }
  const endWord = () => {
    if (!word) return
    word.tokens = merged(word.tokens)
    if (redirect === 'w') cmd.redirs.push(word)
    else if (redirect === 'h') {
      const d = heredocDelim(s.slice(word.start, i))
      // one the reader can't work out exactly: its body is read as commands (never skipped past what bash runs)
      if (d) heredocs.push({ ...d, cmd })
      else opts.flags?.push('a heredoc delimiter it can\'t read')
    }
    else if (redirect === 's') cmd.stdin.push({ word })
    else if (redirect !== 'r') cmd.words.push(word)
    redirect = null
    word = null
  }
  const endCmd = () => {
    endWord()
    redirect = null
    if (cmd.words.length || cmd.redirs.length) commands.push(cmd)
    cmd = { words: [], redirs: [], stdin: [] }
  }
  /** A backquoted command at `i`: anything in the word, its text a substitution; the index past it. */
  const backquote = i => {
    const k = s.indexOf('`', i + 1)
    subs.push(s.slice(i + 1, k < 0 ? s.length : k))
    opts.flags?.push('a backquote')
    word.plain = false
    word.tick = true
    word.tokens.push(ANY)
    return k < 0 ? s.length : k + 1
  }
  /** A `$…` expansion at `i`: its tokens and the index past it. */
  const dollar = (i, quoted) => {
    const rest = s.slice(i + 1)
    if (rest.startsWith('((')) {
      const end = balanced(s, i + 1, '(', ')')
      opts.flags?.push('arithmetic')
      innerSubs(s.slice(i + 3, end < 0 ? s.length : end), subs)
      return { tokens: [ANY], next: end < 0 ? s.length : end }
    }
    if (rest[0] === '(') {
      const end = balanced(s, i + 1, '(', ')')
      const text = s.slice(i + 2, end < 0 ? s.length : end - 1)
      subs.push(text)
      const value = opts.sub?.(text)
      if (!value) opts.flags?.push('substitution')
      return { tokens: value ?? [ANY], next: end < 0 ? s.length : end }
    }
    if (rest[0] === '{') {
      const end = balanced(s, i + 1, '{', '}')
      const body = s.slice(i + 2, end < 0 ? s.length : end - 1)
      const next = end < 0 ? s.length : end
      if (NAME.test(body) && NAME.exec(body)[0] === body) return { tokens: vars.get(body) ?? [ANY], next }
      // `${X:-default}`, `${X-default}`, `${X:=default}`: the value when set, else the default
      // (a default with quotes, escapes or expansions of its own is unmodeled)
      const m = /^([A-Za-z_][A-Za-z0-9_]*)(:?)([-=])([^'"\\$`{}]*)$/.exec(body)
      if (m) {
        const v = vars.get(m[1])
        if (v && !(m[2] && v.length === 0)) return { tokens: v, next }
        if (v === undefined || m[2]) return { tokens: tokensOf(m[4], vars, subs, opts), next }
      }
      opts.flags?.push('parameter')
      innerSubs(body, subs)
      return { tokens: [ANY], next }
    }
    if (rest[0] === "'" && !quoted) {
      // `$'…'`: its text when it has no escapes; with escapes, anything (and unmodeled)
      let k = i + 2
      while (k < s.length && s[k] !== "'") k += s[k] === '\\' ? 2 : 1
      const body = s.slice(i + 2, k)
      if (body.includes('\\')) opts.flags?.push('an ANSI-C string with escapes')
      return { tokens: [body.includes('\\') ? ANY : lit(body)], next: k + 1 }
    }
    const m = NAME.exec(rest)
    if (m) return { tokens: vars.get(m[0]) ?? [ANY], next: i + 1 + m[0].length }
    // `$1`, `$@`, `$$`…: anything
    if (/^[0-9@*#?$!-]/.test(rest)) return { tokens: [ANY], next: i + 2 }
    return { tokens: [lit('$')], next: i + 1 }
  }
  let i = 0
  while (i < s.length) {
    const c = s[i]
    // the delimiter word may end at the line break itself
    if (c === '\n') endWord()
    if (c === '\n' && heredocs.length) {
      endCmd()
      // a heredoc's body is data, not commands: skip to each delimiter line. With an unquoted delimiter the shell runs
      // the body's substitutions, which are judged as commands of their own
      let j = i + 1
      for (const { delim, expands, cmd: owner } of heredocs.splice(0)) {
        const from = j
        let to = s.length
        while (j < s.length) {
          const eol = s.indexOf('\n', j)
          const lineText = s.slice(j, eol < 0 ? s.length : eol)
          const start = j
          j = eol < 0 ? s.length : eol + 1
          if (lineText.replace(/^\t+/, '') === delim) {
            to = start
            break
          }
        }
        // the body is the command's input (what `xargs` turns into words)
        owner.stdin.push({ text: s.slice(from, to), expands })
        if (expands && innerSubs(s.slice(from, j), subs)) opts.flags?.push('a heredoc body with substitutions')
      }
      i = j
      continue
    }
    if (c === ' ' || c === '\t') {
      endWord()
      i++
      continue
    }
    if (c === '#' && !word) {
      const eol = s.indexOf('\n', i)
      i = eol < 0 ? s.length : eol
      continue
    }
    // `(( … ))` opening a command: arithmetic (its `<<` is a shift, not a heredoc)
    const arith = c === '(' && s[i + 1] === '(' && !word ? balanced(s, i, '(', ')') : -1
    // (`((cmd) )` is two subshells: read as commands below)
    if (arith > 0 && s[arith - 2] === ')' && balanced(s, i + 1, '(', ')') === arith - 1) {
      const end = arith
      // what bash would take for arithmetic only maybe (quotes, `;`, a newline, a backquote or an escape inside), when
      // reading it as subshells could hide a command: the guard refuses the line
      const last = cmd.words[cmd.words.length - 1]
      const cFor = last?.tokens.length === 1 && last.tokens[0].t === 'l' && last.tokens[0].v === 'for'
      if ((cFor ? /["'`\n\\]/ : /["'`;\n\\]/).test(s.slice(i + 2, end - 2))) opts.flags?.push(AMBIGUOUS)
      opts.flags?.push('arithmetic')
      innerSubs(s.slice(i + 2, end < 0 ? s.length : end - 2), subs)
      endCmd()
      i = end < 0 ? s.length : end
      continue
    }
    if (c === ';' || c === '\n' || c === '(' || c === ')' || c === '|' || (c === '&' && s[i + 1] !== '>')) {
      endCmd()
      i += (c === '|' || c === '&') && s[i + 1] === c ? 2 : 1
      continue
    }
    if (c === '>' || c === '<' || (c === '&' && s[i + 1] === '>')) {
      // a word of digits before it is a file descriptor
      if (word && word.plain && word.tokens.every(t => t.t === 'l' && /^\d+$/.test(t.v))) word = null
      endWord()
      let op = c
      let j = i + 1
      while (j < s.length && /[<>&|-]/.test(s[j]) && op.length < 3) op += s[j++]
      if (/^(?:\d*)>&/.test(op) || op === '<&') {
        // `2>&1`, `>&-`: a descriptor, unless a file name follows (`>&file`)
        const m = /^\s*(\d+|-)(?=$|[\s;&|)])/.exec(s.slice(j))
        if (m) {
          i = j + m[0].length
          continue
        }
        redirect = 'w'
      } else if (op === '<<<') redirect = 's'
      else if (op.startsWith('<<')) redirect = 'h'
      else if (op === '<') redirect = 'r'
      else redirect = 'w'
      i = j
      while (s[i] === ' ' || s[i] === '\t') i++
      continue
    }
    if (c === '\\' && s[i + 1] === '\n') {
      i += 2
      continue
    }
    startWord()
    if (c === "'") {
      const k = s.indexOf("'", i + 1)
      word.tokens.push(lit(s.slice(i + 1, k < 0 ? s.length : k)))
      word.plain = false
      i = k < 0 ? s.length : k + 1
      continue
    }
    if (c === '"') {
      word.plain = false
      let j = i + 1
      let text = ''
      while (j < s.length && s[j] !== '"') {
        if (s[j] === '\\' && s[j + 1] === '\n') j += 2
        else if (s[j] === '\\' && /[$`"\\]/.test(s[j + 1] ?? '')) {
          text += s[j + 1]
          j += 2
        } else if (s[j] === '$') {
          if (text) word.tokens.push(lit(text))
          text = ''
          const d = dollar(j, true)
          word.tokens.push(...d.tokens)
          j = d.next
        } else if (s[j] === '`') {
          // a backquoted command: anything, judged as a command of its own (the word is marked)
          if (text) word.tokens.push(lit(text))
          text = ''
          j = backquote(j)
        } else text += s[j++]
      }
      if (text) word.tokens.push(lit(text))
      i = j + 1
      continue
    }
    if (c === '\\') {
      word.plain = false
      word.tokens.push(lit(s[i + 1] ?? ''))
      i += 2
      continue
    }
    if (c === '$') {
      const d = dollar(i, false)
      if (!(d.tokens.length === 1 && d.tokens[0].t === 'l' && d.tokens[0].v === '$')) word.plain = false
      word.tokens.push(...d.tokens)
      i = d.next
      continue
    }
    if (c === '*' || c === '?') {
      word.plain = false
      word.tokens.push(glob(c))
      i++
      continue
    }
    if (c === '[') {
      // the class's end, past a leading `!`/`^` and `]`, `[:name:]` classes and escapes
      let k = i + 1
      if (s[k] === '!' || s[k] === '^') k++
      if (s[k] === ']') k++
      while (k < s.length && s[k] !== ']' && !/[\s/]/.test(s[k])) {
        const e = s[k] === '[' && s[k + 1] === ':' ? s.indexOf(':]', k + 2) : -1
        k = e > 0 ? e + 2 : k + (s[k] === '\\' ? 2 : 1)
      }
      if (s[k] === ']') {
        const body = s.slice(i, k + 1)
        word.plain = false
        // a plain class matches as written; one with a named class, an escape or a leading `]`, as any one character
        word.tokens.push(glob(/^\[[!^]?\]|\[:|\\/.test(body) ? '?' : body))
        i = k + 1
        continue
      }
    }
    if (c === '{') {
      const end = balanced(s, i, '{', '}')
      const body = end > 0 ? s.slice(i + 1, end - 1) : ''
      const options = end > 0 && !/\s/.test(body) ? braceOptions(body) : null
      if (options) {
        word.plain = false
        word.tokens.push({ t: 'b', options: options.map(o => braceTokens(o, vars, subs, opts)) })
        i = end
        continue
      }
      // a nested or sequence brace: any names in the folder, or anything when its options hold a slash
      if (end > 0 && !/\s/.test(body) && /,|\.\./.test(body)) {
        word.plain = false
        word.tokens.push(body.includes('/') ? ANY : glob('*'))
        i = end
        continue
      }
    }
    // `~` opening a word, or after the `=` or a `:` of a word like an assignment: the home (`~name` is unmodeled)
    const after = word.tokens.length === 0 || (word.tokens.every(t => t.t === 'l') && /^[^'"]*[=:]$/.test(word.tokens.map(t => t.v).join('')))
    if (c === '~' && after && /^~(?=$|[\s/;&|):])/.test(s.slice(i))) {
      word.plain = false
      word.tokens.push(...(vars.get('HOME') ?? [ANY]))
      i++
      continue
    }
    if (c === '`') {
      i = backquote(i)
      continue
    }
    word.tokens.push(lit(c))
    i++
  }
  endCmd()
  return commands
}

/** A brace option's or a default's tokens: the text read as one word. */
function tokensOf(text, vars, subs, opts) {
  // a default opening with `~` is the home, as the shell expands it there
  const cmds = parseLine(`"${text.replace(/"/g, '').replace(/^~(?=\/|$)/, '$HOME')}"`, vars, subs, opts)
  return cmds[0]?.words[0]?.tokens ?? []
}

/** A brace option's tokens: the option read as one unquoted word (its globs stay globs). */
function braceTokens(text, vars, subs, opts) {
  const cmds = parseLine(text.replace(/[\s;&|<>()]/g, '_'), vars, subs, opts)
  return cmds[0]?.words[0]?.tokens ?? []
}

/** Adjacent literal tokens joined into one. */
function merged(tokens) {
  const out = []
  for (const t of tokens) {
    const last = out[out.length - 1]
    if (t.t === 'l' && last?.t === 'l') out[out.length - 1] = lit(last.v + t.v)
    else out.push(t)
  }
  return out
}

/** A word's brace expansions, each a flat token list; null past `limit` (the caller counts that as reaching anything). */
export function expansions(tokens, limit = 64) {
  let out = [[]]
  for (const t of tokens) {
    if (t.t !== 'b') {
      for (const o of out) o.push(t)
      continue
    }
    const next = []
    for (const o of out) {
      for (const opt of t.options) {
        next.push([...o, ...opt])
        if (next.length > limit) return null
      }
    }
    out = next
  }
  return out
}

/** The literal text of a flat token list, or undefined when any token isn't literal. */
export const literal = tokens => (tokens.every(t => t.t === 'l') ? tokens.map(t => t.v).join('') : undefined)

/** A flat token list split into path segments, each a token list. */
function segmentsOf(tokens) {
  const segs = [[]]
  for (const t of tokens) {
    if (t.t !== 'l') {
      segs[segs.length - 1].push(t)
      continue
    }
    const parts = t.v.split('/')
    parts.forEach((p, k) => {
      if (k > 0) segs.push([])
      if (p) segs[segs.length - 1].push(lit(p))
    })
  }
  return segs
}

const reEscape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A segment's regular expression (whole segment, any letter case); `multi` when it may span several segments. */
function segmentRe(seg) {
  let src = ''
  let multi = false
  for (const t of seg) {
    if (t.t === 'l') src += reEscape(t.v)
    else if (t.t === 'a') {
      src += '.*'
      multi = true
    } else if (t.v === '*') src += '[^/]*'
    else if (t.v === '?') src += '[^/]'
    else src += `[${t.v.slice(1, -1).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`
  }
  // a class JavaScript can't compile throws, and the hook denies the call
  const re = new RegExp(`^${src}$`, 'is')
  const isLit = seg.every(t => t.t === 'l')
  return { re, multi, literal: isLit, text: isLit ? seg.map(t => t.v).join('') : undefined, wild: seg.length > 0 && seg.every(t => t.t !== 'l') }
}

/**
 * A word's possible absolute paths as segment patterns: relative words joined to `cwd` (segments; null when the folder
 * is unknown), `.` and `..` folded where the segment before is literal. A word opening with an expansion may be any
 * absolute path.
 */
export function pathPattern(tokens, cwd) {
  const first = tokens[0]
  const abs = first?.t === 'l' && first.v.startsWith('/')
  const lead = abs ? [] : first?.t === 'a' ? [{ re: /^.*$/s, multi: true, literal: false, wild: true }] : cwd ? cwd.map(c => segmentRe([lit(c)])) : [{ re: /^.*$/s, multi: true, literal: false, wild: true }]
  const out = [...lead]
  for (const seg of segmentsOf(tokens)) {
    if (!seg.length) continue
    const text = literal(seg)
    if (text === '.') continue
    if (text === '..') {
      if (out.length && !out[out.length - 1].multi) out.pop()
      else if (!out.length) continue
      continue
    }
    out.push(segmentRe(seg))
  }
  return out
}

/**
 * Whether a segment pattern could name `root` (a list of literal segments), a path inside it, or (with `ancestor`) a
 * folder above it.
 */
export function couldReach(pattern, root, { ancestor = true } = {}) {
  const go = (i, j) => {
    if (i >= pattern.length) return ancestor || j >= root.length
    if (j >= root.length) return true
    const p = pattern[i]
    if (p.multi) return true
    return p.re.test(root[j]) && go(i + 1, j + 1)
  }
  return go(0, 0)
}

/** Splits an absolute path into its segments. */
export const segments = path => posix.normalize(path).split('/').filter(Boolean)

/** Whether a path text is absolute. */
export const absolute = p => typeof p === 'string' && isAbsolute(p)
