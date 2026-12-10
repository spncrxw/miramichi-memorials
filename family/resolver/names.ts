// Name normalisation, nickname equivalence and parsing of funeral-home names.

/** Lowercase, strip accents and everything but letters, digits, space and hyphen. */
export function fold(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Surname key: folded, no spaces/hyphens/periods, Mc == Mac, Saint == St. */
export function surnameKey(s: string | null | undefined): string {
  let f = fold(s).replace(/^(saint|ste|st)[ -]+/, "st").replace(/[ \-]/g, "");
  f = f.replace(/^mc(?=[a-z])/, "mac");
  return f;
}

// Groups of given names that refer to the same person (diminutives, spelling
// variants, English/French forms). A token may sit in several groups.
const GROUPS: string[][] = [
  ["william", "bill", "billy", "will", "willie", "willy", "liam", "wm"],
  ["robert", "bob", "bobby", "rob", "robbie", "bert", "robby"],
  ["richard", "dick", "rick", "ricky", "rich", "richie"],
  ["james", "jim", "jimmy", "jamie", "jimmie"],
  ["john", "jack", "johnny", "jackie", "jon"],
  ["margaret", "peggy", "maggie", "marg", "margie", "meg", "greta", "marguerite", "peg", "margo", "margot"],
  ["elizabeth", "betty", "beth", "liz", "lizzie", "bess", "betsy", "eliza", "libby", "elisabeth", "elise", "lisa", "elsie"],
  ["catherine", "kathy", "cathy", "kate", "katie", "kay", "katherine", "kathryn", "cathie", "kathleen", "kitty", "cate", "catharine"],
  ["joseph", "joe", "joey", "jos"],
  ["thomas", "tom", "tommy"],
  ["charles", "charlie", "chuck", "chas", "charley"],
  ["edward", "ed", "eddie", "ted", "ned", "teddy", "eddy", "edouard"],
  ["michael", "mike", "mickey", "mick", "michel", "mikey"],
  ["patrick", "pat", "paddy", "patty"],
  ["patricia", "pat", "patty", "trish", "tricia", "patsy", "trisha"],
  ["daniel", "dan", "danny"],
  ["david", "dave", "davey", "davie"],
  ["donald", "don", "donnie", "donny"],
  ["ronald", "ron", "ronnie", "ronny"],
  ["gerald", "gerry", "jerry", "gerard", "gerrard"],
  ["lawrence", "larry", "laurence", "laurie", "lorne"],
  ["raymond", "ray"],
  ["kenneth", "ken", "kenny"],
  ["douglas", "doug", "dougie"],
  ["gordon", "gord", "gordie"],
  ["frederick", "fred", "freddie", "freddy", "frederic", "fredrick"],
  ["alfred", "alf", "fred", "alfie"],
  ["albert", "al", "bert", "bertie"],
  ["alexander", "alex", "sandy", "al", "alec", "alexandre", "sasha", "xander"],
  ["alexandra", "alex", "sandy", "sandra", "alexis"],
  ["andrew", "andy", "drew", "andre"],
  ["anthony", "tony", "antoine"],
  ["arthur", "art", "artie"],
  ["benjamin", "ben", "benny", "benji"],
  ["christopher", "chris", "kit"],
  ["christine", "chris", "chrissy", "christina", "tina", "kristine", "kristina", "christiane"],
  ["dorothy", "dot", "dottie", "dorothea", "dolly"],
  ["eleanor", "ellie", "nora", "elinor", "elenor", "leonore", "lenore", "nell", "nellie"],
  ["helen", "nell", "nellie", "helene", "ellen", "lena"],
  ["ellen", "nell", "nellie", "ella", "elaine"],
  ["frances", "fran", "frannie", "francie", "francoise"],
  ["francis", "frank", "frankie", "francois", "fran"],
  ["gregory", "greg", "gregoire"],
  ["harold", "harry", "hal"],
  ["henry", "harry", "hank", "henri"],
  ["jacqueline", "jackie", "jacquie", "jacky"],
  ["jennifer", "jen", "jenny", "jenn"],
  ["joan", "joanie", "joanne", "joann", "jo"],
  ["leonard", "len", "lenny", "leo", "leonardo"],
  ["mary", "mae", "molly", "polly", "marie", "maria", "may", "mamie", "mollie"],
  ["matthew", "matt", "mathieu", "matthieu"],
  ["nicholas", "nick", "nicky", "nicolas", "nic"],
  ["peter", "pete", "pierre"],
  ["philip", "phil", "phillip", "philippe"],
  ["rebecca", "becky", "becca"],
  ["samuel", "sam", "sammy"],
  ["stephen", "steven", "steve", "stevie", "stephane", "etienne"],
  ["susan", "sue", "susie", "suzanne", "suzie", "susanne", "suzy"],
  ["theodore", "ted", "teddy", "theo"],
  ["timothy", "tim", "timmy"],
  ["walter", "wally", "walt"],
  ["wilfred", "wilf", "wilfrid", "fred"],
  ["bernard", "bernie", "barney"],
  ["bernadette", "bernie", "detta"],
  ["gilbert", "gil", "gilly"],
  ["theresa", "teresa", "terry", "tess", "tessie", "therese", "terri"],
  ["terrence", "terence", "terry", "terrance"],
  ["victoria", "vicky", "vicki", "tori"],
  ["virginia", "ginny", "ginger"],
  ["barbara", "barb", "barbie", "babs"],
  ["deborah", "debbie", "deb", "debra", "debby"],
  ["pamela", "pam", "pammy"],
  ["sandra", "sandy", "sandi"],
  ["cynthia", "cindy", "cindi"],
  ["kimberly", "kim", "kimberley"],
  ["valerie", "val"],
  ["gertrude", "gertie", "trudy", "trudie"],
  ["josephine", "jo", "josie", "jose", "josee"],
  ["florence", "flo", "flossie"],
  ["agnes", "aggie", "nessa"],
  ["evangeline", "vangie", "eva"],
  ["eveline", "evelyn", "eva", "evie", "eve"],
  ["jean", "jeannie", "jeanne", "jeanie"],
  ["mildred", "millie", "milly"],
  ["vincent", "vince", "vinnie"],
  ["norman", "norm", "normand", "normie"],
  ["roland", "rollie", "rolly"],
  ["alphonse", "al", "alphonsus", "phonse"],
  ["edmond", "ed", "edmund", "eddie"],
  ["louis", "lou", "louie", "lewis"],
  ["louise", "lou", "louisa", "lulu"],
  ["lucille", "lucy", "lucie", "luce", "lucienne"],
  ["gerardine", "geraldine", "gerry", "dina"],
  ["leslie", "les", "lesley"],
  ["allan", "allen", "alan", "al"],
  ["clifford", "cliff"],
  ["clarence", "clare", "clary"],
  ["stanley", "stan"],
  ["russell", "russ", "rusty"],
  ["eugene", "gene"],
  ["herbert", "herb", "bert", "herbie"],
  ["hubert", "hugh", "bert"],
  ["mathilda", "matilda", "tilly", "tillie"],
  ["melvin", "mel"],
  ["sylvia", "sylvie"],
  ["wendell", "wendy"],
  ["wilhelmina", "minnie", "willa", "mina"],
  ["winifred", "winnie", "freda"],
  ["zachary", "zach", "zack"],
  ["jonathan", "jon", "johnny", "jonny"],
  ["joshua", "josh"],
  ["nathan", "nate", "nathaniel"],
  ["jeffrey", "jeff", "geoffrey", "geoff"],
  ["gary", "garry"],
  ["carl", "karl"],
  ["carol", "carole", "caroline", "carolyn", "carrie", "karen"],
  ["katrina", "trina"],
  ["angela", "angie", "angele"],
  ["anne", "ann", "annie", "anna", "nan", "nancy", "anita", "annette"],
  ["shirley", "shirl"],
  ["beverly", "bev", "beverley"],
  ["lorraine", "laurie", "lori"],
  ["marilyn", "marlene", "lynn"],
  ["madeline", "madeleine", "maddie", "madelaine", "madelyn"],
  ["emily", "emilie", "em", "emma"],
  ["isabel", "isabelle", "bella", "izzy", "isobel", "belle"],
  ["hilda", "hildred"],
  ["rosaire", "ross"],
  ["aurele", "aurel"],
  ["reginald", "reg", "reggie"],
  ["randolph", "randy", "randall"],
  ["roger", "rodge"],
  ["rodney", "rod"],
  ["jerome", "jerry"],
  ["cecil", "cec"],
  ["cecile", "cecilia", "cecily", "cissy"],
  ["dennis", "denis", "denny"],
  ["denise", "dee"],
  ["guy", "guy"],
  ["leon", "leo"],
  ["ernest", "ernie", "ernst"],
  ["percival", "percy"],
  ["oliver", "ollie"],
  ["olive", "ollie", "olivia"],
  ["myrtle", "myrt"],
  ["violet", "vi"],
  ["viola", "vi"],
  ["veronica", "ronnie", "vera"],
  ["wallace", "wally"],
  ["willard", "will", "willie"],
  ["wilson", "will"],
  ["johanna", "joanna", "hannah", "jo"],
  ["harriet", "harriett", "hattie", "hatty"],
];

const groupsOf = new Map<string, number[]>();
GROUPS.forEach((g, i) => {
  for (const n of g) {
    const list = groupsOf.get(n) ?? [];
    if (!list.includes(i)) list.push(i);
    groupsOf.set(n, list);
  }
});

/** Canonical keys for a given-name token: its nickname groups, or itself. */
export function givenKeys(token: string): string[] {
  const t = fold(token).replace(/-/g, "");
  if (!t) return [];
  const g = groupsOf.get(t);
  return g ? g.map((i) => "g" + i) : [t];
}

/** Split given names into folded tokens (hyphenated names stay whole, dots removed). */
export function givenTokens(given: string | null | undefined): string[] {
  return fold((given ?? "").replace(/\./g, " "))
    .split(" ")
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((t) => t && !TITLE_TOKENS.has(t));
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/**
 * How well two given-name tokens agree: 3 identical, 2 nickname/variant,
 * 1.5 close spelling (one edit, both >= 5 letters), 1 initial vs name, 0 no.
 */
export function tokenMatch(a: string, b: string): number {
  const x = a.replace(/-/g, ""), y = b.replace(/-/g, "");
  if (!x || !y) return 0;
  if (x === y) return 3;
  if (x.length === 1 || y.length === 1) return x[0] === y[0] ? 1 : 0;
  const gx = givenKeys(x), gy = givenKeys(y);
  if (gx.some((k) => gy.includes(k))) return 2;
  if (x.length >= 5 && y.length >= 5 && editDistance(x, y) <= 1) return 1.5;
  // Hyphenated / compound: "maryellen" vs "mary"
  if ((x.startsWith(y) || y.startsWith(x)) && Math.min(x.length, y.length) >= 4) return 1;
  return 0;
}

// Loose given-name variants, for a relative named in a sibling's or parent's
// notice by a shortened or differently spelled form of their own name
// (Glen / Glenn / Glenwood, Max / Maxwell, Hughie / Hugh, Reta / Rita, Rhona /
// Rona). Too weak to merge on alone: callers require the relational context to
// agree as well.

const undouble = (t: string) => t.replace(/(.)\1+/g, "$1");

/** Undoubled, without a diminutive ending unless the token is a known name (Hughie -> hugh, Kimmy -> kim). */
function looseStem(token: string): string {
  const t = fold(token).replace(/-/g, "");
  const u = undouble(t);
  if (groupsOf.has(t) || u.length < 4) return u;
  return u.replace(/(ie|ey|y)$/, "");
}

const isVowel = (c: string) => "aeiouy".includes(c);

/** Consonant skeleton: a leading vowel as "V", then the consonants but h, doubled letters collapsed. */
function skeleton(token: string): string {
  const u = undouble(fold(token).replace(/-/g, ""));
  if (!u) return "";
  return undouble((isVowel(u[0]) ? "V" : u[0]) + u.slice(1).replace(/[aeiouyh]/g, ""));
}

/** Index keys under which loose variants of a given-name token meet. */
export function looseKeys(token: string): string[] {
  const st = looseStem(token);
  const sk = skeleton(token);
  const keys: string[] = [];
  if (st.length >= 3) keys.push(`~p:${st.slice(0, 3)}`);
  if (sk.replace("V", "").length >= 2) keys.push(`~s:${sk}`);
  if (st.length >= 4) keys.push(`~v:${st.length}:${st.replace(/[aeiouy]/g, "_")}`);
  return keys;
}

/**
 * A loose variant: one name a prefix of the other (at least 3 letters, after
 * undoubling and dropping a diminutive ending), one vowel for another, or the
 * same consonants with a vowel or an h more or less.
 */
export function looseMatch(a: string, b: string): boolean {
  if (tokenMatch(a, b) > 0) return true;
  const x = looseStem(a), y = looseStem(b);
  if (x.length < 3 || y.length < 3) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (l.startsWith(s)) return true;
  // One vowel for another (Lyla / Lila, Reta / Rita).
  if (x.length === y.length && x.length >= 4) {
    const diff = [...x].map((c, i) => [c, y[i]]).filter(([p, q]) => p !== q);
    if (diff.length === 1 && isVowel(diff[0][0]) && isVowel(diff[0][1])) return true;
  }
  // Same consonants, a vowel or an h more or less (Rhona / Rona, Erma / Irma, Daryl / Darl).
  const sx = skeleton(a);
  return Math.min(x.length, y.length) >= 4 && sx.replace("V", "").length >= 2 && sx === skeleton(b) && Math.abs(x.length - y.length) <= 1;
}

const TITLE_TOKENS = new Set([
  "mr", "mrs", "ms", "miss", "dr", "rev", "reverend", "father", "fr", "sister", "sr", "jr",
  "rn", "bn", "lpn", "cd", "ret", "phd", "md", "msgr", "monsignor", "capt", "col", "sgt", "cpl",
  "lt", "maj", "pte", "hon", "brother", "baby", "infant", "ii", "iii", "iv", "esq", "q", "qc", "kc", "mla", "mp",
]);
const PARTICLES = new Set(["le", "la", "de", "du", "des", "van", "von", "st", "ste", "saint", "di", "da", "del", "dela", "mac", "mc", "o"]);

export interface ParsedName {
  full_name: string;
  given_names: string | null;
  surname: string | null;
  maiden_name: string | null;
  nicknames: string[];
  sex: "M" | "F" | null;
}

function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-'(])([a-zà-ÿ])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\bMc([a-z])/g, (_, c) => "Mc" + c.toUpperCase())
    .replace(/\bMac([a-z])(?=[a-z]{3})/g, (_, c) => "Mac" + c.toUpperCase());
}

/** Parse a funeral-home name like `Mrs. Margaret Edith Johnston (Smith)`. */
export function parseObituaryName(raw: string): ParsedName {
  let s = raw.replace(/&quot;|quot;/g, '"').replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  let sex: "M" | "F" | null = null;
  const title = s.match(/^(Mr|Mrs|Ms|Miss|Dr|Rev|Father|Sister)\.?\s+/i);
  if (title) {
    const t = title[1].toLowerCase();
    if (t === "mr" || t === "father") sex = "M";
    else if (t === "mrs" || t === "ms" || t === "miss" || t === "sister") sex = "F";
    s = s.slice(title[0].length);
  }
  const nicknames: string[] = [];
  let maiden: string | null = null;
  s = s.replace(/"([^"]+)"/g, (_, n) => {
    nicknames.push(n.trim());
    return " ";
  });
  // Parenthesised parts: last position -> maiden name, otherwise nickname.
  const parens = [...s.matchAll(/\(([^)]*)\)/g)];
  for (const p of parens) {
    const inner = p[1].trim().replace(/^n[ée]e\s+/i, "");
    if (!inner) continue;
    const after = s.slice((p.index ?? 0) + p[0].length).trim();
    if (!after) maiden = inner;
    else nicknames.push(inner);
  }
  s = s.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  s = titleCase(s);
  // Strip trailing credentials / suffixes.
  const toks = s.split(" ").filter(Boolean);
  while (toks.length > 1 && TITLE_TOKENS.has(fold(toks[toks.length - 1]).replace(/[ -]/g, ""))) toks.pop();
  const cleaned = toks.filter((t, i) => i === toks.length - 1 || !TITLE_TOKENS.has(fold(t).replace(/[ -]/g, "")));
  let surname: string | null = null;
  let given: string | null = null;
  if (cleaned.length === 1) surname = cleaned[0];
  else if (cleaned.length > 1) {
    let cut = cleaned.length - 1;
    while (cut > 1 && PARTICLES.has(fold(cleaned[cut - 1]).replace(/\./g, ""))) cut--;
    surname = cleaned.slice(cut).join(" ");
    given = cleaned.slice(0, cut).join(" ");
  }
  if (maiden && surname && surnameKey(maiden) === surnameKey(surname)) maiden = null;
  // A maiden name only makes sense for women; for men a trailing (X) is a nickname.
  if (maiden && sex === "M") {
    nicknames.push(maiden);
    maiden = null;
  }
  const display = [given, nicknames[0] ? `"${nicknames[0]}"` : null, maiden ? `(${maiden})` : null, surname]
    .filter(Boolean)
    .join(" ");
  return { full_name: display || raw.trim(), given_names: given, surname, maiden_name: maiden, nicknames, sex };
}

