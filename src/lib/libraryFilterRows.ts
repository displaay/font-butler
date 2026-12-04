/** A zero-count filter stays in the list while it is the active filter, so it can be cleared. */
export function libraryFilterRowVisible(count: number, active: boolean): boolean {
  return active || count > 0
}
