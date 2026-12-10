"""Write family/fixtures/evidence.sql: rel_id, proof level, proof argument and
relationship_evidence rows for the fictional fixture in seed.sql
(migrations/0005_relationship_evidence.sql). Levels follow the resolver's
rules (family/resolver/README.md#evidence): every level appears at least once,
plus one external record and one disproven link, for UI work.

usage: python3 -I family/fixtures/make_evidence.py
"""
import hashlib
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = "https://miramichimemorials.ca"
AT = "2026-12-01T00:00:00Z"
HOME = "Riverbend Funeral Home (fixture)"
NOTICES = {  # id: (name, died, posted)
    "fixture-donald": ('Donald "Donnie" MacTavish', "3 March 2008", "4 March 2008"),
    "fixture-ruth": ("Ruth Ward", "9 October 2015", "10 October 2015"),
    "fixture-helen": ("Helen MacTavish", "21 May 2019", "22 May 2019"),
    "fixture-james": ('James "Jim" MacTavish', "30 August 2020", "31 August 2020"),
}


def rel_id(a, b, t):
    return "r_" + hashlib.sha256(f"{a}|{b}|{t}".encode()).hexdigest()[:16]


def q(v):
    return "NULL" if v is None else "'" + str(v).replace("'", "''") + "'"


def cite(o):
    name, died, posted = NOTICES[o]
    return f"{HOME} (Miramichi, New Brunswick), obituary of {name}, died {died}, posted {posted}; online copy, Miramichi Memorials ({SITE}/obituary/{o})."


