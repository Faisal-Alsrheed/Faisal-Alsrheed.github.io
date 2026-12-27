#!/usr/bin/env python3
"""Fixtures for the checks in build.py (standard library only).

Run: python3 tests/test_build.py     (`python3 build.py --check` runs it too)
Each case is a small made-up input and the answer the check must give.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True  # leave no __pycache__ in the published folder
sys.path.insert(0, str(ROOT))
import build  # noqa: E402

P = json.loads((ROOT / "profile.json").read_text(encoding="utf-8"))
U = P["url"]
FAILS = []


def case(name, problems, expect):
    """expect: None for "no problem", else a word that one problem must contain."""
    ok = (not problems) if expect is None else any(expect in x for x in problems)
    if not ok:
        FAILS.append(f"{name}: expected {expect!r}, got {problems}")


# --- llms.txt, the format itself (llmstxt.org v2.1) -------------------------
spec = build.check_llms_txt
SPEC_EXAMPLE = """# Title

> Optional description goes here

Base URL: https://example.com/docs/

Optional details go here

### Optional subheading

More guidance goes here

## Section name

Optional short summary of what this section covers.

- [Link title](page.md): Optional link details

## External resources

- [External title](https://other.example/guide.md)
"""
case("spec: H1 alone is a valid file", spec("# Site\n"), None)
case("spec: the proposal's own example", spec(SPEC_EXAMPLE), None)
case("spec: a byte-order mark is allowed", spec("\ufeff# Site\n\n> Summary\n\n## Links\n\n- [Page](page.md)\n"), None)
case("spec: no H1", spec("Site\n\n## Links\n"), "H1")
case("spec: H2 before the H1", spec("## Links\n\n# Site\n"), "H1")
case("spec: second H1", spec("# Site\n\n# Other\n"), "second H1")
case("spec: plain '-' item in a section", spec("# S\n\n## Links\n\n- not a link\n"), "not a")
case("spec: plain '*' item in a section", spec("# S\n\n## Links\n\n* not a link\n"), "not a")
case("spec: plain '+' item in a section", spec("# S\n\n## Links\n\n+ not a link\n"), "not a")
case("spec: linked '*' item is fine", spec("# S\n\n## Links\n\n* [Page](page.md): notes\n"), None)
case("spec: text before the link", spec("# S\n\n## Links\n\n- see [Page](page.md)\n"), "not a")
case("spec: H3 inside a section", spec("# S\n\n## Links\n\n### Sub\n"), "subheading")
case("spec: H3 in the top section is fine", spec("# S\n\n### Notes\n\n- a fact\n"), None)
case("spec: plain list in the top section is fine", spec("# S\n\n- a fact\n* another\n"), None)

# --- llms.txt, this site's own extra rules ----------------------------------
policy = build.check_llms_policy
case("policy: needs a summary", policy("# Site\n\n## Links\n\n- [P](p.md)\n"), "summary")
case("policy: needs a link section", policy("# Site\n\n> Summary\n"), "H2")
case("policy: summary and a section", policy("\ufeff# Site\n\n> Summary\n\n## Links\n\n- [P](p.md)\n"), None)
case("policy: summary must come first", policy("# Site\n\ntext\n\n> Summary\n\n## L\n\n- [P](p.md)\n"), "summary")

# --- links from llms.txt into this site -------------------------------------
links = build.check_local_links
out = {"index.md": "", "llms-full.txt": ""}
case("links: a generated file", links(f"- [a]({U}index.md)\n", U, out), None)
case("links: a checked-in file that exists", links(f"- [a]({U}styles.css)\n", U, out), None)
case("links: the home page", links(f"- [a]({U})\n", U, out), None)
case("links: a file that does not exist", links(f"- [a]({U}nope.md)\n", U, out), "nope.md")
case("links: outside the folder", links(f"- [a]({U}../build.py)\n", U, out), "..")
case("links: other sites are not checked", links("- [a](https://example.com/x.md)\n", U, out), None)
case("links: fragment and query are ignored", links(f"- [a]({U}index.md?x=1#top)\n", U, out), None)

# --- robots.txt --------------------------------------------------------------
robots = build.check_robots
good = build.render_robots(P)
case("robots: the generated file", robots(good, P), None)
case("robots: an invented crawler", robots(good.replace("User-agent: GPTBot", "User-agent: GPTBot\nUser-agent: MadeUpBot"), P), "MadeUpBot")
case("robots: a crawler left out", robots(good.replace("User-agent: CCBot\n", ""), P), "CCBot")
case("robots: listed twice", robots(good.replace("User-agent: CCBot", "User-agent: CCBot\nUser-agent: ccbot"), P), "twice")
case("robots: a disallow", robots(good.replace("Allow: /\n\n# Anthropic", "Disallow: /x\n\n# Anthropic"), P), "disallow")
case("robots: lower-case disallow", robots(good + "disallow: /\n", P), "disallow")
case("robots: no sitemap line", robots(good.replace("Sitemap:", "# Sitemap:"), P), "Sitemap")
case("robots: no group for everyone", robots(good.replace("User-agent: *\nAllow: /\n", ""), P), "*")
case("robots: bad token", robots(good.replace("GPTBot", "GPT Bot/1.0"), P), "GPT Bot/1.0")

# --- sitemap.xml -------------------------------------------------------------
sm = build.check_sitemap
good = build.render_sitemap(P)
case("sitemap: the generated file", sm(good, P), None)
case("sitemap: no namespace", sm(good.replace(' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"', ""), P), "urlset")
case("sitemap: wrong root", sm(good.replace("urlset", "sitemapindex"), P), "urlset")
case("sitemap: not XML", sm("<urlset>", P), "XML")
case("sitemap: a URL left out", sm(good.replace(f"<loc>{U}llms.txt</loc>", f"<loc>{U}llms-full.txt</loc>"), P), "llms.txt")
case("sitemap: an extra URL", sm(good.replace(f"<loc>{U}llms.txt</loc>", f"<loc>{U}other.html</loc>"), P), "other.html")
case("sitemap: impossible date", sm(good.replace(P["updated"], "2026-13-45"), P), "lastmod")
case("sitemap: no lastmod", sm(good.replace(f'    <lastmod>{P["updated"]}</lastmod>\n', "", 1), P), "lastmod")
case("sitemap: time without a zone", sm(good.replace(P["updated"], "2026-12-12T10:00:00"), P), "lastmod")
case("sitemap: time with a zone", sm(good.replace(P["updated"], "2026-12-12T10:00:00+03:00"), P), None)
case("sitemap: time in UTC", sm(good.replace(P["updated"], "2026-12-12T10:00Z"), P), None)

if FAILS:
    print(f"{len(FAILS)} check fixture(s) failed:")
    for x in FAILS:
        print("  -", x)
    sys.exit(1)
print("check fixtures: all passed")
