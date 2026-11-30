# Releasing

Release notes are written once, in `CHANGELOG.md`. The install page shows them under «Що нового», and
the GitHub Release body is the same section, printed by `npm run notes`.

## Steps

1. **Bump the version** on a branch: `const VERSION` in `src/shadow-reader.js` and `version` in `package.json`
   (the build fails if they differ).
2. **Add the changelog section** at the top of `CHANGELOG.md`: `## X.Y.Z — YYYY-MM-DD` with the release date,
   then short user-facing bullet lines in English. The build fails if the current version has no section.
3. **Build and test:** `npm test`. Commit the rebuilt `dist/` and `docs/` files with the change (CI checks they are up to date).
4. **Merge to `main`.** GitHub Pages redeploys the install page and the script the bookmarklet loads.
5. **Create the release** from `main`, with the changelog section as its body:

   ```bash
   git switch main && git pull
   npm run --silent notes > notes.md && gh release create vX.Y.Z --target main --title "Shadow Reader vX.Y.Z" --notes-file notes.md
   rm notes.md
   ```

   `npm run notes` prints the current version's bullets without the heading, and exits with an error if the
   section is missing or empty. The `&&` stops there, so no release is created with an empty body
   (piping straight into `gh … --notes-file -` would not stop it). Keep `--silent`: without it npm adds its `> shadow-reader@X.Y.Z notes` lines
   to the output. To fix a typo later, fix `CHANGELOG.md` (it's the source) and rerun the command with
   `gh release edit vX.Y.Z --notes-file notes.md` instead of editing the release on GitHub.
6. **Run the smoke test** below once Pages has deployed (Actions → *pages-build-deployment*).

## Smoke-test checklist

Copy it into the release PR or a scratch note and tick it off. Pages caches files for about 10 minutes,
so hard-refresh the install page (the bookmarklet loader adds a timestamp and always gets the fresh script).

- [ ] Install page opens and its header shows `vX.Y.Z` and the release date; «Що нового» lists this version's notes
- [ ] The GitHub Release body matches the `CHANGELOG.md` section
- [ ] An existing loader bookmark (no re-dragging) opens the panel, and the panel shows `Shadow Reader vX.Y.Z`
- [ ] Clicking the bookmark again on the same page reopens the same panel
- [ ] A fresh install works: drag the button from the install page to the bookmarks bar and click it on an article
- [ ] Tampermonkey updates to `vX.Y.Z` (Tampermonkey menu → *Check for userscript updates*); saved words are still in *My words* (`L`)
- [ ] Userscript (🎧 button) and bookmarklet both work on a Fabulang story
- [ ] Userscript (`Alt/⌥ + Shift + L`) and bookmarklet both work on a random article
- [ ] On a strict-CSP site (e.g. github.com) the bookmark shows one «Не вдалося завантажити Shadow Reader…» message pointing to Tampermonkey; the userscript still opens there
