---
name: visual-check
description: Screenshot the site at mobile, tablet and desktop sizes with Playwright and review layout, overflow and contrast. Use after any UI change.
---

1. Start the dev server if it isn't running.
2. With Playwright (TypeScript), open every main page at 375x812, 768x1024 and 1440x900.
   Save full-page screenshots to `screenshots/<page>-<width>.png` (add `screenshots/` to .gitignore).
3. Look at each screenshot and check:
   - no horizontal scroll or cut-off text
   - tap targets at least 44px on mobile
   - map controls usable on touch
   - text contrast meets WCAG AA
4. Fail if the browser console shows errors.
5. Report problems as a short list: page, width, problem, suggested fix. Fix only if asked.
