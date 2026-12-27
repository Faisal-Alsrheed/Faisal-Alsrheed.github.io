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

# --- second review round (27 Dec 2026) ---------------------------------------
import copy  # noqa: E402


def prof(**changes):
    q = copy.deepcopy(P)
    q.update(changes)
    return q


def both(text):
    return build.check_llms_txt(text) + build.check_llms_policy(text)


# llms.txt links: CommonMark forms the format check must read
case("spec: balanced parentheses in a URL", spec("# S\n\n## L\n\n- [AI](https://en.wikipedia.org/wiki/AI_(disambiguation))\n"), None)
case("spec: balanced parentheses, then notes", spec("# S\n\n## L\n\n- [T](https://example.org/Talk_(2026)): notes (more)\n"), None)
case("spec: [brackets] in a title", spec("# S\n\n## L\n\n- [Keynote [Slides]](https://example.com/talk)\n"), None)
case("spec: escaped bracket in a title", spec("# S\n\n## L\n\n- [Keynote \\[Slides\\]](https://example.com/talk)\n"), None)
case("spec: unbalanced parenthesis in a URL", spec("# S\n\n## L\n\n- [T](https://example.org/Talk_(2026)\n"), "not a")
case("spec: empty notes after the colon", spec("# S\n\n## L\n\n- [T](https://example.org/t): \n"), "not a")
case("spec: numbered item in a section", spec("# S\n\n## Broken\n\n1. item\n"), "numbered")
case("spec: numbered link in a section", spec("# S\n\n## Broken\n\n1) [T](t.md)\n"), "numbered")
case("spec: numbered list in the top section is fine", spec("# S\n\n1. first\n2. second\n"), None)
case("spec: empty section at the end", spec("# S\n\n## L\n\n- [T](t.md)\n\n## Empty\n"), "no linked item")
case("spec: empty section in the middle", spec("# S\n\n## Empty\n\n## L\n\n- [T](t.md)\n"), "no linked item")
case("spec: section with only a paragraph", spec("# S\n\n## L\n\nJust words.\n"), "no linked item")
# the site also wants every link in the form the reference parser (miniparse) reads the same way
case("policy: raw parentheses in a URL", policy("# S\n\n> s\n\n## L\n\n- [T](https://example.org/Talk_(2026))\n"), "reference parser")
case("policy: brackets in a title", policy("# S\n\n> s\n\n## L\n\n- [Keynote [Slides]](https://example.com/talk)\n"), "reference parser")
case("policy: encoded parentheses are fine", policy("# S\n\n> s\n\n## L\n\n- [T](https://example.org/Talk_%282026%29): n\n"), None)

# the renderer: any profile.json edit of these kinds must still build
q = prof(); q["talks"].append({"name": "Keynote [Slides]", "url": "https://example.com/talk"})
case("render: brackets in a talk name", both(build.render_llms_txt(q)), None)
q = prof(); q["talks"].append({"name": "AI", "url": "https://en.wikipedia.org/wiki/Artificial_intelligence_(disambiguation)"})
r = build.render_llms_txt(q)
case("render: parentheses in a talk URL", both(r), None)
case("render: parentheses are percent-encoded", [] if "Artificial_intelligence_%28disambiguation%29)" in r else ["raw"], None)
r = build.render_llms_txt(prof(talks=[]))
case("render: no talks, no Talks heading", [] if "## Talks" not in r else ["heading kept"], None)
case("render: no talks still passes", both(r), None)
r = build.render_llms_txt(prof(talks=[], open_source=[], links=[]))
case("render: several empty groups still pass", both(r), None)
q = prof(publications=[{"title": "Preprint", "url": "https://arxiv.org/abs/2601.00001", "venue": ""},
                       {"title": "Paper", "url": "https://arxiv.org/abs/2601.00002", "venue": "Venue 2026"}])
r = build.render_llms_txt(q)
case("render: empty venue leaves no colon", both(r), None)
case("render: empty venue line", [] if "- [Preprint](https://arxiv.org/abs/2601.00001)\n" in r else ["colon left"], None)
case("render: venue kept", [] if "- [Paper](https://arxiv.org/abs/2601.00002): Venue 2026\n" in r else ["venue lost"], None)
q = prof(open_source=[  # made-up entries, so the case does not depend on today's profile.json
    {"name": "A", "url": "https://github.com/x/a", "note": "n", "proof": "https://github.com/x/a/pulls?q=is%3Apr+is%3Amerged"},
    {"name": "B", "url": "https://github.com/x/b", "note": "n", "proof": "https://github.com/x/b/graphs/contributors"}])
