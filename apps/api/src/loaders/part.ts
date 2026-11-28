import { getViewer } from '@api/lib/auth';
import { candidatesFor, catalog, partInfo, toBrickLink } from '@api/lib/parts/catalog';
import { colorChoices } from '@api/lib/parts/colors-list';
import { myParts, wantedListsOf } from '@api/lib/queries/parts';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!.toLowerCase();
  const [cat, viewer] = await Promise.all([catalog(), getViewer()]);
  const info = partInfo(cat, id);
  if (!info.known) { const c = candidatesFor(cat, id); if (c.length === 1) return { moved: { to: c[0]!, from: id } } as const; notFound(); }
  const bl = toBrickLink(cat, id, 0);
  const blSure = !bl.check?.includes('no BrickLink number');
  const [inv, lists] = viewer ? await Promise.all([myParts(viewer.id), wantedListsOf(viewer.id)]) : [null, []];
  const mine = inv?.rows.filter((r) => r.part === id) ?? [];
  return { moved: null, id, name: info.name, bl: { itemId: bl.itemId }, blSure, signedIn: !!viewer, lists: lists.map((l) => ({ id: l.id, name: l.name })), mine, colors: colorChoices(cat) };
}
