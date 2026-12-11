#!/usr/bin/env python3
"""Build the site from profile.json (standard library only).

To update the website: edit profile.json, set "updated" to today's date,
then run `python3 build.py` and commit. It writes index.html, llms.txt,
llms-full.txt and sitemap.xml, so the page, the AI summary files and the
structured data never disagree. `python3 build.py --check` fails if the
committed files are out of date (used by CI).
"""
import html
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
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


def render_team(t):
    """The agent team: native <details> role cards (no JavaScript needed), an inline SVG
    for the connectors, and pulses that are CSS only (off under reduced motion)."""
    nodes = []
    for i, r in enumerate(t["roles"]):
        chips = '<span class="chips" aria-hidden="true"><i></i><i></i><i></i></span>' if i == len(t["roles"]) - 1 else ""
        nodes.append(
            f'        <details class="node node-{esc(r["id"])}" name="team">\n'
            f'          <summary><span class="node-dot" aria-hidden="true"></span>'
            f'<span class="node-name">{esc(r["name"])}</span><span class="node-who">{esc(r["who"])}</span>{chips}</summary>\n'
            f'          <p>{esc(r["text"])}</p>\n'
            f'        </details>'
        )
    return (
        f'      <p class="team-intro">{esc(t["intro"])} <span class="muted">{esc(t["hint"])}</span></p>\n'
        f'      <div class="team">\n'
        f'        <svg class="team-wire" role="img" aria-label="{esc(t["label"])}" viewBox="0 0 12 100" preserveAspectRatio="none" focusable="false">'
        f'<line x1="6" y1="0" x2="6" y2="100"/></svg>\n'
        f'        <span class="pulse" aria-hidden="true"></span><span class="pulse p2" aria-hidden="true"></span><span class="pulse p3" aria-hidden="true"></span>\n'
        + "\n".join(nodes) + "\n"
        f'      </div>'
    )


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
        [("experience", "Experience"), ("team", "Agent team"), ("open-source", "Open source"), ("kaggle", "Kaggle"),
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

    <section id="team">
      <h2><span aria-hidden="true">02</span> {esc(p["agent_team"]["title"])}</h2>
{render_team(p["agent_team"])}
    </section>

    <section id="open-source">
      <h2><span aria-hidden="true">03</span> Open source</h2>
      <ul class="list">
{oss}
      </ul>
    </section>

    <section id="kaggle">
      <h2><span aria-hidden="true">04</span> Kaggle</h2>
      <ul class="list">
        <li><a href="{esc(k["profile"])}">{esc(k["competitions"])} competitions</a> · <a href="{esc(k["rank_url"])}">{esc(k["rank"])}</a></li>
      </ul>
    </section>

    <section id="talks">
      <h2><span aria-hidden="true">05</span> Talks</h2>
      <ul class="list">
{talks}
      </ul>
    </section>

    <section id="education">
      <h2><span aria-hidden="true">06</span> Education</h2>
      <p>{esc(p["education"]["note"])}</p>
      <ul class="list">
{degrees}
      </ul>
      <p class="muted">{esc(p["education"]["courses"])}</p>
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
    t = p["agent_team"]
    L += [f'## {t["title"]}', "", t["intro"], ""] + [f'- **{r["name"]}** ({r["who"]}): {r["text"]}' for r in t["roles"]] + [""]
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


def render_sitemap(p):
    urls = ["", "llms.txt", "llms-full.txt"]
    items = "".join(
        f'  <url>\n    <loc>{p["url"]}{u}</loc>\n    <lastmod>{p["updated"]}</lastmod>\n    <changefreq>monthly</changefreq>\n  </url>\n'
        for u in urls
    )
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{items}</urlset>\n'


def main():
    p = json.loads((ROOT / "profile.json").read_text(encoding="utf-8"))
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
