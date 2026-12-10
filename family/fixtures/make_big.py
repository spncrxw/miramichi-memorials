"""Write family/fixtures/big.sql: a large fictional family for trying the
expandable tree's shape on a big branch (local D1 only, never production).

  Patrick Comeau (p_fx_bg_patrick), with
  - a full five-generation pedigree above him (62 ancestors, every couple
    married), one possible and one unproven link among them;
  - four brothers and sisters;
  - wife Louise: eleven children; former wife Diane: two; and one child
    whose mother is not named (a third family under one person);
  - grandchildren: Marc (eldest) has ten, Paul has fourteen, so on
    Patrick's own page there are more than 30 and they start closed; Anne
    has three, and her daughter Chloé has two (great-grandchildren); Luc
    has a wife and a former wife, with children by each.

Every name and date is invented. Ids are p_fx_bg_*, so seed.sql's cleanup
removes them too. Loaded after seed.sql by load.sh.

usage: python3 -I family/fixtures/make_big.py
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
AT = "2026-12-01T00:00:00Z"

people = []  # (id, display, given, surname, maiden, sex, born, died, deceased)
rels = []  # (a, b, type, qualifier, status, proof_level)


def q(v):
    return "NULL" if v is None else "'" + str(v).replace("'", "''") + "'"


def add(pid, given, surname, sex, born=None, died=None, maiden=None):
    display = f"{given} ({maiden}) {surname}" if maiden and maiden != surname else f"{given} {surname}"
    deceased = 1 if died else (1 if born and int(born) < 1930 else 0)
    people.append((pid, display, given, surname, maiden, sex, born, died, deceased))
    return pid


def parent(a, b, level=None, qualifier=None):
    rels.append((a, b, "parent", qualifier, "possible" if level == "possible" else "confirmed", level))


def spouse(a, b, level=None, qualifier=None):
    a, b = min(a, b), max(a, b)
    rels.append((a, b, "spouse", qualifier, "confirmed", level))


MEN = ["Joseph", "Pierre", "Jean", "Louis", "François", "Michel", "André", "Henri", "Albert", "Georges",
       "Arthur", "Émile", "Léon", "Alphonse", "Napoléon", "Hilaire", "Fidèle", "Placide", "Thaddée",
       "Olivier", "Damien", "Sylvain", "Vital", "Raymond", "Edmond", "Ovide", "Cyprien", "Basile",
       "Laurent", "Anselme", "Isidore", "Prosper"]
WOMEN = ["Marie", "Anne", "Marguerite", "Madeleine", "Élise", "Rose", "Cécile", "Agnès", "Blanche",
         "Hélène", "Claire", "Odile", "Philomène", "Euphémie", "Sophie", "Adèle", "Victoire", "Henriette",
         "Lucie", "Delphine", "Rosalie", "Esther", "Judith", "Pélagie", "Brigitte", "Monique", "Gertrude",
         "Clotilde", "Félicité", "Josephte", "Apolline", "Scholastique"]
SURNAMES = ["Comeau", "Doiron", "Gallant", "Robichaud", "Arsenault", "Poirier", "LeBlanc", "Savoie",
            "Cormier", "Richard", "Landry", "Thibodeau", "Babineau", "Maillet", "Bourque", "Daigle",
            "Hébert", "Léger", "Goguen", "Belliveau", "Melanson", "Doucet", "Thériault", "Chiasson",
            "Boudreau", "Haché", "Mallais", "Vienneau", "Losier", "Benoit", "Allain", "Caissie"]

# --- the pedigree: path 'f'/'m' from Patrick (e.g. 'fm' = father's mother) -----
focus = add("p_fx_bg_patrick", "Patrick", "Comeau", "M", "1940", "2010")
n = {"m": 0, "w": 0, "s": 1}


def ancestors(child, path, surname, born):
    if len(path) == 5:
        return
    i = len(path)
    fid = f"p_fx_bg_a_{path}f"
    mid = f"p_fx_bg_a_{path}m"
    msurname = SURNAMES[n["s"] % len(SURNAMES)]
    n["s"] += 1
    add(fid, MEN[n["m"] % len(MEN)], surname, "M", str(born - 28), str(born + 40))
    add(mid, WOMEN[n["w"] % len(WOMEN)], surname, "F", str(born - 25), str(born + 45), maiden=msurname)
    n["m"] += 1
    n["w"] += 1
    level = "proven" if i == 0 else "possible" if path == "mf" else "unproven" if path == "ffm" else None
    parent(fid, child, level)
    parent(mid, child, "possible" if path == "mf" else None)
    spouse(fid, mid)
    ancestors(fid, path + "f", surname, born - 28)
    ancestors(mid, path + "m", msurname, born - 25)


ancestors(focus, "", "Comeau", 1940)

# --- brothers and sisters ---------------------------------------------------
for i, (g, sex, born) in enumerate([("Yvette", "F", "1936"), ("Gérard", "M", "1938"), ("Rita", "F", "1943"), ("Bernard", "M", "1947")]):
    sid = add(f"p_fx_bg_sib{i + 1}", g, "Comeau", sex, born, "2015" if i < 2 else None)
    parent("p_fx_bg_a_f", sid)
    parent("p_fx_bg_a_m", sid, "possible" if i == 3 else None)

# --- marriages and children -------------------------------------------------
louise = add("p_fx_bg_louise", "Louise", "Comeau", "F", "1942", "2019", maiden="Arsenault")
diane = add("p_fx_bg_diane", "Diane", "Gallant", "F", "1945")
spouse(focus, louise, "proven")
spouse(focus, diane, None, "former")

KIDS = [  # (key, given, sex, born, mother)
    ("marc", "Marc", "M", "1962", louise), ("anne", "Anne", "F", "1963", louise),
    ("paul", "Paul", "M", "1964", louise), ("luc", "Luc", "M", "1966", louise),
    ("julie", "Julie", "F", "1967", louise), ("rene", "René", "M", "1969", louise),
    ("sylvie", "Sylvie", "F", "1970", louise), ("denis", "Denis", "M", "1972", louise),
    ("lise", "Lise", "F", "1974", louise), ("guy", "Guy", "M", "1976", louise),
    ("nicole", "Nicole", "F", "1979", louise),
    ("eric", "Éric", "M", "1983", diane), ("manon", "Manon", "F", "1985", diane),
    ("kevin", "Kevin", "M", "1988", None),
]
for key, given, sex, born, mother in KIDS:
    kid = add(f"p_fx_bg_{key}", given, "Comeau", sex, born)
    parent(focus, kid, "possible" if key == "kevin" else None)
    if mother:
        parent(mother, kid)

# Spouses for most of the children.
for key, given, surname, sex in [("marc", "Diane", "Poirier", "F"), ("anne", "Robert", "Doiron", "M"),
                                 ("paul", "Carole", "Landry", "F"), ("luc", "Nathalie", "Cormier", "F"),
                                 ("julie", "Martin", "Richard", "M"), ("sylvie", "Alain", "Bourque", "M"),
                                 ("lise", "Gilles", "Daigle", "M")]:
    sp = add(f"p_fx_bg_{key}_sp", given, surname, sex, None)
    spouse(f"p_fx_bg_{key}", sp)
luc_ex = add("p_fx_bg_luc_ex", "Chantal", "Léger", "F")
spouse("p_fx_bg_luc", luc_ex, "possible", "former")

GRAND_M = ["Daniel", "Simon", "Mathieu", "Alexandre", "Olivier", "Samuel", "Gabriel", "Nicolas"]
GRAND_F = ["Isabelle", "Mélanie", "Chloé", "Émilie", "Valérie", "Geneviève", "Caroline", "Josée"]


def children(key, count, other, start, step=2):
    out = []
    for i in range(count):
        sex = "F" if i % 2 else "M"
        given = (GRAND_F if sex == "F" else GRAND_M)[(i // 2 + len(key)) % 8]
        gid = add(f"p_fx_bg_{key}_c{i + 1:02d}", given, "Comeau" if key != "anne" else "Doiron", sex, str(start + i * step))
        parent(f"p_fx_bg_{key}", gid)
        if other:
            parent(other, gid)
        out.append(gid)
    return out


children("marc", 10, "p_fx_bg_marc_sp", 1984, 1)
children("paul", 14, "p_fx_bg_paul_sp", 1986, 1)
anne_kids = children("anne", 3, "p_fx_bg_anne_sp", 1985)
children("luc", 2, "p_fx_bg_luc_sp", 1995)
lk = add("p_fx_bg_luc_c9", "Jacob", "Léger", "M", "1990")
parent("p_fx_bg_luc", lk)
parent(luc_ex, lk)
# Anne's daughter Chloé married and had two children.
chloe = anne_kids[1]
cs = add("p_fx_bg_chloe_sp", "Ryan", "Murray", "M")
spouse(chloe, cs)
for i, g in enumerate(["Ava", "Noah"]):
    gg = add(f"p_fx_bg_chloe_c{i + 1}", g, "Murray", "F" if i == 0 else "M", str(2012 + i * 2))
    parent(chloe, gg)
    parent(cs, gg)

out = [
    "-- Generated by family/fixtures/make_big.py. Do not edit.",
    "-- A large fictional family for the expandable tree (local D1 only). Run after seed.sql.",
    "INSERT INTO people (id, display_name, given_names, surname, maiden_name, nicknames, sex, birth_date, birth_place, death_date, death_place, residence, is_deceased, obituary_id, updated_at) VALUES",
    ",\n".join(
        f"({q(p[0])}, {q(p[1])}, {q(p[2])}, {q(p[3])}, {q(p[4])}, NULL, {q(p[5])}, {q(p[6])}, NULL, {q(p[7])}, NULL, NULL, {p[8]}, NULL, {q(AT)})"
        for p in people
    ) + ";",
    "INSERT INTO relationships (person_a, person_b, type, qualifier, confidence, status, evidence, rel_id, proof_level, proof_argument) VALUES",
    ",\n".join(
        f"({q(a)}, {q(b)}, {q(t)}, {q(qual)}, {0.5 if st == 'possible' else 0.9}, {q(st)}, '[]', {q('r_bg_' + str(i))}, {q(level)}, NULL)"
        for i, (a, b, t, qual, st, level) in enumerate(rels)
    ) + ";",
]
with open(os.path.join(HERE, "big.sql"), "w") as f:
    f.write("\n".join(out) + "\n")
print(f"wrote big.sql: {len(people)} people, {len(rels)} relationships")
