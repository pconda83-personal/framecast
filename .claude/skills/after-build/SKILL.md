---
name: after-build
description: After every Framecast build (each Beta tag's Release run), review what changed since the previous tag for clean, readable, organised code, and check the tests cover it; add the missing tests. Use after each build, or when the owner asks for the after-build check.
---

The owner wants this after every build: the code clean, easy to read and organised, and the tests
covering more each time. Run it once the Release build for a tag has finished (pass or fail).

1. **What changed.** The range is the previous Beta tag to this one:
   `git describe --tags --abbrev=0 <tag>^` gives the previous tag; the range is `<previous>..<tag>`.
2. **Code review.** Invoke the `code-review` skill at `high` on that range. Then check the changed
   code against `CONTRIBUTING.md` (short, plainly commented, one job per function, names that say
   what they are). Fix the real problems; list the rest for the owner.
3. **Test coverage.** Run the unit and page tests with coverage:
   `node --test --experimental-test-coverage --test-timeout=300000 --test-force-exit $(ls tests/*.test.js | grep -v -e e2e -e leftover-window)`
   - For each file changed in the range, note its line and branch coverage from the table.
   - Every new feature, button, log line or error path in the range needs a test that would fail
     without it. Write the missing ones (in the matching `tests/*.test.js`), keeping each test short
     and named for what the user sees.
   - Never weaken a test to make it pass. A flaky test gets a real wait (for the thing it checks),
     not a longer sleep.
4. **Prove it.** `npm run lint` and the full test run must pass.
5. **Report** to the owner in a few lines: what the review found and fixed, coverage before → after
   for the changed files, tests added, anything left for them to decide. Commit the fixes; push only
   with the owner's OK (pushing asks for their GitHub sign-in).
