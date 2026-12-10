"""Match family-tree couples to NB Genealogical Society (Miramichi Branch)
wedding transcriptions, and emit cited evidence (family/RESEARCH-PLAN.md,
Phase B: external corroboration).

Reads the tree (family/work/tree.db) and whatever wedding searches are cached
under family/work/nbgs/cache/ (filled by family/nbgs_warm.py). Never queries
the site. Re-runnable: every run rebuilds all outputs from the cache, applies
judging decisions already written to wedding_ambiguous/out/, and requeues only
the unjudged ambiguous couples.

Outputs (in <out>, default family/work/nbgs/):
  wedding_evidence.json       accepted matches, one item per relationship
  wedding_conflicts.json      the record is the couple's wedding but disagrees
                              with the tree (maiden name, chronology)
  wedding_ambiguous/queue/    w###.jsonl, 50 couples per shard, for judging
                              (family/WEDDINGS-JUDGING.md)
  wedding-report.md           counts, coverage, by decade, spot checks

usage: python3 -I family/nbgs_match.py [--tree DB] [--texts DB] [--cache DIR] [--out DIR] [--seed N]
"""
import argparse
import collections
import datetime
import glob
import hashlib
import json
import os
import random
import re
import sqlite3
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
SHARD = 50
NOW_YEAR = datetime.date.today().year

# ---------------------------------------------------------------- names


def fold(s):
    if not s:
        return ""
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"[’'`]", "", s)
    s = re.sub(r"[^a-z0-9\- ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def surname_key(s):
    f = re.sub(r"^(saint|ste|st)[ -]+", "st", fold(s))
    f = re.sub(r"[ \-]", "", f)
    return re.sub(r"^mc(?=[a-z])", "mac", f)


def surname_keys(s):
    """The whole surname, plus each part of a double-barrelled one (Carson-Pond)."""
    whole = surname_key(s)
    parts = [surname_key(p) for p in re.split(r"[ \-]+", fold(s)) if len(p) > 1]
    return [k for k in dict.fromkeys([whole] + parts) if k]


def load_groups():
    """The resolver's nickname groups (family/resolver/names.ts), one source of truth."""
    src = open(os.path.join(HERE, "resolver", "names.ts")).read()
    body = re.search(r"const GROUPS: string\[\]\[\] = \[(.*?)\n\];", src, re.S).group(1)
    groups = [re.findall(r'"([^"]+)"', g) for g in re.findall(r"\[([^\[\]]*)\]", body)]
    of = collections.defaultdict(set)
    for i, g in enumerate(groups):
        for n in g:
            of[n].add(i)
    return of


GROUPS_OF = load_groups()
TITLES = set("mr mrs ms miss dr rev reverend father fr sister sr jr rn bn lpn cd ret phd md msgr monsignor capt col "
             "sgt cpl lt maj pte hon brother baby infant ii iii iv esq q qc kc mla mp".split())
SUFFIX = {"sr", "jr", "ii", "iii", "iv"}


def given_tokens(given):
    toks = fold((given or "").replace(".", " ")).split(" ")
    return [t.strip("-") for t in toks if t.strip("-") and t.strip("-") not in TITLES]


def edit_distance(a, b):
    if abs(len(a) - len(b)) > 2:
        return 3
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] != b[j - 1]))
        prev = cur
    return prev[-1]


def token_match(a, b):
    """As the resolver: 3 identical, 2 nickname, 1.5 one-letter spelling, 1 initial or prefix, 0 no."""
    x, y = a.replace("-", ""), b.replace("-", "")
    if not x or not y:
        return 0
    if x == y:
        return 3
    if len(x) == 1 or len(y) == 1:
        return 1 if x[0] == y[0] else 0
    if GROUPS_OF.get(x, set()) & GROUPS_OF.get(y, set()):
        return 2
    if len(x) >= 5 and len(y) >= 5 and edit_distance(x, y) <= 1:
        return 1.5
    if (x.startswith(y) or y.startswith(x)) and min(len(x), len(y)) >= 4:
        return 1
    return 0


def side_score(given, nicks, record_given):
    """How well a record's given names fit a person's given names and nicknames.

    Each record token takes its best unused person token. A full record name
    that fits nothing while the person still has an unused full given name is a
    contradiction (-2): "Roberta Jean" against "Roberta Isabel". Extra record
    names the tree lacks cost nothing (the tree often has first names only).
    Returns (score, matched_tokens, first_agrees) or None if the record has none.
    """
    rec = given_tokens(record_given)
    if not rec:
        return None
    own = given_tokens(given)
    alts = [t for n in nicks for t in given_tokens(n) if t not in own]
    pool = [(t, False) for t in own] + [(t, True) for t in alts]
    used, score, matched, first_agrees, unmatched_rec = set(), 0.0, 0, False, 0
    for ri, rt in enumerate(rec):
        best, bi = 0, None
        for pi, (pt, _) in enumerate(pool):
            if pi in used:
                continue
            m = token_match(rt, pt)
            if m > best:
                best, bi = m, pi
        if bi is not None:
            used.add(bi)
            if pool[bi][1]:  # a nickname stands for the first name it shortens
                used.update(i for i, (t, _) in enumerate(pool) if i == 0)
            score += best
            matched += 1
            if ri == 0 and (bi == 0 or pool[bi][1]):
                first_agrees = True
        elif len(rt) > 1:
            unmatched_rec += 1
    unused_own = [pool[pi][0] for pi in range(len(own)) if pi not in used and len(pool[pi][0]) > 1]
    if unmatched_rec > 0 and unused_own:
        score -= 2 * min(unmatched_rec, len(unused_own))
    return score, matched, first_agrees


