# Faisal-Alsrheed.github.io

Personal website: https://faisal-alsrheed.github.io/

## How to update

1. Edit `profile.json` and set `"updated"` to the date and `"updated_datetime"` to the actual date and time (ISO 8601 with timezone) of the profile revision.
2. Run `python3 build.py` (Python 3, no packages needed).
3. Commit. GitHub Pages publishes it.

`build.py` writes `index.html`, `llms.txt`, `llms-full.txt` and `sitemap.xml`, so the page,
the AI summary files and the structured data (schema.org `ProfilePage` + `Person`) always agree.
Do not edit those four files by hand. CI runs `python3 build.py --check`.