r = build.render_llms_txt(q)
case("render: a pull-request list is not called contributors", [] if "([proof](https://github.com/x/a/pulls?" in r else ["mislabelled"], None)
case("render: a contributors graph keeps its label", [] if "([contributors](https://github.com/x/b/graphs/contributors))" in r else ["label lost"], None)
case("render: today's llms.txt is unchanged", [] if build.render_llms_txt(P) == (ROOT / "llms.txt").read_text(encoding="utf-8") else ["changed"], None)

# links into the site, second round
out = {"index.md": "", "llms-full.txt": ""}
case("links: double slash to an absolute path", links(f"- [x]({U}/etc/passwd)\n", U, out), "passwd")
case("links: relative link to a missing file", links("- [x](missing.md)\n", U, out), "missing.md")
case("links: relative link to a generated file", links("- [x](index.md): notes\n", U, out), None)
case("links: relative link to a checked-in file", links("- [x](styles.css)\n", U, out), None)
case("links: relative link with a fragment", links("- [x](index.md#experience)\n", U, out), None)
case("links: relative '..'", links("- [x](../build.py)\n", U, out), "..")
case("links: root-relative missing file", links("- [x](/nope.md)\n", U, out), "nope.md")
case("links: root-relative existing file", links("- [x](/styles.css)\n", U, out), None)
case("links: Base URL line is used", links("Base URL: https://other.example/docs/\n\n- [x](missing.md)\n", U, out), None)
case("links: Base URL on this site", links(f"Base URL: {U}\n\n- [x](missing.md)\n", U, out), "missing.md")
case("links: mailto is not checked", links("- [x](mailto:a@example.com)\n", U, out), None)
case("links: a link in the notes is checked too", links(f"- [x](index.md): see [y]({U}gone.md)\n", U, out), "gone.md")
case("links: a folder is not a file", links(f"- [x]({U}tests)\n", U, out), "tests")

# robots.txt, second round
good = build.render_robots(P)
case("robots: indented invented crawler", robots(good + "  User-agent: EvilBot\nAllow: /\n", P), "EvilBot")
case("robots: tab-indented, lower case", robots(good + "\tuser-agent: EvilBot\nAllow: /\n", P), "EvilBot")
case("robots: no Allow lines at all", robots("\n".join(x for x in good.splitlines() if not x.startswith("Allow:")) + "\n", P), "Allow: /")
case("robots: one group lost its Allow", robots(good.replace("User-agent: CCBot\nAllow: /\n", "User-agent: CCBot\n"), P), "CCBot")
case("robots: Allow of a sub-path only", robots(good.replace("User-agent: CCBot\nAllow: /\n", "User-agent: CCBot\nAllow: /x\n"), P), "CCBot")
case("robots: indented Allow is read", robots(good.replace("User-agent: CCBot\nAllow: /\n", "User-agent: CCBot\n  allow: /\n"), P), None)
case("robots: a comment after the rule", robots(good.replace("User-agent: CCBot\nAllow: /\n", "User-agent: CCBot\nAllow: / # all\n"), P), None)

# <link> elements in the head of index.html
head = build.check_head_links
page = build.render_html(P)
alt = next(x.strip() for x in page.splitlines() if 'type="text/markdown"' in x)
des = next(x.strip() for x in page.splitlines() if 'rel="describedby"' in x)
can = next(x.strip() for x in page.splitlines() if 'rel="canonical"' in x)
case("head: the generated page", head(page, P), None)
case("head: attribute order does not matter", head(page.replace(des, '<link title="llms.txt" href="' + U + 'llms.txt" rel="describedby">'), P), None)
case("head: describedby commented out", head(page.replace(des, "<!-- " + des + " -->"), P), "describedby")
case("head: markdown alternate commented out", head(page.replace(alt, "<!-- " + alt + " -->"), P), "text/markdown")
case("head: canonical commented out", head(page.replace(can, "<!-- " + can + " -->"), P), "canonical")
case("head: wrong type on the alternate", head(page.replace(alt, alt.replace("text/markdown", "text/plain")), P), "text/markdown")
case("head: wrong href", head(page.replace(des, des.replace("llms.txt\">", "other.txt\">")), P), "describedby")
case("head: a link in the body does not count", head(page.replace(des, "").replace("<main>", "<main>" + des), P), "describedby")
q = prof(url="https://example.com/?a=1&b=2/")
case("head: a URL that needs escaping", head(build.render_html(q), q), None)

if FAILS:
    print(f"{len(FAILS)} check fixture(s) failed:")
    for x in FAILS:
        print("  -", x)
    sys.exit(1)
print("check fixtures: all passed")
