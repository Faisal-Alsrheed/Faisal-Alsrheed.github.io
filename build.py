#!/usr/bin/env python3
"""Build the site from profile.json (standard library only).

To update the website: edit profile.json, set "updated" to today's date,
then run `python3 build.py` and commit. It writes index.html, llms.txt,
llms-full.txt and sitemap.xml, so the page, the AI summary files and the
structured data never disagree. `python3 build.py --check` fails if the
committed files are out of date (used by CI).

It also writes index.md (the Markdown version of the page) and robots.txt,
and checks every output against the specification it follows (see
check_outputs) on each run, so CI fails on a file that drifts from them.
"""
import html
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MARKDOWN_PAGE = "index.md"  # llmstxt.org: the Markdown version of "/" is /index.md or /index.html.md

# Crawlers named in robots.txt. Every token is copied from the vendor's own
# crawler documentation (the URL beside it); none comes from a third-party list.
# All are allowed: the owner wants AI assistants and search engines to read the site.
CRAWLERS = [
    ("OpenAI", "https://platform.openai.com/docs/bots",
     ["GPTBot", "OAI-SearchBot", "ChatGPT-User"]),
    ("Anthropic", "https://support.claude.com/en/articles/8896518",
     ["ClaudeBot", "Claude-SearchBot", "Claude-User"]),
    ("Google", "https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers",
     ["Googlebot", "Google-Extended"]),
    ("Microsoft Bing", "https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0",
     ["bingbot"]),
    ("Apple", "https://support.apple.com/en-us/119829",
     ["Applebot", "Applebot-Extended"]),
    ("Perplexity", "https://docs.perplexity.ai/guides/bots",
     ["PerplexityBot", "Perplexity-User"]),
    ("Meta", "https://developers.facebook.com/docs/sharing/webmasters/web-crawlers",
     ["meta-externalagent", "meta-webindexer", "meta-externalfetcher"]),
    ("Amazon", "https://developer.amazon.com/amazonbot",
     ["Amazonbot", "Amzn-User"]),
    ("Mistral", "https://docs.mistral.ai/robots",
     ["MistralAI-User", "MistralAI-Index", "MistralAI-Training"]),
    ("DuckDuckGo", "https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot",
     ["DuckAssistBot"]),
    ("Common Crawl", "https://commoncrawl.org/ccbot",
     ["CCBot"]),
]
SHOWN_POINTS = 4  # points per role shown before "more"


def esc(s):
    return html.escape(s, quote=True)


def json_ld(p):
    cur, past = p["experience"][0], p["experience"][1:]

    def org(e):
        o = {"@type": "Organization", "name": e["org"]}
        if e.get("org_url"):
            o["url"] = e["org_url"]
        return o

    def role(e):
        r = {"@type": "OrganizationRole", "roleName": e["title"], "alumniOf": org(e)}
        r.update({k: e[k] for k in ("start", "end") if k in e})
        if "start" in r: r["startDate"] = r.pop("start")
        if "end" in r: r["endDate"] = r.pop("end")
        return r

    current = {"@type": "EmployeeRole", "roleName": cur["title"], "worksFor": org(cur)}
    if cur.get("start"):
        current["startDate"] = cur["start"]
    person = {
        "@type": "Person",
        "@id": p["url"] + "#person",
        "name": p["name"],
        "givenName": p["first_name"],
        "familyName": p["last_name"],
        "alternateName": p["name_ar"],
        "url": p["url"],
        "jobTitle": cur["title"],
        "description": p["summary"],
        "worksFor": [org(cur), current],
        "hasOccupation": {"@type": "Occupation", "name": cur["title"],
                          "occupationLocation": {"@type": "City", "name": p["location"]}},
        "homeLocation": {"@type": "Place", "name": p["location"]},
        "nationality": {"@type": "Country", "name": "Saudi Arabia"},
        "alumniOf": [dict({"@type": "CollegeOrUniversity"}, **a) for a in p["education"]["alumni"]]
                    + [role(e) for e in past],
        "hasCredential": [
            {"@type": "EducationalOccupationalCredential", "credentialCategory": "degree", "name": d}
            for d in p["education"]["degrees"]
        ],
        "knowsAbout": p["knows_about"],
        "sameAs": [l["url"] for l in p["links"]],
    }
    page = {
        "@context": "https://schema.org",
        "@type": "ProfilePage",
        "@id": p["url"],
        "url": p["url"],
        "name": f'{p["name"]} — {p["headline"]}',
        "inLanguage": "en",
        "dateModified": p["updated"],
        "mainEntity": person,
    }
    return json.dumps(page, ensure_ascii=False, indent=2).replace("</", "<\\/")