D, I = "direct", "indirect"
P, S = "primary", "secondary"
# (a, b, type, level, argument, [(obituary, quote, evidence, information, verdict)])
RELS = [
    ("p_fx_angus", "p_fx_donald", "parent", "probable", None, [("fixture-donald", "…he was the son of the late Angus and Flora (Doucet) MacTavish…", D, S, "supports")]),
    ("p_fx_flora", "p_fx_donald", "parent", "probable", None, [("fixture-donald", "…he was the son of the late Angus and Flora (Doucet) MacTavish…", D, S, "supports")]),
    ("p_fx_angus", "p_fx_ruth", "parent", "probable", None, [("fixture-ruth", "…She was the daughter of the late Angus and Flora MacTavish…", D, S, "supports")]),
    ("p_fx_flora", "p_fx_ruth", "parent", "probable", None, [("fixture-ruth", "…She was the daughter of the late Angus and Flora MacTavish…", D, S, "supports")]),
    ("p_fx_remi", "p_fx_marie", "parent", "possible", None, [("fixture-james", "[as extracted] grandparents: Rémi and Yvonne Savoie", I, S, "supports")]),
    ("p_fx_yvonne", "p_fx_marie", "parent", "possible", None, [("fixture-james", "[as extracted] grandparents: Rémi and Yvonne Savoie", I, S, "supports")]),
    ("p_fx_remi", "p_fx_alcide", "parent", "possible", None, [("fixture-james", "[as extracted] uncle: Alcide Savoie", I, S, "supports")]),
] + [
    ("p_fx_donald", f"p_fx_{c}", "parent", "probable", None, [
        ("fixture-donald", "…his children John (Linda) of Moncton, Mary-Ellen Lynch (Peter) of Newcastle, James (Carol) of Chatham, Anne (Dale Kingston) of Halifax, Robert of Loggieville, Catherine Daley of Nelson and Michael of Miramichi…", D, P, "supports"),
        ("fixture-james", "…his siblings John, Mary-Ellen, Anne, Robert, Catherine and Michael. He was predeceased by his parents Donald and Marie MacTavish…", I, S, "supports"),
    ]) for c in ["john", "maryellen", "anne", "robert", "catherine"]
] + [
    ("p_fx_donald", "p_fx_james", "parent", "proven", None, [
        ("fixture-donald", "…his children John (Linda) of Moncton, Mary-Ellen Lynch (Peter) of Newcastle, James (Carol) of Chatham…", D, P, "supports"),
        ("fixture-james", "…He was predeceased by his parents Donald and Marie MacTavish…", D, S, "supports"),
    ]),
    ("p_fx_donald", "p_fx_michael", "parent", "probable", None, [
        ("fixture-donald", "…Catherine Daley of Nelson and Michael of Miramichi…", D, P, "supports"),
        ("fixture-helen", "…She was predeceased by her husband Donald MacTavish. She is survived by her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi…", I, P, "supports"),
    ]),
    ("p_fx_donald", "p_fx_kevin", "parent", "probable", None, [("fixture-donald", "…his stepson Kevin Hachey…", D, P, "supports")]),
    ("p_fx_marie", "p_fx_james", "parent", "probable", None, [("fixture-james", "…He was predeceased by his parents Donald and Marie MacTavish…", D, S, "supports")]),
] + [
    ("p_fx_marie", f"p_fx_{c}", "parent", "probable",
     "Probable by correlation: notice fixture-james names this parent as the parent of siblings listed together. No conflicting evidence.", [
        ("fixture-james", "…his siblings John, Mary-Ellen, Anne, Robert, Catherine and Michael. He was predeceased by his parents Donald and Marie MacTavish…", I, S, "supports"),
    ]) for c in ["john", "maryellen", "anne", "robert", "catherine"]
] + [
    ("p_fx_helen", "p_fx_michael", "parent", "probable", None, [("fixture-helen", "…her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi…", D, P, "supports")]),
    ("p_fx_helen", "p_fx_kevin", "parent", "probable", None, [("fixture-helen", "…her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi…", D, P, "supports")]),
    ("p_fx_gerald", "p_fx_kevin", "parent", "probable", None, [("fixture-helen", "…the father of her eldest son, Gerald Hachey…", D, P, "supports")]),
] + [
    (p, c, "parent", "possible", None, [("fixture-donald", "[as extracted] grandchildren: Sarah, Ian, Owen and Kate", I, P, "supports")])
    for p, c in [("p_fx_john", "p_fx_sarah"), ("p_fx_john", "p_fx_ian"), ("p_fx_linda", "p_fx_sarah"), ("p_fx_linda", "p_fx_ian"),
                 ("p_fx_maryellen", "p_fx_owen"), ("p_fx_maryellen", "p_fx_kate"), ("p_fx_peter", "p_fx_owen"), ("p_fx_peter", "p_fx_kate")]
] + [
    ("p_fx_james", "p_fx_liam", "parent", "probable", None, [("fixture-james", "…his children Liam (mother Denise Arsenault) and Emma…", D, P, "supports")]),
    ("p_fx_james", "p_fx_emma", "parent", "probable", None, [("fixture-james", "…his children Liam (mother Denise Arsenault) and Emma…", D, P, "supports")]),
    ("p_fx_james", "p_fx_tyler", "parent", "probable", None, [("fixture-james", "…his stepson Tyler Bowes…", D, P, "supports")]),
    ("p_fx_denise", "p_fx_liam", "parent", "probable", None, [("fixture-james", "…his children Liam (mother Denise Arsenault) and Emma…", D, P, "supports")]),
    ("p_fx_carol", "p_fx_emma", "parent", "possible", None, [("fixture-james", "…He is survived by his wife Carol; his children Liam (mother Denise Arsenault) and Emma…", I, P, "supports")]),
    ("p_fx_carol", "p_fx_tyler", "parent", "possible", None, [("fixture-james", "…his wife Carol; … his stepson Tyler Bowes…", I, P, "supports")]),
    # spouses
    ("p_fx_angus", "p_fx_flora", "spouse", "proven", None, [
        ("fixture-donald", "…the son of the late Angus and Flora (Doucet) MacTavish…", D, S, "supports"),
        ("fixture-ruth", "…the daughter of the late Angus and Flora MacTavish…", D, S, "supports"),
    ]),
    ("p_fx_remi", "p_fx_yvonne", "spouse", "possible", None, [("fixture-james", "[as extracted] grandparents: Rémi and Yvonne Savoie", I, S, "supports")]),
    ("p_fx_donald", "p_fx_marie", "spouse", "proven", None, [
        ("fixture-donald", "…He was predeceased by his first wife Marie (Savoie) MacTavish.", D, P, "supports"),
        ("fixture-james", "…He was predeceased by his parents Donald and Marie MacTavish.", D, S, "supports"),
    ]),
    ("p_fx_donald", "p_fx_helen", "spouse", "proven", None, [
        ("fixture-donald", "…He is survived by his wife Helen (Gallant)…", D, P, "supports"),
        ("fixture-helen", "…She was predeceased by her husband Donald MacTavish…", D, P, "supports"),
    ]),
    ("p_fx_helen", "p_fx_gerald", "spouse", "possible", None, [("fixture-helen", "…the father of her eldest son, Gerald Hachey.", I, P, "supports")]),
    ("p_fx_john", "p_fx_linda", "spouse", "probable", None, [("fixture-donald", "…his children John (Linda) of Moncton…", D, P, "supports")]),
    ("p_fx_maryellen", "p_fx_peter", "spouse", "probable", None, [("fixture-donald", "…Mary-Ellen Lynch (Peter) of Newcastle…", D, P, "supports")]),
    ("p_fx_james", "p_fx_carol", "spouse", "proven", None, [
        ("fixture-donald", "…James (Carol) of Chatham…", D, P, "supports"),
        ("fixture-james", "…He is survived by his wife Carol…", D, P, "supports"),
    ]),
    ("p_fx_james", "p_fx_denise", "spouse", "possible", None, [("fixture-james", "…his children Liam (mother Denise Arsenault) and Emma…", I, P, "supports")]),
    ("p_fx_anne", "p_fx_dale", "spouse", "probable", None, [("fixture-donald", "…Anne (Dale Kingston) of Halifax…", D, P, "supports")]),
    # siblings
    ("p_fx_donald", "p_fx_ruth", "sibling", "proven", None, [
        ("fixture-donald", "…and his sister Ruth Ward…", D, P, "supports"),
        ("fixture-ruth", "…She was predeceased by her brother Donald.", D, P, "supports"),
    ]),
    ("p_fx_ruth", "p_fx_thomas", "sibling", "probable", None, [("fixture-ruth", "…She leaves her brother Thomas MacTavish of Bathurst…", D, P, "supports")]),
    ("p_fx_donald", "p_fx_thomas", "sibling", "unproven",
     "Unresolved conflict: Ruth's notice (fixture-ruth) names both Donald and Thomas as her brothers, which implies they are brothers, but Donald's own notice (fixture-donald) names only his sister Ruth. Thomas may be a half-brother or a cousin raised in the family. Awaiting review.",
     [("fixture-ruth", "…She leaves her brother Thomas MacTavish of Bathurst and many nieces and nephews. She was predeceased by her brother Donald.", I, P, "supports"),
      ("fixture-donald", "…and his sister Ruth Ward.", "negative", P, "contradicts")]),
    ("p_fx_marie", "p_fx_alcide", "sibling", "possible", None, [("fixture-james", "[as extracted] uncle: Alcide Savoie", I, S, "supports")]),
    ("p_fx_michael", "p_fx_kevin", "sibling", "probable", "Probable by correlation: notice fixture-helen names them together as children of one parent. No conflicting evidence.",
     [("fixture-helen", "…her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi…", I, P, "supports")]),
    ("p_fx_robert", "p_fx_anne", "sibling", "probable", "Probable by correlation: notice fixture-james names them together as siblings. No conflicting evidence.",
     [("fixture-james", "…his siblings John, Mary-Ellen, Anne, Robert, Catherine and Michael…", I, P, "supports")]),
]
# A disproven link, kept for the record and never displayed.
DISPROVEN = ("p_fx_gerald", "p_fx_michael", "parent", 0.6,
             "Disproven. Helen's notice (fixture-helen) calls Gerald Hachey 'the father of her eldest son', Kevin, and names Michael MacTavish separately; Donald's notice (fixture-donald) lists Michael among his own children. Gerald was linked to Michael only by the inference that a mother's named partner fathered all her sons.",
             [("fixture-helen", "…her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi, her stepchildren, and the father of her eldest son, Gerald Hachey.", I, P, "supports"),
              ("fixture-donald", "…Catherine Daley of Nelson and Michael of Miramichi…", D, P, "contradicts")])
