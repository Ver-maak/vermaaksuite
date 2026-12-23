/** Books location kept in the URL so refresh, Back and shared links reopen the same place. */
export type BooksSearch = { org?: string; entity?: string; section?: string; tab?: string; record?: string; action?: string; q?: string; sort?: string; filter?: string; page?: string; from?: string; to?: string; account?: string; statement?: string }
export function parseBooksSearch(search: Record<string, unknown>): BooksSearch {
  const result: BooksSearch = {}
  for (const key of ['org', 'entity', 'section', 'tab', 'record', 'action', 'q', 'sort', 'filter', 'page', 'from', 'to', 'account', 'statement'] as const) {
    const value = search[key]
    if (typeof value === 'string' && value) result[key] = value
  }
  return result
}