def render_html(p):
    title = f'{p["name"]} — {p["headline"]}'
    desc = p["summary"]
    stats = "\n".join(
        f'        <li><b>{esc(s["value"])}</b><span>{esc(s["label"])}</span></li>' for s in p["stats"]
    )
    roles = []
    for e in p["experience"]:
        pts = e["points"]
        shown = "".join(f"<li>{esc(x)}</li>" for x in pts[:SHOWN_POINTS])
        more = ""
        if len(pts) > SHOWN_POINTS:
            rest = "".join(f"<li>{esc(x)}</li>" for x in pts[SHOWN_POINTS:])
            more = f'<details><summary>{len(pts) - SHOWN_POINTS} more</summary><ul>{rest}</ul></details>'
        org = f'<a href="{esc(e["org_url"])}">{esc(e["org"])}</a>' if e.get("org_url") else esc(e["org"])
        about = f'<p class="muted">{esc(e["about"])}</p>' if e.get("about") else ""
        dates = f'<span class="dates">{esc(e["dates"])}</span>' if e.get("dates") else ""
        roles.append(
            f'      <article class="role">\n'
            f'        <header><h3>{esc(e["title"])}</h3><p class="org">{org}{dates}</p></header>\n'
            f'        <ul>{shown}</ul>{more}{about}\n'
            f'      </article>'
        )
    oss = "\n".join(
        f'        <li><a href="{esc(o["url"])}">{esc(o["name"])}</a> — <a href="{esc(o["proof"])}">{esc(o["note"])}</a></li>'
        for o in p["open_source"]
    )
    k = p["kaggle"]
    talks = "\n".join(f'        <li><a href="{esc(t["url"])}">{esc(t["name"])}</a></li>' for t in p["talks"])
    degrees = "\n".join(f"        <li>{esc(d)}</li>" for d in p["education"]["degrees"])
    links = "\n".join(f'      <a class="btn" href="{esc(l["url"])}" rel="me">{esc(l["name"])}</a>' for l in p["links"])
    nav = "".join(
        f'<a href="#{a}">{b}</a>' for a, b in
        [("experience", "Experience"), ("open-source", "Open source"), ("kaggle", "Kaggle"),
         ("talks", "Talks"), ("education", "Education"), ("connect", "Connect")]
    )
    return f"""<!DOCTYPE html>
<!-- Generated by build.py from profile.json. Edit profile.json, not this file. -->
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}">
  <meta name="author" content="{esc(p["name"])}">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#05070d">
  <link rel="canonical" href="{esc(p["url"])}">
  <link rel="alternate" type="text/markdown" title="Markdown version of this page" href="{esc(p["url"])}{MARKDOWN_PAGE}">
  <link rel="describedby" title="llms.txt" href="{esc(p["url"])}llms.txt">
  <meta property="og:type" content="profile">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{esc(p["url"])}">
  <meta property="profile:first_name" content="{esc(p["first_name"])}">
  <meta property="profile:last_name" content="{esc(p["last_name"])}">
  <meta property="og:site_name" content="{esc(p["name"])}">
  <meta property="og:locale" content="en_US">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(desc)}">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 32 32%27%3E%3Crect width=%2732%27 height=%2732%27 rx=%277%27 fill=%27%2305070d%27/%3E%3Ccircle cx=%2716%27 cy=%2716%27 r=%276%27 fill=%27%235ee7ff%27/%3E%3C/svg%3E">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="styles.css">
  <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
  <noscript><link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet"></noscript>
  <script type="application/ld+json">
{json_ld(p)}
  </script>
</head>
<body>
  <div class="bg" aria-hidden="true"></div>
  <nav class="top" aria-label="Sections">{nav}</nav>
  <main>
    <section class="hero" id="about">
      <p class="status"><span class="dot"></span>online · {esc(p["location"])}</p>
      <p class="kicker">// agentic AI · LLMs · multi-agent systems<span class="caret" aria-hidden="true"></span></p>
      <h1>{esc(p["name"])}</h1>
      <p class="ar" lang="ar" dir="rtl">{esc(p["name_ar"])}</p>
      <p class="headline">{esc(p["headline"])}</p>
      <p class="tagline">{esc(p["tagline"])}</p>
      <p class="summary">{esc(p["summary"])}</p>
      <ul class="stats">
{stats}
      </ul>
      <div class="links">
{links}
      </div>
    </section>

    <section id="experience">
      <h2><span aria-hidden="true">01</span> Experience</h2>
{chr(10).join(roles)}
    </section>

    <section id="open-source">
      <h2><span aria-hidden="true">02</span> Open source</h2>
      <ul class="list">
{oss}
      </ul>
    </section>

    <section id="kaggle">
      <h2><span aria-hidden="true">03</span> Kaggle</h2>
      <ul class="list">
        <li><a href="{esc(k["profile"])}">{esc(k["competitions"])} competitions</a> · <a href="{esc(k["rank_url"])}">{esc(k["rank"])}</a></li>
      </ul>
    </section>

    <section id="talks">
      <h2><span aria-hidden="true">04</span> Talks</h2>
      <ul class="list">
{talks}
      </ul>
    </section>

    <section id="education">
      <h2><span aria-hidden="true">05</span> Education</h2>
      <p>{esc(p["education"]["note"])}</p>
      <ul class="list">
{degrees}
      </ul>
      <p class="muted">{esc(p["education"]["courses"])}</p>
    </section>

    <section id="connect">
      <h2><span aria-hidden="true">06</span> Connect</h2>
      <div class="links">
{links}
      </div>
      <p class="muted">{esc(" ".join(p["notes"]))}</p>
    </section>
  </main>
  <footer><span>Last updated <time datetime="{p["updated"]}">{p["updated"]}</time></span> · <a href="llms.txt">llms.txt</a> · <a href="llms-full.txt">llms-full.txt</a> · <a href="{MARKDOWN_PAGE}">Markdown</a></footer>
  <script src="fx.js" defer></script>
</body>
</html>
"""


