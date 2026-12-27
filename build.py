#!/usr/bin/env python3
"""Build the site from profile.json (standard library only).

To update the website: edit profile.json, set "updated" to today's date,
set "updated_datetime" to the actual ISO 8601 timestamp with timezone,
then run `python3 build.py` and commit. It writes index.html, llms.txt,
llms-full.txt and sitemap.xml, so the page, the AI summary files and the
structured data never disagree. `python3 build.py --check` fails if the
committed files are out of date (used by CI).

It also writes index.md (the Markdown version of the page) and robots.txt,
and checks every output against the specification it follows (see
check_outputs) on each run, so CI fails on a file that drifts from them.
"""
import datetime as _dt
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin
import html
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MARKDOWN_PAGE = "index.md"  # llmstxt.org: the Markdown version of "/" is /index.md or /index.html.md
SITEMAP_PATHS = ["", MARKDOWN_PAGE, "llms.txt", "llms-full.txt"]  # every URL of sitemap.xml, after the site URL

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


def validate_updated(p):
    stamp = datetime.fromisoformat(p["updated_datetime"].replace("Z", "+00:00"))
    if stamp.utcoffset() is None or "T" not in p["updated_datetime"]:
        raise ValueError("updated_datetime must include time and timezone")
    if stamp.date().isoformat() != p["updated"]:
        raise ValueError("updated must match the local date of updated_datetime")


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
        "dateModified": p["updated_datetime"],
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
        refs = " · ".join(f'<a href="{esc(r["url"])}">{esc(r["name"])}</a>' for r in e.get("references", []))
        refs = f'<p class="muted references">{refs}</p>' if refs else ""
        roles.append(
            f'      <article class="role">\n'
            f'        <header><h3>{esc(e["title"])}</h3><p class="org">{org}{dates}</p></header>\n'
            f'        <ul>{shown}</ul>{more}{about}{refs}\n'
            f'      </article>'
        )
    oss = "\n".join(
        f'        <li><a href="{esc(o["url"])}">{esc(o["name"])}</a> — <a href="{esc(o["proof"])}">{esc(o["note"])}</a></li>'
        for o in p["open_source"]
    )
    k = p["kaggle"]
    talks = "\n".join(f'        <li><a href="{esc(t["url"])}">{esc(t["name"])}</a></li>' for t in p["talks"])
    degrees = "\n".join(f"        <li>{esc(d)}</li>" for d in p["education"]["degrees"])
    publications = "\n".join(
        f'<li><a href="{esc(x["url"])}">{esc(x["title"])}</a><br><span class="muted">{esc(x["venue"])}</span></li>'
        for x in p["publications"]
    )
    stack = "\n".join(f'<li>{esc(x)}</li>' for x in p["technical_stack"])
    links = "\n".join(f'      <a class="btn" href="{esc(l["url"])}" rel="me">{esc(l["name"])}</a>' for l in p["links"])
    nav = "".join(
        f'<a href="#{esc(a)}">{esc(b)}</a>' for a, b in
        [("executive-summary", "Summary"), ("experience", "Experience"), ("education", "Education"),
         ("publications", "Publications"), ("open-source", "Open source & AI"), ("technical-stack", "Technical stack"),
         ("talks", "Talks"), ("connect", "Connect")]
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
      <h2 class="executive-heading" id="executive-summary">Executive Summary</h2>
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

    <section id="education">
      <h2><span aria-hidden="true">02</span> Education</h2>
      <p>{esc(p["education"]["note"])}</p>
      <ul class="list">
{degrees}
      </ul>
    </section>

    <section id="publications">
      <h2><span aria-hidden="true">03</span> Publications</h2>
      <ul class="list">
{publications}
      </ul>
    </section>

    <section id="open-source">
      <h2><span aria-hidden="true">04</span> Open Source Contributions &amp; Global AI Competitions</h2>
      <p>{esc(p["open_source_summary"])}</p>
      <ul class="list">
{oss}
        <li id="kaggle"><a href="{esc(k["profile"])}">{esc(k["competitions"])} Kaggle competitions</a> · <a href="{esc(k["rank_url"])}">{esc(k["rank"])}</a></li>
        <li>{esc(p["education"]["courses"])}</li>
      </ul>
    </section>

    <section id="technical-stack">
      <h2><span aria-hidden="true">05</span> Technical Stack</h2>
      <ul class="list">
{stack}
      </ul>
    </section>

    <section id="talks">
      <h2><span aria-hidden="true">06</span> Talks</h2>
      <ul class="list">
{talks}
      </ul>
    </section>

    <section id="connect">
      <h2><span aria-hidden="true">07</span> Connect</h2>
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
    L = [f'# {p["name"]}' + (" — Full Profile" if full else ""), "", "## Executive Summary", "", f'> {p["summary"]}', ""]
    L += [f'Last updated: {p["updated"]}. Website: {p["url"]}', ""]
    L += ([] if not full else ["## About", ""]) + [
          f'- **Name:** {p["name"]} ({p["name_ar"]})',
          f'- **Professional headline:** {p["headline"]}',
          f'- **Current role:** {p["experience"][0]["title"]}, {p["experience"][0]["org"]}',
          f'- **Based in:** {p["location"]} (from {p["home_town"]})',
          f'- **Known for:** {", ".join(p["knows_about"])}', ""]
    L += ["## Experience", ""]
    for e in p["experience"]:
        d = f' ({e["dates"]})' if e.get("dates") else ""
        if full:
            L += [f'### {e["title"]} — {e["org"]}{d}', ""] + [f"- {x}" for x in e["points"]] + ([f'- {e["about"]}'] if e.get("about") else []) + [f'- [{x["name"]}]({x["url"]})' for x in e.get("references", [])] + [""]
        else:
            L.append(f'- **{e["title"]}**, {e["org"]}{d}: {e["points"][0]}')
    if not full:
        L.append("")
    L += ["## Education", "", f'- {p["education"]["note"]}'] + [f"- {d}" for d in p["education"]["degrees"]] + [""]
    L += ["## Publications", ""] + [f'- [{x["title"]}]({x["url"]}) — {x["venue"]}' for x in p["publications"]] + [""]
    L += ["## Open Source Contributions & Global AI Competitions", "", p["open_source_summary"], ""] + [f'- [{o["name"]}]({o["url"]}): {o["note"]} ([proof]({o["proof"]}))' for o in p["open_source"]] + [""]
    k = p["kaggle"]
    L += [f'- [{k["competitions"]} Kaggle competitions]({k["profile"]}), [{k["rank"]}]({k["rank_url"]})', f'- {p["education"]["courses"]}', ""]
    L += ["## Technical Stack", ""] + [f"- {x}" for x in p["technical_stack"]] + [""]
    L += ["## Talks", ""] + [f'- [{t["name"]}]({t["url"]})' for t in p["talks"]] + [""]
    L += ["## Links", ""] + [f'- [{l["name"]}]({l["url"]})' for l in p["links"]] + [""]
    L += ["## Notes", ""] + [f"- {n}" for n in p["notes"]] + [""]
    if not full:
        L += ["## Optional", "", f'- [Full profile]({p["url"]}llms-full.txt): complete experience, open source, talks and education', ""]
    return "\n".join(L)


def md_title(s):
    """Link text every parser reads alike: the reference llms.txt parser ends a
    title at the first "]", so square brackets become round ones."""
    return s.replace("[", "(").replace("]", ")")


def md_url(s):
    """A link destination every parser reads alike: the reference llms.txt
    parser ends a URL at the first ")", so parentheses and spaces are
    percent-encoded (the same URL, written differently)."""
    return s.replace("(", "%28").replace(")", "%29").replace(" ", "%20")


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

    def link(name, url, notes=""):
        return f"- [{md_title(name)}]({md_url(url)})" + (f": {notes}" if notes else "")

    def section(title, items):  # a section with no link is left out: the format wants a file list in each
        return [f"## {title}", ""] + items + [""] if items else []

    def proof(o):  # name the proof link by what it shows
        label = "contributors" if "/graphs/contributors" in o["proof"] else "proof"
        return f'{o["note"]} ([{label}]({md_url(o["proof"])}))'

    L += section("Full profile", [
        link("Full profile in Markdown", u + MARKDOWN_PAGE, "the Markdown version of the home page, with every role in full"),
        link("Full profile as plain text", u + "llms-full.txt", "the same content, served as text/plain")])
    L += section("Publications", [link(x["title"], x["url"], x.get("venue", "")) for x in p.get("publications", [])])
    L += section("Open source", [link(o["name"], o["url"], proof(o)) for o in p["open_source"]])
    k = p["kaggle"]
    L += section("Kaggle", [link(f'{k["competitions"]} competitions', k["profile"], f'[{md_title(k["rank"])}]({md_url(k["rank_url"])})')])
    L += section("Talks", [link(t["name"], t["url"]) for t in p["talks"]])
    L += section("Links", [link(l["name"], l["url"]) for l in p["links"]])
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


def _llms_lines(text):
    return text.lstrip("\ufeff").split("\n")  # the format allows a byte-order mark


def _balanced(s, i, open_, close):
    """s[i] is `open_`; the index just after its matching `close`, or -1.
    A backslash escapes the next character (CommonMark)."""
    depth = 0
    while i < len(s):
        c = s[i]
        if c == "\\":
            i += 1
        elif c == open_:
            depth += 1
        elif c == close:
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return -1


def md_links(text):
    """Every inline Markdown link in `text` as (title, destination), read as
    CommonMark does: brackets in a title and parentheses in a destination may
    nest when balanced; a destination has no white space."""
    found, i = [], 0
    while True:
        i = text.find("[", i)
        if i < 0:
            return found
        j = _balanced(text, i, "[", "]")
        if j < 0 or j >= len(text) or text[j] != "(":
            i += 1
            continue
        k = _balanced(text, j, "(", ")")
        dest = text[j + 1:k - 1] if k > 0 else ""
        if k < 0 or not dest or re.search(r"\s", dest):
            i += 1
            continue
        found.append((text[i + 1:j - 1], dest))
        i = j + 1  # go on inside the destination's tail: notes may hold links too


def parse_file_item(line):
    """A file-list item `- [name](url)` or `- [name](url): notes` as
    (name, url, notes), or None when the line is not one."""
    m = re.match(r"[-*+] +", line)
    if not m or line[m.end():m.end() + 1] != "[":
        return None
    i = m.end()
    j = _balanced(line, i, "[", "]")
    if j < 0 or line[j:j + 1] != "(":
        return None
    k = _balanced(line, j, "(", ")")
    name, url, rest = line[i + 1:j - 1], line[j + 1:k - 1] if k > 0 else "", line[k:] if k > 0 else ""
    if k < 0 or not name or not url or re.search(r"\s", url):
        return None
    if rest == "":
        return name, url, ""
    if rest.startswith(":") and rest[1:].strip():
        return name, url, rest[1:].strip()
    return None


def _llms_lines(text):
    return text.lstrip("\ufeff").split("\n")  # the format allows a byte-order mark


def check_llms_txt(text):
    """Problems in an llms.txt file against the llmstxt.org format (v2.1) itself.

    The format requires only the H1. It reserves H1 and H2: there is one H1,
    and an H2 opens a "file list" section: an optional short paragraph, then a
    list whose items are links, `- [name](url): notes`, with no subheadings.
    So in a section a list item that is not such a link fails, a numbered item
    fails, and a section with no linked item fails. A summary and H2 sections
    are optional in the format; this site's wish to have them is
    check_llms_policy.
    """
    lines = _llms_lines(text)
    bad = []
    if not lines[0].startswith("# "):
        bad.append("line 1 must be the H1")
    section, linked = None, 0

    def close():
        if section is not None and not linked:
            bad.append(f"the file-list section {section!r} has no linked item")

    for n, x in enumerate(lines[1:], 2):
        if x.startswith("# "):
            bad.append(f"line {n}: a second H1")
        elif x.startswith("## "):
            close()
            section, linked = x, 0
        elif section and x.startswith("#"):
            bad.append(f"line {n}: a subheading inside the file-list section {section!r}")
        elif section and re.match(r"\d+[.)] ", x):
            bad.append(f"line {n}: a numbered item in the file-list section {section!r}")
        elif section and re.match(r"[-*+] ", x):
            if parse_file_item(x):
                linked += 1
            else:
                bad.append(f"line {n}: not a `- [name](url): notes` item in {section!r}")
    close()
    return bad


# How the reference parser of the proposal reads a file-list link
# (AnswerDotAI/llms-txt, miniparse.py): a title ends at the first "]" and a
# URL at the first ")".
REFERENCE_LINK = re.compile(r"-\s*\[(?P<title>[^\]]+)\]\((?P<url>[^\)]+)\)")


def check_llms_policy(text):
    """This site's own rules for llms.txt, beyond the format: a blockquote
    summary right after the H1, at least one H2 link section, and every
    file-list link written so that the reference parser reads the same name
    and URL as a CommonMark reader (no "[" "]" in a name, no "(" ")" in a URL)."""
    lines = _llms_lines(text)
    bad = []
    body = [x for x in lines[1:] if x.strip()]
    if not body or not body[0].startswith("> "):
        bad.append("site rule: a blockquote summary must follow the H1")
    if not any(x.startswith("## ") for x in lines):
        bad.append("site rule: at least one H2 link section")
    section = False
    for n, x in enumerate(lines, 1):
        section = section or x.startswith("## ")
        item = parse_file_item(x) if section else None
        if item:
            m = REFERENCE_LINK.match(x)
            if not m or (m.group("title"), m.group("url")) != item[:2]:
                bad.append(f"site rule, line {n}: the reference parser would read a different link; "
                           "write ( ) for brackets in the name and %28 %29 for parentheses in the URL")
    return bad


def check_local_links(text, site, out, root=ROOT):
    """Problems with Markdown links that point into this site. Every link,
    absolute or relative, is resolved as a client would (against a `Base URL:`
    line when there is one, else against the site), and one that lands on this
    site must be a file the build writes or a checked-in file inside the
    repository folder. Query and fragment are ignored; other sites are not checked."""
    base = site
    m = re.search(r"^Base URL: *(\S+)\s*$", text, re.M)
    if m:
        base = m.group(1) if m.group(1).endswith("/") else m.group(1) + "/"
    top = Path(root).resolve()
    bad = []
    for _, dest in md_links(text):
        raw = re.split(r"[?#]", dest)[0]
        full = re.split(r"[?#]", urljoin(base, dest))[0]
        if not full.startswith(site):
            continue  # another site, or mailto: and the like
        path = unquote(full[len(site):])
        if not path or path in out:
            continue
        if ".." in raw.split("/") or ".." in path.split("/"):
            bad.append(f"links to {dest}: '..' is not allowed")
            continue
        target = (top / path).resolve() if not path.startswith("/") else None
        if target is None or top not in target.parents:
            bad.append(f"links to {dest}, which is outside the site folder")
        elif not target.is_file():
            bad.append(f"links to {dest}, which is neither written by the build nor a file in the repository")
    return bad


class _HeadLinks(HTMLParser):
    """The <link> elements that are really in <head>: comments are not elements."""

    def __init__(self):
        super().__init__()
        self.in_head, self.links = False, []

    def handle_starttag(self, tag, attrs):
        if tag == "head":
            self.in_head = True
        elif tag == "body":
            self.in_head = False
        elif tag == "link" and self.in_head:
            self.links.append({k: (v or "") for k, v in attrs})

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False


def check_head_links(page, p):
    """Problems with the discovery links in the head of index.html. The page is
    parsed, so a commented-out link fails and attribute order does not matter.
    The parser gives attribute values unescaped, so they are compared with
    p["url"] itself, which is what esc(p["url"]) in the page stands for."""
    parser = _HeadLinks()
    parser.feed(page)
    parser.close()

    def has(rel, href, type_=None):
        return any(rel in x.get("rel", "").lower().split() and x.get("href") == href
                   and (type_ is None or x.get("type", "").lower() == type_) for x in parser.links)

    bad = []
    if not has("alternate", p["url"] + MARKDOWN_PAGE, "text/markdown"):
        bad.append(f'no active <link rel="alternate" type="text/markdown"> to {p["url"]}{MARKDOWN_PAGE} in the head')
    if not has("describedby", p["url"] + "llms.txt"):
        bad.append(f'no active <link rel="describedby"> to {p["url"]}llms.txt in the head')
    if not has("canonical", p["url"]):
        bad.append(f'no active <link rel="canonical"> to {p["url"]} in the head')
    return bad


def check_robots(text, p):
    """Problems in robots.txt (RFC 9309) and against the CRAWLERS table. Lines
    are read as the RFC reads them: leading white space and the case of the
    field name do not matter, and a "#" starts a comment."""
    bad = []
    records = []
    for x in text.split("\n"):
        x = x.split("#", 1)[0].strip()
        if ":" in x:
            key, value = x.split(":", 1)
            records.append((key.strip().lower(), value.strip()))
    agents = [v for k, v in records if k == "user-agent"]
    for a in agents:
        if a != "*" and not re.fullmatch(r"[A-Za-z_-]+", a):
            bad.append(f"{a!r} is not a valid product token")
    if len({a.lower() for a in agents}) != len(agents):
        bad.append("a user-agent is listed twice")
    # The names must be exactly "*" plus the documented crawlers, so a name that
    # no vendor documents cannot slip in and none of the table can drop out.
    want = ["*"] + [t for _, _, tokens in CRAWLERS for t in tokens]
    for a in agents:
        if a.lower() not in {w.lower() for w in want}:
            bad.append(f"user-agent {a!r} is not in the CRAWLERS table")
    for w in want:
        if w.lower() not in {a.lower() for a in agents}:
            bad.append(f"user-agent {w!r} is missing")
    if any(k == "disallow" for k, _ in records):
        bad.append("nothing may be disallowed (found a disallow line)")
    # Every group (its user-agent lines, then its rules) must carry `Allow: /`.
    groups, names, rules = [], [], []
    for k, v in records + [("user-agent", None)]:
        if k == "user-agent":
            if rules or v is None:
                if names:
                    groups.append((names, rules))
                names, rules = [], []
            if v is not None:
                names.append(v)
        elif k in ("allow", "disallow"):
            rules.append((k, v))
    for names, rules in groups:
        if rules != [("allow", "/")]:
            bad.append(f'the group of {", ".join(names)} must have exactly the rule "Allow: /"')
    if ("sitemap", p["url"] + "sitemap.xml") not in records:
        bad.append("the Sitemap record is missing")
    return bad


def _w3c_date(s):
    """True for a real W3C date: YYYY-MM-DD, or a date and time with a time zone."""
    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s or ""):
            _dt.date.fromisoformat(s)
            return True
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})", s or ""):
            return False
        return _dt.datetime.fromisoformat(s.replace("Z", "+00:00")).utcoffset() is not None
    except ValueError:
        return False


