// UI-only filtering: never modifies drafts or applied observations.
export type ObservationListMode='browse'|'selected';
export function visibleObservationIds<T extends string>(
  ids:readonly T[],mode:ObservationListMode,isSelected:(id:T)=>boolean,matches:(id:T)=>boolean
):T[]{
  return ids.filter(id=>mode==='selected'?isSelected(id):matches(id));
}