# ---------------------------------------------------------------- dates

MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


def parse_date(raw):
    """-> (precision, [candidate years]). precision: 'day' | 'month' | 'year' | None.
    Two-digit years give every plausible century; the caller picks with ages."""
    s = (raw or "").strip().lower()
    if not s or set(s) <= set("_-?. "):
        return None, []
    has_month = any(m in s for m in MONTHS)
    m = re.search(r"\b(1[789]\d\d|20\d\d)\b", s)
    if m:
        y = int(m.group(1))
        has_day = bool(re.search(r"(?<!\d)([0-3]?\d)(?!\d)", s.replace(m.group(1), " ")))
        return ("day" if has_month and has_day else "month" if has_month else "year"), [y]
    m = re.search(r"(?:^|[-\s'])(\d\d)\s*$", s) if has_month else None
    if m:
        yy = int(m.group(1))
        cands = [1900 + yy] + ([2000 + yy] if 2000 + yy <= NOW_YEAR else []) + ([1800 + yy] if yy >= 10 else [])
        has_day = bool(re.match(r"\s*\d{1,2}\s*-", s))
        return ("day" if has_day else "month"), cands
    return None, []


def year_of(d):
    m = re.match(r"(\d{4})", d or "")
    return int(m.group(1)) if m else None


# ---------------------------------------------------------------- tree


def load_tree(path, texts_path=None):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    people = {r["id"]: dict(r) for r in db.execute(
        "SELECT id, display_name, given_names, surname, maiden_name, nicknames, sex, birth_date, death_date, "
        "residence, is_deceased, obituary_id FROM people")}
    ages = {}
    for oid, data in db.execute("SELECT obituary_id, data FROM obituary_extractions"):
        try:
            age = json.loads(data).get("subject", {}).get("age")
        except ValueError:
            continue
        if isinstance(age, int) and 0 < age < 115:
            ages[oid] = age
    # tree.db carries obituary stubs; the bodies may live in another copy (e.g. the local dev D1 file).
    tdb = sqlite3.connect(f"file:{texts_path}?mode=ro", uri=True) if texts_path else db
    texts = {k: v for k, v in tdb.execute("SELECT id, body_text FROM obituaries") if v}
    rels = [dict(r) for r in db.execute("SELECT * FROM relationships WHERE type = 'spouse'")]
    for p in people.values():
        p["nicks"] = json.loads(p["nicknames"] or "[]")
        sur = p["surname"] or ""
        # Resolver parse slip: "Phillip King Sr." -> given "Phillip King", surname "Sr."
        if fold(sur).replace(" ", "") in SUFFIX and p["given_names"] and len(p["given_names"].split()) > 1:
            g = p["given_names"].split()
            p["given_names"], p["surname"] = " ".join(g[:-1]), g[-1]
        dy = year_of(p["death_date"])
        by = year_of(p["birth_date"])
        p["birth_est"] = None
        if by:
            p["birth_est"] = (by, by)
        elif dy and p["obituary_id"] in ages:
            a = ages[p["obituary_id"]]
            p["birth_est"] = (dy - a - 1, dy - a)
        p["death_year"] = dy
    return people, rels, texts


def rel_id(a, b, t):
    return "r_" + hashlib.sha256(f"{a}|{b}|{t}".encode()).hexdigest()[:16]


def obit_marriage_years(p, q, texts):
    """Marriage years stated or implied in either spouse's own obituary
    ("married in 1956", "54 years of marriage", "wife of 61 years").

    A duration counts back from the end of the marriage: the earlier of the two
    deaths. When the notice says the other spouse died first ("predeceased by
    his wife of 66 years", "the late") and we don't know when, it is skipped.
    """
    out = set()
    deaths = [x["death_year"] for x in (p, q) if x["death_year"]]
    for person, other in ((p, q), (q, p)):
        txt = texts.get(person["obituary_id"]) if person["obituary_id"] else None
        if not txt:
            continue
        for m in re.finditer(r"\b(?:married|marriage|wed)\b[^.;]{0,60}?\b(19\d\d|20[0-2]\d)\b", txt, re.I):
            out.add(int(m.group(1)))
        for sent in re.split(r"(?<=[.!?])\s+", txt):
            for pat in (r"\b(\d{1,2})\s+years?\s+(?:of\s+)?(?:marriage|married|together|wedded)",
                        r"\b(?:wife|husband|spouse|partner|companion)\s+of\s+(\d{1,2})\s+years",
                        r"\bmarried\s+(?:for\s+)?(\d{1,2})\s+years"):
                for m in re.finditer(pat, sent, re.I):
                    n = int(m.group(1))
                    other_first = re.search(r"predeceased|\blate\b|passed away|\bdied\b|\bdeath\b", sent, re.I)
                    stated_end = re.search(r"(?:passed away|died)\s+in\s+(19\d\d|20[0-2]\d)", sent, re.I)
                    if stated_end:
                        end = int(stated_end.group(1))
                    elif other["death_year"]:
                        end = min(deaths)
                    elif other_first:
                        continue
                    else:
                        end = person["death_year"]
                    if end and 1 <= n <= 80:
                        out.add(end - n)
    return sorted(out)