def render_llms(p, full=False):
    L = [f'# {p["name"]}' + (" — Full Profile" if full else ""), "", f'> {p["summary"]}', ""]
    L += [f'Last updated: {p["updated"]}. Website: {p["url"]}', ""]
    L += ([] if not full else ["## About", ""]) + [
          f'- **Name:** {p["name"]} ({p["name_ar"]})',
          f'- **Current role:** {p["headline"]}',
          f'- **Based in:** {p["location"]} (from {p["home_town"]})',
          f'- **Known for:** {", ".join(p["knows_about"])}', ""]
    L += ["## Experience", ""]
    for e in p["experience"]:
        d = f' ({e["dates"]})' if e.get("dates") else ""
        if full:
            L += [f'### {e["title"]} — {e["org"]}{d}', ""] + [f"- {x}" for x in e["points"]] + ([f'- {e["about"]}'] if e.get("about") else []) + [""]
        else:
            L.append(f'- **{e["title"]}**, {e["org"]}{d}: {e["points"][0]}')
    if not full:
        L.append("")
    L += ["## Open source", ""] + [f'- [{o["name"]}]({o["url"]}): {o["note"]} ([contributors]({o["proof"]}))' for o in p["open_source"]] + [""]
    k = p["kaggle"]
    L += ["## Kaggle", "", f'- [{k["competitions"]} competitions]({k["profile"]}), [{k["rank"]}]({k["rank_url"]})', ""]
    L += ["## Talks", ""] + [f'- [{t["name"]}]({t["url"]})' for t in p["talks"]] + [""]
    L += ["## Education", "", f'- {p["education"]["note"]}'] + [f"- {d}" for d in p["education"]["degrees"]] + [f'- {p["education"]["courses"]}', ""]
    L += ["## Links", ""] + [f'- [{l["name"]}]({l["url"]})' for l in p["links"]] + [""]
    L += ["## Notes", ""] + [f"- {n}" for n in p["notes"]] + [""]
    if not full:
        L += ["## Optional", "", f'- [Full profile]({p["url"]}llms-full.txt): complete experience, open source, talks and education', ""]
    return "\n".join(L)


