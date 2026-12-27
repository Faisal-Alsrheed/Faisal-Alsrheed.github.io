# Faisal-Alsrheed.github.io

Personal website: https://faisal-alsrheed.github.io/

## How to update

1. Edit `profile.json` and set `"updated"` to the date and `"updated_datetime"` to the actual date and time (ISO 8601 with timezone) of the profile revision.
2. Run `python3 build.py` (Python 3, no packages needed).
3. Commit. GitHub Pages publishes it.

`build.py` writes `index.html`, `llms.txt`, `llms-full.txt` and `sitemap.xml`, so the page,
the AI summary files and the structured data (schema.org `ProfilePage` + `Person`) always agree.
It also writes `index.md` and `robots.txt`. Do not edit any of these files by hand.
CI runs `python3 build.py --check`, which also runs the fixtures in `tests/test_build.py`.

## How AI assistants and crawlers read the site

| File | What it is | Specification |
|---|---|---|
| `llms.txt` | Short guide for language models: H1, blockquote summary, facts under H3, then H2 sections that hold only link lists | [llmstxt.org](https://llmstxt.org/) v2.1 (a proposal, widely adopted; not an IETF or W3C standard) |
| `index.md` | The page as clean Markdown; `index.html` points to it with `<link rel="alternate" type="text/markdown">` and to `llms.txt` with `<link rel="describedby">` | [llmstxt.org](https://llmstxt.org/) |
| `llms-full.txt` | The same full profile as plain text (a common convention; not part of the llms.txt proposal) | none |
| `robots.txt` | Allows everyone (`User-agent: *`), and names the main documented crawlers of each AI vendor (the `CRAWLERS` table in `build.py`, each with its source). It is not every crawler the vendors document: for example `OAI-AdsBot`, `Amzn-SearchBot` and `meta-externalads` are not named, and the `*` group allows them like any other | [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) |
| `sitemap.xml` | Every public URL with its `lastmod` (the `"updated"` date) | [sitemaps.org](https://www.sitemaps.org/protocol.html) |
| JSON-LD in `index.html` | `ProfilePage` with a `Person` as `mainEntity` | [schema.org](https://schema.org/ProfilePage), [Google's ProfilePage guide](https://developers.google.com/search/docs/appearance/structured-data/profile-page) |
| `.nojekyll` | Stops GitHub Pages running Jekyll. With Jekyll, `index.md` would also be built into a page at the address `index.html`, the same address as the real page; without it both files are published as they are. Keep it. | [GitHub Pages docs](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) |

Every run of `build.py` checks its outputs against these formats (`check_outputs`) and fails,
in CI too, if one drifts: for example a plain list under an H2 of `llms.txt`, JSON-LD that does
not parse, a commented-out `<link>` in the head, or a `Disallow` in `robots.txt`. To add a crawler, add its token to `CRAWLERS` with
the vendor's own documentation page.