# A (fictional) external record raising Donald and Marie's marriage to proven with a third source.
EXTERNAL = ("p_fx_donald", "p_fx_marie", "spouse",
            'Fictional Genealogical Society (fixture), "Research Database," weddings, record 00000000, Donald MacTAVISH and Marie SAVOIE, 12 June 1950 (fixture record; not a real source).',
            "Groom: Donald MACTAVISH | Bride: Marie SAVOIE | Wedding Date: June 12, 1950")


def sym(a, b, t):
    return (min(a, b), max(a, b)) if t != "parent" else (a, b)


out = [
    "-- Generated by family/fixtures/make_evidence.py. Do not edit.",
    "-- Proof levels and evidence for the fictional fixture (seed.sql). Run after seed.sql.",
    "DELETE FROM relationship_evidence WHERE obituary_id LIKE 'fixture-%' OR citation LIKE '%(fixture%';",
]
rows = []
for a, b, t, level, arg, evs in RELS:
    a, b = sym(a, b, t)
    rid = rel_id(a, b, t)
    out.append(f"UPDATE relationships SET rel_id = {q(rid)}, proof_level = {q(level)}, proof_argument = {q(arg)} WHERE person_a = {q(a)} AND person_b = {q(b)} AND type = {q(t)};")
    for o, quote, ev, info, verdict in evs:
        rows.append((rid, "obituary", o, cite(o), f"{SITE}/obituary/{o}", quote, verdict, "authored", info, ev, "resolver", AT))
a, b, t, conf, arg, evs = DISPROVEN
rid = rel_id(a, b, t)
out.append(f"INSERT INTO relationships (person_a, person_b, type, qualifier, confidence, status, evidence, rel_id, proof_level, proof_argument) VALUES ({q(a)}, {q(b)}, {q(t)}, NULL, {conf}, 'possible', '[\"fixture-helen\"]', {q(rid)}, 'disproven', {q(arg)});")
for o, quote, ev, info, verdict in evs:
    rows.append((rid, "obituary", o, cite(o), f"{SITE}/obituary/{o}", quote, verdict, "authored", info, ev, "judge agent" if verdict == "contradicts" else "resolver", AT))
a, b, t, citation, quote = EXTERNAL
a, b = sym(a, b, t)
rows.append((rel_id(a, b, t), "vital_record", None, citation, None, quote, "supports", "derivative", "primary", "direct", "research agent", AT))
out.append("INSERT INTO relationship_evidence (rel_id, source_type, obituary_id, citation, url, quote, verdict, source_class, information, evidence, added_by, added_at) VALUES")
out.append(",\n".join("(" + ", ".join(q(v) for v in r) + ")" for r in rows) + ";")
with open(os.path.join(HERE, "evidence.sql"), "w") as f:
    f.write("\n".join(out) + "\n")
print(f"wrote evidence.sql: {len(RELS) + 1} relationships, {len(rows)} evidence rows")