def render_llms_txt(p):
    """llms.txt in the llmstxt.org format (v2.1, November 2026), in its order:
    one H1, a blockquote summary, details as paragraphs, lists and H3
    subheadings, then H2 sections that hold only "file lists" of links,
    `- [name](url): notes`. H1 and H2 are reserved by the format, so plain
    facts (experience, education, notes) sit under H3 in the top section.
    Sections for keys profile.json does not have are left out.
    """
    u = p["url"]
    L = [f'# {p["name"]}', "", f'> {p["summary"]}', ""]
    L += [f'Last updated: {p["updated"]}. Website: {u}', ""]
    cur = p["experience"][0]
    role = f'{cur["title"]} at {cur["org"]}'
    L += [f'- **Name:** {p["name"]} ({p["name_ar"]})',
          f'- **Current role:** {role}']
    if p["headline"] != role:  # a headline that is not simply the current role gets its own line
        L += [f'- **Professional headline:** {p["headline"]}']
    L += [f'- **Based in:** {p["location"]} (from {p["home_town"]})',
          f'- **Known for:** {", ".join(p["knows_about"])}', ""]
    L += ["### Experience", ""]
    for e in p["experience"]:
        d = f' ({e["dates"]})' if e.get("dates") else ""
        L.append(f'- **{e["title"]}**, {e["org"]}{d}: {e["points"][0]}')
    ed = p["education"]
    L += ["", "### Education", "", f'- {ed["note"]}'] + [f"- {d}" for d in ed["degrees"]] + [f'- {ed["courses"]}', ""]
    if p.get("technical_stack"):
        L += ["### Technical stack", ""] + [f"- {x}" for x in p["technical_stack"]] + [""]
    L += ["### Notes", ""] + [f"- {n}" for n in p["notes"]] + [""]
    L += ["## Full profile", "",
          f'- [Full profile in Markdown]({u}{MARKDOWN_PAGE}): the Markdown version of the home page, with every role in full',
          f'- [Full profile as plain text]({u}llms-full.txt): the same content, served as text/plain', ""]
    if p.get("publications"):
        L += ["## Publications", ""] + [f'- [{x["title"]}]({x["url"]}): {x["venue"]}' for x in p["publications"]] + [""]
    L += ["## Open source", ""] + [f'- [{o["name"]}]({o["url"]}): {o["note"]} ([contributors]({o["proof"]}))' for o in p["open_source"]] + [""]
    k = p["kaggle"]
    L += ["## Kaggle", "", f'- [{k["competitions"]} competitions]({k["profile"]}): [{k["rank"]}]({k["rank_url"]})', ""]
    L += ["## Talks", ""] + [f'- [{t["name"]}]({t["url"]})' for t in p["talks"]] + [""]
    L += ["## Links", ""] + [f'- [{l["name"]}]({l["url"]})' for l in p["links"]] + [""]
    return "\n".join(L)


def render_markdown_page(p):
    """index.md: the Markdown version of the home page (llmstxt.org). The same
    content as llms-full.txt under the page's own H1, served as text/markdown."""
    body = render_llms(p, full=True).split("\n")
    return "\n".join([f'# {p["name"]}'] + body[1:])


def render_robots(p):
    """robots.txt (RFC 9309): one group for everyone, then one group per vendor
    naming its documented crawlers, all allowed, then the Sitemap record."""
    L = [f'# robots.txt for {p["url"]}',
         "# Search engines, AI crawlers and AI assistants are all welcome.",
         f'# Summary for language models: {p["url"]}llms.txt',
         "",
         "User-agent: *",
         "Allow: /",
         ""]
    for vendor, source, tokens in CRAWLERS:
        L += [f"# {vendor}: {source}"] + [f"User-agent: {t}" for t in tokens] + ["Allow: /", ""]
    L += [f'Sitemap: {p["url"]}sitemap.xml', ""]
    return "\n".join(L)


def check_llms_txt(text):
    """Problems in an llms.txt file against the llmstxt.org format, as a list."""
    import re
    lines = text.split("\n")
    bad = []
    if not lines[0].startswith("# "):
        bad.append("line 1 must be the H1")
    body = [x for x in lines[1:] if x.strip()]
    if not body or not body[0].startswith("> "):
        bad.append("a blockquote summary must follow the H1")
    section = None
    item = re.compile(r"^- \[[^\]]+\]\([^)\s]+\)(: .+)?$")
    for n, x in enumerate(lines[1:], 2):
        if x.startswith("# "):
            bad.append(f"line {n}: a second H1")
        elif x.startswith("## "):
            section = x
        elif section and x.startswith("#"):
            bad.append(f"line {n}: a subheading inside the file-list section {section!r}")
        elif section and x.startswith("- ") and not item.match(x):
            bad.append(f"line {n}: not a `- [name](url): notes` item in {section!r}")
        elif section and x.startswith(">"):
            bad.append(f"line {n}: a blockquote inside {section!r}")
    if section is None:
        bad.append("no H2 file-list section")
    return bad