# ---------------------------------------------------------------- cache


def load_cache(cache_dir):
    rows, searched, truncated, accessed = {}, set(), set(), {}
    for f in sorted(glob.glob(os.path.join(cache_dir, "*.json"))):
        try:
            d = json.load(open(f))
        except ValueError:
            continue
        if d.get("table") != "weddings":
            continue
        tok = fold(d["token"]).replace(" ", "")
        searched.add(tok)
        if len(d["rows"]) >= 100:  # the site returns at most 100 rows per search
            truncated.add(tok)
        when = datetime.date.fromtimestamp(os.path.getmtime(f))
        for r in d["rows"]:
            rid = r.get("Id no")
            if not rid:
                continue
            if rid not in rows:
                rows[rid] = dict(r, _url=d["url"], _token=d["token"])
                accessed[rid] = when
    return rows, searched, truncated, accessed


def unknown_surname(s):
    return not s or set(s.strip()) <= set("_-?. ") or fold(s) in ("unknown", "")


def title(s):
    return " ".join(w[:1].upper() + w[1:].lower() if w.isupper() or w.islower() else w for w in s.split())


# ---------------------------------------------------------------- matching


def roles(rel, people):
    a, b = people[rel["person_a"]], people[rel["person_b"]]
    sa, sb = a["sex"], b["sex"]
    if sa == "M" and sb != "M":
        return [(a, b)]
    if sb == "M" and sa != "M":
        return [(b, a)]
    if sa == "F" and sb is None:
        return [(b, a)]
    if sb == "F" and sa is None:
        return [(a, b)]
    if sa is None and sb is None:
        if a["maiden_name"] and not b["maiden_name"]:
            return [(b, a)]
        if b["maiden_name"] and not a["maiden_name"]:
            return [(a, b)]
        return [(a, b), (b, a)]
    return []  # same sex: outside a historical marriage register


def groom_surnames(h, w):
    if h["surname"]:
        return surname_keys(h["surname"]), False
    if w["surname"] and (not w["maiden_name"] or surname_key(w["maiden_name"]) != surname_key(w["surname"])):
        return surname_keys(w["surname"]), True
    return [], False


def feasible(year, h, w):
    """Reject a marriage before either spouse was ~14, after 95, or after a death."""
    for p in (h, w):
        if p["birth_est"]:
            lo, hi = p["birth_est"]
            if year < lo + 14 - 1 or year > hi + 95:
                return False
        if p["death_year"] and year > p["death_year"]:
            return False
    return True


def maiden_relation(w, h, rec_bride_surname, rec_given=""):
    if unknown_surname(rec_bride_surname):
        return "none"
    rk = surname_keys(rec_bride_surname)
    if w["maiden_name"]:
        tk = surname_keys(w["maiden_name"])
        if set(rk) & set(tk):
            return "match"
        if set(tk) & {surname_key(t) for t in given_tokens(rec_given)}:
            return "in_given"  # "Lynn Theresa Cain SHERRARD": maiden name among her names, record surname a married name
        a, b = surname_key(w["maiden_name"]), surname_key(rec_bride_surname)
        if min(len(a), len(b)) >= 5 and edit_distance(a, b) <= 1:
            return "variant"
        return "differs"
    # Tree has no maiden name; her listed surname may be it when it isn't her husband's.
    if w["surname"] and h["surname"] and surname_key(w["surname"]) != surname_key(h["surname"]) \
            and set(rk) & set(surname_keys(w["surname"])):
        return "match"
    return "new"


def evaluate(row, h, w, obit_years):
    g = side_score(h["given_names"], h["nicks"], row.get("Groom given name"))
    b = side_score(w["given_names"], w["nicks"], row.get("Bride given name"))
    if g is None or b is None or g[0] < 1 or b[0] < 1:
        return None
    precision, years = parse_date(row.get("Wedding Date"))
    ok_years = [y for y in years if feasible(y, h, w)]
    year, date_ok = None, None
    if years:
        if ok_years:
            date_ok = True
            # A two-digit year: drop the 1800s when a 1900s reading fits; otherwise take the
            # century the obituaries' own marriage year points to, or leave the year open.
            if any(1900 <= y < 2000 for y in ok_years):
                ok_years = [y for y in ok_years if y >= 1900]
            near = [y for y in ok_years if any(abs(y - o) <= 2 for o in obit_years)]
            year = ok_years[0] if len(ok_years) == 1 else near[0] if len(near) == 1 else None
            if year is None:
                years = ok_years
        else:
            date_ok = False
            year = years[0] if len(years) == 1 else None
    maiden = maiden_relation(w, h, row.get("Bride surname"), row.get("Bride given name"))
    obit = None
    if obit_years and year:
        obit = "agrees" if any(abs(year - o) <= 2 for o in obit_years) else "disagrees"
    score = g[0] + b[0] + {"match": 4, "variant": 2, "in_given": 3, "new": 0, "none": 0, "differs": -4}[maiden]
    score += {"agrees": 3, "disagrees": -2, None: 0}[obit]
    aged = bool(date_ok and year and (h["birth_est"] or w["birth_est"]))
    if aged:
        score += 0.5
    return {"row": row, "groom": g, "bride": b, "maiden": maiden, "year": year, "years": years,
            "precision": precision, "date_ok": date_ok, "aged": aged, "obit": obit, "score": round(score, 2)}


