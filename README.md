# ובלכתך בדרך · Uvalechtecha Baderech

The website for the daily parsha vort: https://baderechdaily.com

- New vorts are read from the podcast RSS feed. The site rebuilds itself every 30 minutes.
- Links, names and the feed address are in `site.config.mjs`.
- To build on your own computer: `node build.mjs` (output goes to `dist/`).

## Dedications

Add a line to `dedications.txt` with the date the vort is posted and the text, for example
`2026-12-25: Dedicated l'iluy nishmas Ploni ben Ploni`. It shows with that day's vort on the
home page, in the lists and on the vort's own page. A dedication line in the episode
description on Spotify still works too; the file takes priority.
