#!/usr/bin/env python3
"""Build the site from profile.json (standard library only).

To update the website: edit profile.json, set "updated" to today's date,
set "updated_datetime" to the actual ISO 8601 timestamp with timezone,
then run `python3 build.py` and commit. It writes index.html, llms.txt,
llms-full.txt and sitemap.xml, so the page, the AI summary files and the
structured data never disagree. `python3 build.py --check` fails if the
committed files are out of date (used by CI).
"""
import html
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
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
  <link rel="alternate" type="text/plain" title="llms.txt" href="{esc(p["url"])}llms.txt">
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
  <footer><span>Last updated <time datetime="{p["updated"]}">{p["updated"]}</time></span> · <a href="llms.txt">llms.txt</a> · <a href="llms-full.txt">llms-full.txt</a></footer>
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


def render_sitemap(p):
    urls = ["", "llms.txt", "llms-full.txt"]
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
        "llms.txt": render_llms(p),
        "llms-full.txt": render_llms(p, full=True),
        "sitemap.xml": render_sitemap(p),
    }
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
