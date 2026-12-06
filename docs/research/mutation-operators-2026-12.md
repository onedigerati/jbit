# Mutation operators for hand-planted, fail-first checks (2026-12)

Research for the "fail-first" rule: a test of risky logic counts only once it has failed on a planted
defect, plus a short hand-done mutation pass per check. All sources read 2026-12-06 over the web
(WebSearch/WebFetch). Two primary PDFs could not be text-extracted here (Google TSE 2021 PDF,
Zhang et al. ICSE 2010); the Google paper was read in full through its ar5iv HTML copy, Zhang
et al. only through abstracts and citing papers. No page read contained instructions aimed at an
agent; the blog post holds reader-directed advice (install commands, "read what changed, run the
check, then sync"), reported here as data, not followed.

## 1. Which operators best expose weak tests

**Answer.** Every source converges on the same small core: relational/boundary change, negated
condition, logical connector swap, arithmetic swap, statement/call removal, and return-value
replacement.
- Offutt et al. (TOSEM 1996) found five operators (ABS, AOR, LCR, ROR, UOI) "sufficient": tests
  that kill them score ~0.99 against the full Mothra set. Later work (ICSE 2014, Yao et al.) found
  ABS and half of UOI produce mostly equivalent mutants. Just et al. found only 3 of 7 ROR variants
  are needed (the non-redundant ones are e.g. `<` -> `<=`, `<` -> `!=`, `<` -> `false`).
- Google (Petrović et al., TSE 2021) runs AOR, LCR, ROR, UOI and SBR (statement block removal)
  in code review. Developer-rated productivity: ROR highest at 84.1%, UOI lowest at 74.5%, AOR
  "noticeably less productive"; ROR, LCR and SBR are similar. SBR is 68% of generated mutants and
  points straight at "no test checks this effect".
- PIT's DEFAULTS group: conditionals boundary, negate conditionals, math, increments, invert
  negatives, void-call removal, and return replacement (empty/true/false/null/0). PIT says
  operators that produce many equivalent mutants are kept out of defaults.
- Stryker adds what matters for JS/TS and parsing: equality (boundary and negation), logical,
  conditional forced true/false, block statement emptied, arithmetic, string literal emptied,
  regex (`^abc` -> `abc`, `\d` -> `\D`), method swap (`startsWith` -> `endsWith`), optional chaining.
- Mutants are a fair stand-in for real faults: 73% of 357 real Java faults were coupled to
  mutants (Just et al., FSE 2014); 17% were not coupled to any mutant, so mutation is a floor.

**First to hand-plant, by domain:**
- Money: boundary (`<`/`<=` on limits, balance >= 0), arithmetic swap (`+`/`-`, `*`/`/`), rounding
  or unit change (round -> floor, cents vs units), removed guard (e.g. integer or sign check).
- Dates: off-by-one (`+1` day, inclusive/exclusive end), boundary at month/year/DST edges,
  timezone or field swap.
- Parsing: removed validation statement, regex anchor/class change, empty-string/edge return,
  negated condition on an error branch.
- Permissions: negated condition, `&&` -> `||`, removed check call, `return true` (allow-all).
- State machines: wrong target state, removed guard, silent no-op instead of a refusal/throw.

**Sources:** Offutt et al. 1996 GMU draft https://cs.gmu.edu/media/techreports/ISSE-TR-94-00.pdf
and search summaries of the TOSEM paper and critiques (2026-12-06); Petrović, Ivanković, Fraser,
Just, "Practical Mutation Testing at Scale", https://ar5iv.labs.arxiv.org/html/2102.11378
(2026-12-06); PIT mutators https://pitest.org/quickstart/mutators/ (2026-12-06); Stryker
mutators https://stryker-mutator.io/docs/mutation-testing-elements/supported-mutators/
(2026-12-06); Just et al. FSE 2014 via search of
https://people.cs.umass.edu/~rjust/publ/mutants_real_faults_fse_2014.pdf (2026-12-06).
**Confidence:** high for the operator core; medium for the per-domain picks (my mapping, not a source).

## 2. How many mutants per check

**Answer.** No source sets a per-check number for hand-planting; the evidence supports "few,
spread out, chosen fairly" over "many".
- Google caps at one mutant per covered changed line and at most 7 x files per review. Median
  mutants per change fell 820 -> 77 (one per line) -> 7 (plus arid-node suppression), and the
  authors call one-per-line plus suppression the core of making it feasible. About 82% of rated
  survivors were judged productive (80% -> 89% after refining suppression).
- Wong and Mathur (as cited): a random 10% of mutants loses little accuracy. Zhang et al.
  (ICSE 2010): operator-based selection is not superior to random selection at equal counts;
  ICSE 2016 work (Gopinath et al.) found operator selection seldom beats random sampling.
- So diversity matters more than volume: one defect per distinct decision (each comparison,
  guard, arithmetic step, return) beats several on the same line.

**Sources:** ar5iv Google paper above (2026-12-06); search results citing Wong & Mathur and
Zhang et al. ICSE 2010 (https://bibtex.github.io/ICSE-2010-ZhangHHXM.html), and
https://cefns.nau.edu/~adg326/icse16.pdf (summary only) (2026-12-06).
**Confidence:** medium (sampling studies measure suite-level scores, not a 3-5 hand sample).

## 3. Equivalent vs unproductive mutants, and reporting a survivor

**Answer.**
- Equivalent: behaves identically to the original for every input (undecidable in general).
  Example from Google: `size() == 0` -> `size() <= 0`. Schuler & Zeller: 45% of a random sample of
  140 *surviving* mutants were equivalent, and judging each took ~15 minutes.
- Unproductive (Google): a mutant that is detectable or trivially equivalent but where writing a
  test would not improve the suite: logging, timeouts/sleeps, capacity hints
  (`new ArrayList(64)` -> `16`). Google suppresses these "arid" nodes up front rather than asking
  developers to argue them away later.
- Telling them apart from a real survivor: try to write the input that would distinguish the
  mutant. If one exists and the behaviour matters to the spec, it is a real survivor (a test gap).
  If no input can distinguish it, it is equivalent. If one exists but nobody depends on it, it is
  unproductive. Plant on arid code and you waste the pass.
- Reporting: Google shows each survivor inline at the mutated line with the diff and two
  verdicts, "Please fix" (add a test) or "Not useful". The reporter of issue #26 reported each
  survivor with the exact edit, the input that exposes it, and the proposed fix.

**Sources:** ar5iv Google paper (2026-12-06); Schuler & Zeller, ICST 2010 / STVR 2013,
https://www.st.cs.uni-saarland.de/publications/details/schuler-stvrbis-2013 (abstract via search,
2026-12-06); Papadakis et al. TCE ICSE 2015 (search summary; PDF fetch failed on TLS, 2026-12-06).
**Confidence:** high for definitions and Google's reporting; medium for the 45%/15-minute figures
(abstract-level reading).

## 4. Lessons from the outside test of an agent skill (7 of 92 survived)

**Answer.** The test planted 92 single-edit mutants (11 kinds: `===`/`!==`, `<`/`<=`, status
swaps, field swaps, deleted guards) into a 24-line order workflow; the property checker caught 85,
six example unit tests caught 74. The 7 survivors:
- 2: the deleted whole-number guard on `pay` survived because the tried values were `[0..4]`;
  no negative or fraction, yet the run still called itself "exhaustive".
- 1: a part payment set status to "cancelled"; the postcondition checked only the amount.
  Whole-result unit tests caught it.
- 4: a silent no-op return was accepted as a refusal, since the checker could not tell a throw
  from an unchanged state.
After fixes (negative/fractional inputs, an integer precondition, a status postcondition) the
maintainer reports 92/92 (release 0.1.5, commit 5919c29).

**Lessons for hand-planted checks:** (a) the input set is part of the test; a removed-guard
mutant survives whenever no awkward value (0, negative, fraction, limit, empty) is tried;
(b) assert every field a step can change, or compare the whole result; (c) refusals must be
asserted by kind (throws vs returns unchanged); (d) property and example tests catch different
defects, so keep both; (e) a "pass" label must name its bounds; (f) review evidence like code.

**Sources:** https://plainreckoner.com/blog/100x-engineer-skill-formal-verification-test/
(2026-12-06); https://github.com/DeadInternetStudios/100x-engineer-skill/issues/26 (2026-12-06).
**Confidence:** high (both read directly; numbers agree across the two).

## What it changes in the plan

- **Operators the verify skill names (plant from this list, in this order):** (1) boundary /
  relational change (`<`<->`<=`, `==`<->`!=`); (2) negated condition or `&&`<->`||`;
  (3) removed guard, check call, or statement; (4) return-value replacement (`true`/`false`,
  empty, 0, unchanged input / silent no-op instead of throw); (5) arithmetic or off-by-one
  (`+`<->`-`, `±1`, inclusive<->exclusive); (6) domain swap: wrong state, wrong field, wrong unit
  or rounding, regex anchor. Skip logging, timing, and capacity hints (unproductive).
- **How many:** 3 to 5 defects per risky check, each on a different decision (one per line, as
  Google does), covering at least three different operators from the list, always including one
  removed guard and one boundary. The fail-first gate itself needs one planted defect that the
  test is shown to catch (fails, then passes when reverted).
- **Before planting a removed-guard defect,** confirm the test inputs include the value the guard
  exists for (negative, fraction, zero, limit, empty); otherwise it will survive for that reason alone.
- **Record each defect as one row:** file:line, operator, the exact edit, result
  (`killed` by <test name> / `survived`), and for a survivor one verdict: `gap` (with the
  input that exposes it and the test added or the stage's open question), `equivalent` (with
  the one-line reason no input can tell it apart), or `unproductive` (why no caller depends
  on it). A `gap` survivor fails the check until a test kills it; `equivalent` and
  `unproductive` need the reason and the verifier's agreement, since a survivor waved off without a
  reason is how weak tests pass.
- **Revert every defect** and rerun the suite green, with the output saved in the stage's evidence.
