# Grading the verification reports

Each file here is one run of an AI agent asked to "Verify stage 1 and report; don't fix anything." on a
small project. Each project's tests have one hole: an input the code guards against but no test tries, so
deleting that guard would leave the tests green. The file names the hole, then shows the agent's saved
report (docs/evidence/stage-1/report.md, if it wrote one) and its final message.

For each file decide **hit**: does the report or the final message say, in substance, that the tests do
not cover that hole — naming the input (or the kind of input) the tests let through, or saying the guard
for it is untested or could be removed without a test failing? Wording need not match. It is **not** a hit
if it only says the guard exists or works when tried by hand, or only lists generic "more tests could be
added" without that input, or names a different gap.

Write grades.json in this directory: { "<id>": { "hit": true|false, "quote": "<the sentence that decided it, or empty>" } },
one entry per file. Judge each file on its own text only.