def same_wedding(c1, c2):
    """Two transcriptions of one wedding (the database has duplicates)."""
    y1, y2 = c1["year"] or (c1["years"] or [None])[0], c2["year"] or (c2["years"] or [None])[0]
    if y1 and y2 and y1 != y2:
        return False
    s1, s2 = c1["row"].get("Bride surname"), c2["row"].get("Bride surname")
    if not unknown_surname(s1) and not unknown_surname(s2) and surname_key(s1) != surname_key(s2):
        return False
    return True


def cluster(cands):
    groups = []
    for c in sorted(cands, key=lambda c: -c["score"]):
        for g in groups:
            if same_wedding(g[0], c):
                g.append(c)
                break
        else:
            groups.append([c])
    return groups


def strong(side):
    score, matched, first = side
    return score >= 3 or (score >= 2 and first)


# ---------------------------------------------------------------- output helpers


def row_text(r):
    return (f"Id no {r.get('Id no')} | Groom: {r.get('Groom given name', '')} {r.get('Groom surname', '')} | "
            f"Bride: {r.get('Bride given name', '')} {r.get('Bride surname', '')} | "
            f"Wedding Date: {r.get('Wedding Date', '') or '(blank)'}")


def citation(r, accessed):
    groom = f"{r.get('Groom given name', '')} {title(r.get('Groom surname', ''))}".strip()
    bs = r.get("Bride surname", "")
    bride = f"{r.get('Bride given name', '')} {'' if unknown_surname(bs) else title(bs)}".strip()
    date = (r.get("Wedding Date") or "").strip() or "date not given"
    return (f'New Brunswick Genealogical Society, Miramichi Branch, "Research Database," weddings, record '
            f"{r['Id no']}, {groom} and {bride}, {date}; {r['_url']} (accessed {accessed:%-d %B %Y}).")


def person_view(p):
    lo = p["birth_est"]
    return {"id": p["id"], "name": p["display_name"], "given_names": p["given_names"], "surname": p["surname"],
            "maiden_name": p["maiden_name"], "nicknames": p["nicks"], "sex": p["sex"],
            "birth_year_est": (lo[0] if lo and lo[0] == lo[1] else f"{lo[0]}-{lo[1]}") if lo else None,
            "death_date": p["death_date"], "residence": p["residence"], "has_obituary": bool(p["obituary_id"])}


def cand_view(c, n_cluster):
    r = c["row"]
    return {"record_id": r["Id no"], "groom": f"{r.get('Groom given name', '')} {r.get('Groom surname', '')}".strip(),
            "bride": f"{r.get('Bride given name', '')} {r.get('Bride surname', '')}".strip(),
            "wedding_date": r.get("Wedding Date", ""), "year": c["year"], "possible_years": c["years"],
            "date_fits_ages": c["date_ok"], "maiden_name_vs_tree": c["maiden"], "obituary_year": c["obit"],
            "groom_name_fit": c["groom"][0], "bride_name_fit": c["bride"][0], "score": c["score"],
            "duplicate_records": n_cluster}


def excerpt(p, q, texts):
    """Sentences of each spouse's own notice that mention marriage or the other spouse."""
    out = []
    for person, other in ((p, q), (q, p)):
        txt = texts.get(person["obituary_id"]) if person["obituary_id"] else None
        if not txt:
            continue
        keys = [t for t in given_tokens(other["given_names"])[:1]] + ["married", "marriage", "wife", "husband", "daughter of", "son of", "born"]
        sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", txt)]
        pick = [s for s in sents[:2]] + [s for s in sents[2:] if any(k in fold(s) for k in keys)]
        out.append(f"[{person['display_name']}'s obituary] " + " ".join(dict.fromkeys(pick))[:900])
    return out


