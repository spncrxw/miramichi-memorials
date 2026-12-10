"""Query the NB Genealogical Society, Miramichi Branch research database
(https://nbgsmiramichi.ca/nbgs_researchdb/) politely, for research agents.

It submits the site's own quick-search form (one token per search: a surname
or a distinctive given name) exactly as a browser does, shares ONE rate limit
across every agent on this machine (a lock file), caches every answer on disk,
and backs off on errors. Never loop over a whole table; search for the people
in your unit only.

usage:
  python3 -I family/nbgs.py <table> <token>
tables: weddings, births, headstones, obituaries, people, first_families
prints JSON: {"table", "token", "url", "rows": [{column: value, ...}], "cached": bool}
"""
import fcntl
import hashlib
import html
import http.cookiejar
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import uuid

BASE = "https://nbgsmiramichi.ca/nbgs_researchdb/"
TABLES = {
    "weddings": "wedding_view.php",
    "births": "births_view.php",
    "headstones": "headstone_view.php",
    "obituaries": "obituary_view.php",
    "people": "people_view.php",
    "first_families": "first_families_view.php",
}
UA = "MiramichiMemorials/1.0 (community obituary archive; genealogy research)"
MIN_INTERVAL = float(os.environ.get("NBGS_MIN_INTERVAL", "2.5"))  # seconds between requests, machine-wide
HERE = os.path.dirname(os.path.abspath(__file__))
STATE = os.path.join(HERE, "work", "nbgs")
os.makedirs(os.path.join(STATE, "cache"), exist_ok=True)
# The site labels the wedding name columns the wrong way round.
RELABEL = {"Groom's Name": "Groom given name", "Groom's christian name": "Groom surname",
           "BrideName": "Bride given name", "Bride's Christian Name": "Bride surname"}


def rate_limited(fn):
    with open(os.path.join(STATE, "lock"), "a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        stamp = os.path.join(STATE, "last")
        last = float(open(stamp).read() or 0) if os.path.exists(stamp) else 0.0
        wait = last + MIN_INTERVAL - time.time()
        if wait > 0:
            time.sleep(wait)
        try:
            return fn()
        finally:
            open(stamp, "w").write(str(time.time()))


def opener():
    jar = http.cookiejar.MozillaCookieJar(os.path.join(STATE, "cookies.txt"))
    try:
        jar.load(ignore_discard=True)
    except OSError:
        pass
    o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    o.addheaders = [("User-Agent", UA)]
    return o, jar


def fetch(o, req):
    for attempt in range(3):
        try:
            with o.open(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (403, 429):
                raise SystemExit(json.dumps({"error": f"blocked ({e.code}); stop using this source and log it"}))
            time.sleep(30 * (attempt + 1))
        except OSError:
            time.sleep(30 * (attempt + 1))
    raise SystemExit(json.dumps({"error": "site unreachable after retries; log it"}))


def parse(page):
    heads = [html.unescape(re.sub("<[^>]+>", "", h)).strip() for h in re.findall(r"<th[^>]*>(.*?)</th>", page, re.S)]
    heads = [RELABEL.get(h, h) for h in heads]
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S):
        cells = [html.unescape(re.sub("<[^>]+>", " ", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        cells = [re.sub(r"\s+", " ", c) for c in cells]
        if len(cells) >= 3 and any(cells):
            rows.append({(heads[i] if i < len(heads) and heads[i] else f"col{i}"): v for i, v in enumerate(cells) if v})
    return rows


def search(table, token):
    page_name = TABLES[table]
    key = hashlib.sha256(f"{table}|{token.lower()}".encode()).hexdigest()[:24]
    cache = os.path.join(STATE, "cache", key + ".json")
    if os.path.exists(cache):
        d = json.load(open(cache))
        d["cached"] = True
        return d
    o, jar = opener()
    url = BASE + page_name
    # Reuse this session's form token per table (one request per search).
    tok_file = os.path.join(STATE, f"token-{table}")
    token_value = open(tok_file).read().strip() if os.path.exists(tok_file) else ""
    if not token_value:
        page = rate_limited(lambda: fetch(o, urllib.request.Request(url)))
        m = re.search(r'name="csrf_token" value="([^"]+)"', page)
        if not m:
            raise SystemExit(json.dumps({"error": "no search form on the page; log it"}))
        token_value = m.group(1)
        open(tok_file, "w").write(token_value)
        jar.save(ignore_discard=True)
    class M:  # keep the code below unchanged
        def group(self, _): return token_value
    m = M()
    boundary = uuid.uuid4().hex
    fields = {"csrf_token": m.group(1), "SearchString": token, "Search_x": "1"}
    body = "".join(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n" for k, v in fields.items())
    body += f"--{boundary}--\r\n"
    req = urllib.request.Request(url, data=body.encode(), headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    page = rate_limited(lambda: fetch(o, req))
    jar.save(ignore_discard=True)
    if f'value="{token}"' not in page and 'name="csrf_token"' in page:
        # Token expired: forget it so the next search fetches a fresh one.
        os.remove(tok_file)
    # "No matches found" also appears in the page's JavaScript; rely on parsed rows.
    rows = [r for r in parse(page) if r.get("Id no") or any(k.startswith("Id") for k in r)]
    d = {"table": table, "token": token, "url": url + "?" + urllib.parse.urlencode({"search": token}), "rows": rows}
    json.dump(d, open(cache, "w"))
    d["cached"] = False
    return d


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in TABLES or not sys.argv[2].strip() or " " in sys.argv[2].strip():
        print(__doc__)
        sys.exit(2)
    print(json.dumps(search(sys.argv[1], sys.argv[2].strip()), ensure_ascii=False))