def check_sitemap(text, p):
    """Problems in sitemap.xml (sitemaps.org): a namespaced <urlset> root,
    exactly the URLs of SITEMAP_PATHS, and a real W3C date in every <lastmod>."""
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    try:
        root = ET.fromstring(text.encode("utf-8"))
    except ET.ParseError as e:
        return [f"not well-formed XML ({e})"]
    if root.tag != ns + "urlset":
        return [f"the root must be <urlset> in the sitemaps.org namespace, not {root.tag!r}"]
    bad = []
    want = [p["url"] + u for u in SITEMAP_PATHS]
    locs = []
    for url in root.findall(ns + "url"):
        loc, mod = url.findtext(ns + "loc"), url.findtext(ns + "lastmod")
        locs.append(loc)
        if not _w3c_date(mod):
            bad.append(f"lastmod {mod!r} of {loc} is not a real W3C date")
    bad += [f"{x} is not an expected URL" for x in locs if x not in want]
    bad += [f"{x} is missing" for x in want if x not in locs]
    if len(set(locs)) != len(locs):
        bad.append("a URL is listed twice")
    return bad


def check_outputs(p, out):
    """Problems in the generated files against the specifications they follow."""
    bad = [f"llms.txt: {x}" for x in check_llms_txt(out["llms.txt"]) + check_llms_policy(out["llms.txt"])]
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
    bad += [f"index.html: {x}" for x in check_head_links(page, p)]
    if not out[MARKDOWN_PAGE].startswith(f'# {p["name"]}\n'):
        bad.append(f"{MARKDOWN_PAGE}: must start with the H1")
    bad += [f"llms.txt: {x}" for x in check_local_links(out["llms.txt"], p["url"], out)]
    bad += [f"robots.txt: {x}" for x in check_robots(out["robots.txt"], p)]
    bad += [f"sitemap.xml: {x}" for x in check_sitemap(out["sitemap.xml"], p)]
    for u in SITEMAP_PATHS:
        if u and u not in out:
            bad.append(f"sitemap.xml: lists {u}, which the build does not write")
    # GitHub Pages runs Jekyll unless .nojekyll exists, and Jekyll would also
    # build index.md into a page whose address is index.html, the same address
    # as the real page. Without Jekyll both files are published as they are.
    if not (ROOT / ".nojekyll").exists():
        bad.append(f".nojekyll is missing: GitHub Pages would not serve {MARKDOWN_PAGE} as Markdown")
    return bad


def render_sitemap(p):
    urls = SITEMAP_PATHS
    items = "".join(
        f'  <url>\n    <loc>{p["url"]}{u}</loc>\n    <lastmod>{p["updated"]}</lastmod>\n    <changefreq>monthly</changefreq>\n  </url>\n'
        for u in urls
    )
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{items}</urlset>\n'


def main():
    p = json.loads((ROOT / "profile.json").read_text(encoding="utf-8"))
    validate_updated(p)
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
        tests = ROOT / "tests" / "test_build.py"
        if tests.exists():  # the fixtures for the checks above run with every --check, so CI runs them
            import subprocess
            sys.exit(subprocess.run([sys.executable, str(tests)]).returncode)
        return
    for n, t in out.items():
        with open(ROOT / n, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(t)
        print("wrote", n)


if __name__ == "__main__":
    main()
