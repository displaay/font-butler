/**
 * Every option in a visible filter group stays in the rail, including a count of 0.
 * Group visibility (Edit filters) is separate and is not decided here.
 */
export function libraryFilterRowVisible(count: number, active: boolean): boolean {
  void count
  void active
  return true
}
