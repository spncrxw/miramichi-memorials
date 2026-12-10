import { getTreeFamilies, TREE_BATCH, type FamilyView, type TreeChunk } from "@/lib/family";
import { lifeYears, relationLabel } from "@/components/family/format";
import { ExpandableTree } from "@/components/family/ExpandableTree";
import { TreeScroller } from "@/components/family/TreeScroller";

/** Draw grandchildren on first load when there are no more than this many. */
const OPEN_GRANDCHILDREN = 30;

/**
 * The family diagram for one person. Server-renders the first three
 * generations (grandparents to grandchildren); the arrows on each card then
 * open further generations in the browser (components/family/ExpandableTree).
 */
export async function FamilyTree({ view }: { view: FamilyView }) {
  const focus = view.person.id;
  const first = await getTreeFamilies([focus]);
  const fam = first.families[focus];
  const next = [...(fam?.parents ?? []), ...(fam?.children ?? [])].map((x) => x.id);
  const second: TreeChunk = next.length
    ? await getTreeFamilies(next.slice(0, TREE_BATCH))
    : { people: {}, families: {} };
  const initial: TreeChunk = {
    people: { ...second.people, ...first.people },
    families: { ...second.families, ...first.families },
  };

  const initialUp = ["f", ...(fam?.parents ?? []).map((p) => `f/${p.id}`)];
  const grandchildren = (fam?.children ?? []).reduce(
    (n, c) => n + (initial.people[c.id]?.childCount ?? 0),
    0
  );
  const initialDown = [
    "f",
    ...(grandchildren <= OPEN_GRANDCHILDREN ? (fam?.children ?? []).map((c) => `f>${c.id}`) : []),
  ];

  const siblings = view.siblings.map((s) => ({
    id: s.person.id,
    name: s.person.display_name,
    years: lifeYears(s.person),
    label: relationLabel(s),
    level: s.level,
    qualifier: s.qualifier,
  }));

  return (
    <figure aria-labelledby="tree-caption" className="m-0">
      <figcaption id="tree-caption" className="sr-only">
        Family tree diagram for {view.person.display_name}, one list per generation. The
        arrow buttons on a card show or hide that person’s parents or children; selecting a
        name opens that person’s own tree.
      </figcaption>
      <TreeScroller label={`Family tree of ${view.person.display_name}`}>
        <ExpandableTree
          focus={focus}
          initial={initial}
          initialUp={initialUp}
          initialDown={initialDown}
          siblings={siblings}
        />
      </TreeScroller>
    </figure>
  );
}