def check_outputs(p, out):
    """Problems in the generated files against the specifications they follow."""
    import re
    import xml.etree.ElementTree as ET
    bad = [f"llms.txt: {x}" for x in check_llms_txt(out["llms.txt"])]
    page = out["index.html"]
    # JSON-LD: must parse, and be a ProfilePage whose mainEntity is the Person
    # (Google's ProfilePage guidelines: mainEntity required, with a name).
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S)
    if len(blocks) != 1:
        bad.append("index.html: expected exactly one JSON-LD block")
    else:
        try:
            d = json.loads(blocks[0])
            if d.get("@type") != "ProfilePage" or d.get("mainEntity", {}).get("@type") != "Person":
                bad.append("index.html: JSON-LD must be a ProfilePage with a Person mainEntity")
            if d.get("mainEntity", {}).get("name") != p["name"]:
                bad.append("index.html: JSON-LD Person name differs from profile.json")
        except ValueError as e:
            bad.append(f"index.html: JSON-LD does not parse ({e})")
    for need in (f'<link rel="alternate" type="text/markdown" title="Markdown version of this page" href="{p["url"]}{MARKDOWN_PAGE}">',
                 f'<link rel="describedby" title="llms.txt" href="{p["url"]}llms.txt">',
                 f'<link rel="canonical" href="{p["url"]}">'):
        if need not in page:
            bad.append(f"index.html: missing {need}")
    if not out[MARKDOWN_PAGE].startswith(f'# {p["name"]}\n'):
        bad.append(f"{MARKDOWN_PAGE}: must start with the H1")
    # Every link of an llms.txt file list that points into this site must be a file we write.
    for path in re.findall(r"\]\(" + re.escape(p["url"]) + r"([^)\s]*)\)", out["llms.txt"]):
        if path and path not in out:
            bad.append(f"llms.txt: links to {path}, which the build does not write")
    # robots.txt (RFC 9309): tokens are letters, "_" and "-" only; nothing is disallowed.
    robots = out["robots.txt"].split("\n")
    agents = [x.split(":", 1)[1].strip() for x in robots if x.lower().startswith("user-agent:")]
    for a in agents:
        if a != "*" and not re.fullmatch(r"[A-Za-z_-]+", a):
            bad.append(f"robots.txt: {a!r} is not a valid product token")
    if len({a.lower() for a in agents}) != len(agents):
        bad.append("robots.txt: a user-agent is listed twice")
    if any(x.lower().startswith("disallow") for x in robots):
        bad.append("robots.txt: nothing may be disallowed")
    if f'Sitemap: {p["url"]}sitemap.xml' not in robots:
        bad.append("robots.txt: the Sitemap record is missing")
    # sitemap.xml (sitemaps.org): well-formed, absolute <loc>, W3C date <lastmod>.
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    root = ET.fromstring(out["sitemap.xml"].encode("utf-8"))
    for url in root.findall(ns + "url"):
        loc, mod = url.findtext(ns + "loc"), url.findtext(ns + "lastmod")
        if not loc.startswith(p["url"]):
            bad.append(f"sitemap.xml: {loc} is outside the site")
        elif loc[len(p["url"]):] and loc[len(p["url"]):] not in out:
            bad.append(f"sitemap.xml: {loc} is not a file the build writes")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2}))?", mod or ""):
            bad.append(f"sitemap.xml: lastmod {mod!r} is not a W3C date")
    # GitHub Pages runs Jekyll unless .nojekyll exists, and Jekyll would turn
    # index.md into a second index.html instead of serving it as Markdown.
    if not (ROOT / ".nojekyll").exists():
        bad.append(f".nojekyll is missing: GitHub Pages would not serve {MARKDOWN_PAGE} as Markdown")
    return bad


def render_sitemap(p):
    urls = ["", MARKDOWN_PAGE, "llms.txt", "llms-full.txt"]
    items = "".join(
        f'  <url>\n    <loc>{p["url"]}{u}</loc>\n    <lastmod>{p["updated"]}</lastmod>\n    <changefreq>monthly</changefreq>\n  </url>\n'
        for u in urls
    )
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{items}</urlset>\n'


def main():
    p = json.loads((ROOT / "profile.json").read_text(encoding="utf-8"))
    out = {
        "index.html": render_html(p),
        "llms.txt": render_llms_txt(p),
        "llms-full.txt": render_llms(p, full=True),
        "sitemap.xml": render_sitemap(p),
        MARKDOWN_PAGE: render_markdown_page(p),
        "robots.txt": render_robots(p),
    }
    problems = check_outputs(p, out)
    if problems:
        print("The generated files break a specification:")
        for x in problems:
            print("  -", x)
        sys.exit(1)
    if "--check" in sys.argv:
        stale = [n for n, t in out.items()
                 if not (ROOT / n).exists() or (ROOT / n).read_text(encoding="utf-8") != t]
        if stale:
            print("Out of date (run python3 build.py):", ", ".join(stale))
            sys.exit(1)
        print("All generated files are up to date.")
        return
    for n, t in out.items():
        with open(ROOT / n, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(t)
        print("wrote", n)


if __name__ == "__main__":
    main()