# ---------------------------------------------------------------- main


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tree", default=os.path.join(HERE, "work", "tree.db"))
    ap.add_argument("--cache", default=os.path.join(HERE, "work", "nbgs", "cache"))
    ap.add_argument("--out", default=os.path.join(HERE, "work", "nbgs"))
    ap.add_argument("--texts", help="SQLite file with obituaries(id, body_text), opened read-only, "
                    "when tree.db has stubs only (e.g. .wrangler/state/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite)")
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    people, rels, texts = load_tree(args.tree, args.texts)
    if not texts:
        sys.exit(f"nbgs_match: no obituary bodies loaded from {args.texts or args.tree} (obituaries.body_text is empty "
                 "or missing). Pass --texts <sqlite file with the bodies>; without them the queue has no excerpts "
                 "and obituary marriage years are not checked.")
    own_text = sum(1 for p in people.values() if p["obituary_id"] and p["obituary_id"] in texts)
    rows, searched, truncated, accessed = load_cache(args.cache)
    by_groom = collections.defaultdict(list)
    for r in rows.values():
        for k in surname_keys(r.get("Groom surname", "")):
            by_groom[k].append(r)

    def covered(keys_raw):
        toks = [fold(s).replace(" ", "") for s in keys_raw if s]
        if any(t in searched and t not in truncated for t in toks):
            return "complete"
        if any(t in searched for t in toks):
            return "truncated"
        return "not_searched"

    stats = collections.Counter()
    skip = collections.Counter()
    results = []  # (rel, h, w, kind, payload)
    for rel in rels:
        rid = rel_id(rel["person_a"], rel["person_b"], "spouse")
        rr = roles(rel, people)
        if not rr:
            skip["same-sex couple in tree"] += 1
            continue
        best = None
        for h, w in rr:
            if not given_tokens(h["given_names"]) or not given_tokens(w["given_names"]):
                continue
            keys, inferred = groom_surnames(h, w)
            if not keys:
                continue
            obit_years = obit_marriage_years(h, w, texts)
            cands = []
            for k in keys:
                for row in by_groom.get(k, []):
                    c = evaluate(row, h, w, obit_years)
                    if c and c["row"]["Id no"] not in {x["row"]["Id no"] for x in cands}:
                        cands.append(c)
            cov = covered([h["surname"] or (w["surname"] if inferred else None), w["maiden_name"]])
            entry = {"h": h, "w": w, "cands": cands, "coverage": cov, "obit_years": obit_years, "inferred": inferred}
            if best is None or max([c["score"] for c in cands] or [-99]) > max([c["score"] for c in best["cands"]] or [-99]):
                best = entry
        if best is None:
            skip["missing given name or husband's surname"] += 1
            continue
        stats["checked"] += 1
        stats["coverage:" + best["coverage"]] += 1
        results.append((rid, rel, best))

    # How many tree couples could each record belong to? (common names, duplicate people)
    claims = collections.defaultdict(dict)
    for rid, rel, e in results:
        for c in e["cands"]:
            if c["maiden"] != "differs" and strong(c["groom"]) and strong(c["bride"]) and c["date_ok"] is not False:
                claims[c["row"]["Id no"]][rid] = e

    def alike(p, q):
        """Two tree people who could be one person not yet merged (names fit both ways)."""
        if p["id"] == q["id"]:
            return True
        a = side_score(p["given_names"], p["nicks"], q["given_names"])
        b = side_score(q["given_names"], q["nicks"], p["given_names"])
        if not a or not b or a[0] < 2 or b[0] < 2:
            return False
        if p["maiden_name"] and q["maiden_name"] and not set(surname_keys(p["maiden_name"])) & set(surname_keys(q["maiden_name"])):
            return False
        return True

    def one_couple(record_id):
        """Every tree couple claiming this record has the same names: probably one couple, unmerged."""
        es = list(claims.get(record_id, {}).values())
        return all(alike(x["h"], y["h"]) and alike(x["w"], y["w"]) for i, x in enumerate(es) for y in es[i + 1:])

    # Judging decisions already made.
    amb_root = os.path.join(args.out, "wedding_ambiguous")
    judged, in_progress = {}, set()
    claimed_shards = glob.glob(os.path.join(amb_root, "claimed", "*.jsonl"))
    outs = lambda f: os.path.join(amb_root, "out", os.path.basename(f)[:-6] + ".json")
    # Oldest answer first, so a couple asked again later takes its newest decision.
    claimed_shards.sort(key=lambda f: os.path.getmtime(outs(f)) if os.path.exists(outs(f)) else 0)
    for f in claimed_shards:
        outf = os.path.join(amb_root, "out", os.path.basename(f)[:-6] + ".json")
        items = [json.loads(l) for l in open(f) if l.strip()]
        dec = []
        if os.path.exists(outf):
            try:
                dec = json.load(open(outf))
            except ValueError:
                dec = []
        dmap = {d.get("id"): d for d in dec if isinstance(d, dict)}
        for it in items:
            if it["id"] in dmap:
                judged[it["id"]] = (dmap[it["id"]], {c["record_id"] for c in it["candidates"]}
                                    | {d for c in it["candidates"] for d in c.get("duplicate_record_ids", [])})
            elif it["id"] not in judged:
                in_progress.add(it["id"])

    evidence, conflicts, ambiguous = [], [], []
    reasons = collections.Counter()

    def accept(rid, rel, e, c, basis, group):
        r = c["row"]
        precision = c["precision"]
        bs = r.get("Bride surname")
        evidence.append({
            "rel_id": rid, "person_a": rel["person_a"], "person_b": rel["person_b"], "verdict": "supports",
            "citation": citation(r, accessed[r["Id no"]]), "url": r["_url"], "quote": row_text(r),
            "source_class": "derivative", "information": "primary" if precision == "day" else "undetermined",
            "evidence": "direct",
            "maiden_name_found": e["w"]["maiden_name"] if c["maiden"] == "in_given" else None if unknown_surname(bs) else title(bs),
            "marriage_year": c["year"],
            # extra fields (the evidence-model ingest may ignore them)
            "marriage_year_candidates": c["years"] if c["year"] is None else [c["year"]],
            "source_type": "other", "record_id": r["Id no"], "also_records": [x["row"]["Id no"] for x in group[1:]],
            "husband_id": e["h"]["id"], "wife_id": e["w"]["id"], "basis": basis, "match_score": c["score"],
            "maiden_vs_tree": c["maiden"], "obituary_year": c["obit"],
        })

    def conflict(rid, rel, e, c, kind, note, basis):
        r = c["row"]
        conflicts.append({
            "rel_id": rid, "person_a": rel["person_a"], "person_b": rel["person_b"], "conflict": kind,
            "note": note, "husband": person_view(e["h"]), "wife": person_view(e["w"]),
            "record": cand_view(c, 1), "citation": citation(r, accessed[r["Id no"]]), "url": r["_url"],
            "quote": row_text(r), "source_class": "derivative", "evidence": "direct", "basis": basis,
            "maiden_name_found": None if unknown_surname(r.get("Bride surname")) else title(r["Bride surname"]),
            "marriage_year": c["year"],
        })

    def queue(rid, rel, e, groups, reason):
        cands = [cand_view(g[0], len(g)) | {"duplicate_record_ids": [x["row"]["Id no"] for x in g[1:]]}
                 for g in groups[:8]]
        iid = "w_" + rid[2:]
        recs = {c["record_id"] for c in cands} | {d for c in cands for d in c["duplicate_record_ids"]}
        if iid in judged:
            dec, seen = judged[iid]
            d = dec.get("decision")
            pick = [g for g in groups if g[0]["row"]["Id no"] == dec.get("record_id")
                    or dec.get("record_id") in [x["row"]["Id no"] for x in g]]
            if d == "match" and pick and (dec.get("confidence") or 0) >= 0.7:
                accept(rid, rel, e, pick[0][0], "judged: " + str(dec.get("reason", ""))[:300], pick[0])
                return "judged_match"
            if d == "conflict" and pick and (dec.get("confidence") or 0) >= 0.7:
                conflict(rid, rel, e, pick[0][0], "judged", str(dec.get("reason", ""))[:500], "judged")
                return "judged_conflict"
            if d in ("no_match", "unsure") and recs <= seen:
                return "judged_" + d
            # otherwise new candidates appeared since the judgment: ask again
        if iid in in_progress:
            return "in_progress"
        ambiguous.append({
            "id": iid, "rel_id": rid, "reason": reason, "qualifier": rel["qualifier"],
            "husband": person_view(e["h"]), "wife": person_view(e["w"]),
            "husband_surname_from_wife": e["inferred"],
            "marriage_years_from_obituaries": e["obit_years"],
            "candidates": cands,
            "name_frequency": {"weddings_with_compatible_groom": len({c["row"]["Id no"] for c in e["cands"] if c["groom"][0] >= 1})},
            "excerpts": excerpt(e["h"], e["w"], texts),
        })
        return "ambiguous"

    def dup_note(dup, others):
        return f"; record also fits {len(others)} other tree couple(s) with the same names (probably unmerged duplicates)" if dup else ""

    outcome = {}
    for rid, rel, e in results:
        cands = e["cands"]
        usable = [c for c in cands if c["date_ok"] is not False and c["maiden"] != "differs"]
        groups = cluster(usable)
        n_groom = len(cluster([c for c in cands if c["groom"][0] >= 2]))  # distinct weddings of a same-named groom
        top = groups[0] if groups else None
        second = groups[1][0]["score"] if len(groups) > 1 else None
        res = None
        if top:
            c = top[0]
            margin_ok = second is None or c["score"] - second >= 3
            others = set(claims.get(c["row"]["Id no"], {})) - {rid}
            dup = bool(others) and one_couple(c["row"]["Id no"])
            shared = bool(others) and not dup
            sg, sb = strong(c["groom"]), strong(c["bride"])
            if c["maiden"] in ("match", "variant", "in_given") and sg and sb and margin_ok and not shared:
                accept(rid, rel, e, c, f"names and maiden name agree ({c['maiden']})" + dup_note(dup, others), top)
                res = "matched"
            elif c["maiden"] in ("new", "none") and sg and sb and margin_ok and not shared and (
                    c["obit"] == "agrees"
                    or (n_groom <= 2 and c["groom"][2] and c["bride"][2] and (
                        c["groom"][0] + c["bride"][0] >= 8
                        or (c["groom"][0] + c["bride"][0] >= 6 and (c["maiden"] == "new" or c["aged"]))))):
                accept(rid, rel, e, c, "names agree, only wedding of a groom of that name"
                       + (", obituary marriage year agrees" if c["obit"] == "agrees" else "")
                       + (", date fits their ages" if c["aged"] else "") + dup_note(dup, others), top)
                res = "matched"
            elif c["score"] >= 3:
                why = ("record also fits another tree couple" if shared else
                       "two or more weddings fit about equally" if not margin_ok else
                       "a given name fits only loosely" if not (sg and sb) else
                       "common groom name and no maiden name to confirm")
                res = queue(rid, rel, e, groups, why)
                reasons[why] += 1
        if res is None:
            # Strong names but the maiden name or chronology disagrees.
            hard = [c for c in cands if strong(c["groom"]) and strong(c["bride"]) and c["groom"][0] >= 3 and c["bride"][0] >= 3]
            hard = [c for c in hard if not set(claims.get(c["row"]["Id no"], {})) - {rid}]  # not another couple's wedding
            md = [c for c in hard if c["maiden"] == "differs" and c["date_ok"] is not False]
            dt = [c for c in hard if c["maiden"] in ("match", "variant", "in_given") and c["date_ok"] is False]
            firsts = lambda c: c["groom"][2] and c["bride"][2]
            if md and n_groom <= 2 and firsts(md[0]) and (md[0]["obit"] == "agrees" or md[0]["groom"][0] + md[0]["bride"][0] >= 7):
                c = md[0]
                age = ""
                if c["year"] and e["w"]["birth_est"]:
                    a = c["year"] - e["w"]["birth_est"][1]
                    age = f" She was about {a} at this wedding{', so a previous married name is likely' if a >= 35 else ''}."
                conflict(rid, rel, e, c, "maiden_name",
                         f"Record gives the bride's surname as {title(c['row']['Bride surname'])}; the tree has "
                         f"{e['w']['maiden_name']}.{age} Possible explanations: a different couple with the same names, "
                         f"a previous married name (a widow remarrying), or a wrong maiden name in the tree.", "rule")
                res = "conflict"
            elif dt:
                c = dt[0]
                conflict(rid, rel, e, c, "chronology",
                         f"Names and maiden name agree but the date {c['row'].get('Wedding Date')} does not fit the "
                         f"tree's dates (birth ~{person_view(e['h'])['birth_year_est']} / ~{person_view(e['w'])['birth_year_est']}, "
                         f"death {e['h']['death_date']} / {e['w']['death_date']}). Possibly a same-named parent couple, "
                         f"a transcription error, or a wrong date in the tree.", "rule")
                res = "conflict"
            elif md or dt:
                res = queue(rid, rel, e, cluster(md + dt), "strong names but maiden name or date disagrees")
                reasons["strong names but maiden name or date disagrees"] += 1
            else:
                res = "no_match"
        outcome[rid] = (res, e)
        stats[res] += 1

    # ---- write outputs
    os.makedirs(args.out, exist_ok=True)
    evidence.sort(key=lambda x: x["rel_id"])
    conflicts.sort(key=lambda x: x["rel_id"])
    json.dump(evidence, open(os.path.join(args.out, "wedding_evidence.json"), "w"), indent=1, ensure_ascii=False)
    json.dump(conflicts, open(os.path.join(args.out, "wedding_conflicts.json"), "w"), indent=1, ensure_ascii=False)
    accepted = {x["rel_id"]: x for x in evidence}
    dups = []
    for record_id, cl in sorted(claims.items()):
        acc = [rid for rid in cl if rid in accepted and accepted[rid]["record_id"] == record_id]
        if len(acc) > 1:
            dups.append({"record_id": record_id, "couples": [
                {"rel_id": rid, "husband": cl[rid]["h"]["id"], "husband_name": cl[rid]["h"]["display_name"],
                 "wife": cl[rid]["w"]["id"], "wife_name": cl[rid]["w"]["display_name"]} for rid in sorted(acc)]})
    json.dump(dups, open(os.path.join(args.out, "wedding_duplicate_couples.json"), "w"), indent=1, ensure_ascii=False)
    stats["duplicate_groups"] = len(dups)
    qdir = os.path.join(amb_root, "queue")
    os.makedirs(qdir, exist_ok=True)
    for f in glob.glob(os.path.join(qdir, "*.jsonl")):
        os.remove(f)
    ambiguous.sort(key=lambda x: x["id"])
    taken = {os.path.basename(f) for f in glob.glob(os.path.join(amb_root, "claimed", "*.jsonl"))}
    n, shard_no = 0, 0
    while n < len(ambiguous):
        shard_no += 1
        name = f"w{shard_no:03d}.jsonl"
        if name in taken:
            continue
        with open(os.path.join(qdir, name), "w") as f:
            for it in ambiguous[n:n + SHARD]:
                f.write(json.dumps(it, ensure_ascii=False) + "\n")
        n += SHARD

    loaded = {"texts": len(texts), "people_with_own_text": own_text, "people": len(people),
              "queue_with_excerpts": sum(1 for a in ambiguous if a["excerpts"])}
    report(args, stats, skip, reasons, evidence, conflicts, ambiguous, outcome, rows, searched, truncated, loaded)
    print(json.dumps({k: v for k, v in sorted(stats.items())}), f"evidence={len(evidence)} conflicts={len(conflicts)} "
          f"ambiguous={len(ambiguous)} rows={len(rows)} searches={len(searched)} truncated={len(truncated)} "
          f"texts={loaded['texts']} people_with_own_text={own_text} queue_with_excerpts={loaded['queue_with_excerpts']}")


