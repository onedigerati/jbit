$ git show b135f4f~1:README.md > README.md && node --test --test-name-pattern="root README links the live" plugins/jbit/tests/docs.check.mjs   (README restored after)
not ok 1 - the root README links the live field guide and its source, and no longer says to download it
  error: 'root README does not link the live guide'
# pass 0
# fail 1
restored