/** Display name like the fixture: `Mary Ann "Molly" (Smith) Jones`. */
export function displayName(p: {
  given_names: string | null;
  surname: string | null;
  maiden_name: string | null;
  nicknames: string[];
  fallback: string;
}): string {
  const nick = p.nicknames.find((n) => !givenTokens(p.given_names).includes(fold(n)));
  const maiden = p.maiden_name && surnameKey(p.maiden_name) !== surnameKey(p.surname) ? p.maiden_name : null;
  // "Wilfred Jr." + "Lambert" -> "Wilfred Lambert Jr."
  let given = p.given_names;
  let suffix: string | null = null;
  const m = given?.match(/^(.*\S)\s+(Jr\.?|Sr\.?|II|III|IV)$/i);
  if (m && p.surname) [given, suffix] = [m[1], m[2]];
  const s = [given, nick ? `"${nick}"` : null, maiden ? `(${maiden})` : null, p.surname, suffix]
    .filter(Boolean)
    .join(" ")
    .trim();
  return s || p.fallback;
}

// Communities that are all "Miramichi" (amalgamated 1995) or its immediate area.
const MIRAMICHI_AREA = new Set([
  "miramichi", "newcastle", "chatham", "douglastown", "loggieville", "nelson", "nelsonmiramichi",
  "chathamhead", "barttibog", "bushville", "derby", "millerton", "redbank", "sunny corner", "sunnycorner",
  "napan", "bay du vin", "baydvin", "baie-ste-anne", "lower newcastle", "whitneyville", "strathadam",
  "quarryville", "renous", "blackville", "boiestown", "doaktown", "rexton", "neguac", "tabusintac",
  "burnt church", "eel ground", "red bank", "metepenagiag", "upper napan", "black river bridge",
  "black river", "hardwicke", "lower derby", "upper nelson", "south esk", "trout brook", "eel river bridge",
  "oak point", "chatham head", "douglasfield", "baie ste anne", "escuminac", "point sapin",
]);

export function placeKey(s: string | null | undefined): string {
  const f = fold(s).replace(/\b(nb|n b|new brunswick|ns|pei|on|ont|ab|alta|bc|qc|que)\b.*$/, "").trim();
  return f;
}

export function isMiramichiArea(s: string | null | undefined): boolean {
  const k = placeKey(s);
  return MIRAMICHI_AREA.has(k) || MIRAMICHI_AREA.has(k.replace(/ /g, "")) || k.startsWith("miramichi");
}