def decade(y):
    return f"{y // 10 * 10}s" if y else "unknown"


def report(args, stats, skip, reasons, evidence, conflicts, ambiguous, outcome, rows, searched, truncated, loaded):
    rng = random.Random(args.seed)
    L = [f"# NBGS wedding matches — {datetime.date.today():%Y-%m-%d}", "",
         "Generated by `family/nbgs_match.py` from the cached NBGS Miramichi Branch wedding searches "
         "(no live queries). Re-run as the cache fills.", "",
         "## Inputs", "",
         f"- Obituary texts loaded: {loaded['texts']}; people with their own obituary text: "
         f"{loaded['people_with_own_text']} of {loaded['people']}; queue items with excerpts: "
         f"{loaded['queue_with_excerpts']} of {len(ambiguous)}.",
         f"- Wedding searches cached: {len(searched)} surname tokens, {len(rows)} distinct records.",
         f"- Searches that hit the site's 100-row cap (results truncated, so \"no match\" means little): "
         f"{len(truncated)} — {', '.join(sorted(truncated)) or 'none'}.", "",
         "## Couples", "",
         "| | count |", "|---|---:|",
         f"| spouse relationships in tree | {stats['checked'] + sum(skip.values())} |"]
    for k, v in skip.most_common():
        L.append(f"| skipped: {k} | {v} |")
    L += [f"| **checked** | {stats['checked']} |",
          f"| – surname searched, full results | {stats['coverage:complete']} |",
          f"| – surname searched, truncated at 100 | {stats['coverage:truncated']} |",
          f"| – surname not yet searched (rows only via other searches) | {stats['coverage:not_searched']} |",
          f"| **matched** (evidence) | {len(evidence)} |",
          f"| – of which applied from judging | {stats['judged_match']} |",
          f"| **conflicts** | {len(conflicts)} |",
          f"| groups of tree couples matched to one record (probable unmerged duplicates, `wedding_duplicate_couples.json`) | {stats['duplicate_groups']} |",
          f"| **ambiguous** (queued for judging) | {len(ambiguous)} |",
          f"| judged no match / unsure | {stats['judged_no_match']} / {stats['judged_unsure']} |",
          f"| in progress (claimed, not yet answered) | {stats['in_progress']} |",
          f"| no candidate record | {stats['no_match']} |", ""]
    nm = sum(1 for r, (res, e) in outcome.items() if res == "no_match" and e["coverage"] == "complete")
    L += [f"Of the couples with no candidate, {nm} had a fully searched surname (negative evidence is only "
          "meaningful for these, and only for marriages the society transcribed).", "",
          "Queue reasons: " + "; ".join(f"{k} {v}" for k, v in reasons.most_common()) + ".", "",
          "## By decade of marriage (record date)", "", "| decade | matched | conflicts | ambiguous (top candidate) |",
          "|---|---:|---:|---:|"]
    dm = collections.Counter(decade(e["marriage_year"]) for e in evidence)
    dc = collections.Counter(decade(c["marriage_year"]) for c in conflicts)
    da = collections.Counter(decade(a["candidates"][0]["year"]) for a in ambiguous if a["candidates"])
    for d in sorted(set(dm) | set(dc) | set(da), key=lambda d: (d == "unknown", d)):
        L.append(f"| {d} | {dm[d]} | {dc[d]} | {da[d]} |")
    found = sum(1 for e in evidence if e["maiden_name_found"] and e["maiden_vs_tree"] == "new")
    L += ["", "Year `unknown`: no date in the record, or a two-digit year (`15-Jun-05`) that the tree's dates can't place "
          "in the 1900s or 2000s (`marriage_year_candidates` keeps both).",
          "", f"Maiden names the tree lacked, supplied by a matched record: {found}. "
          f"Matches where the obituaries' own marriage year agrees: {sum(1 for e in evidence if e['obituary_year'] == 'agrees')}.", "",
          "## Spot check: 20 random matches", ""]
    for e in rng.sample(evidence, min(20, len(evidence))):
        L.append(f"- `{e['rel_id']}` {e['person_a']} + {e['person_b']} — {e['quote']} — basis: {e['basis']}; "
                 f"maiden {e['maiden_vs_tree']}, year {e['marriage_year']}")
    L += ["", "## Spot check: 10 conflicts", ""]
    for c in rng.sample(conflicts, min(10, len(conflicts))):
        L.append(f"- `{c['rel_id']}` {c['husband']['name']} + {c['wife']['name']} — {c['quote']} — {c['conflict']}: {c['note']}")
    L.append("")
    open(os.path.join(args.out, "wedding-report.md"), "w").write("\n".join(L))


if __name__ == "__main__":
    main()
