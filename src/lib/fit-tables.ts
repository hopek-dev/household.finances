/**
 * Makes tables fit the screen: one that would have to scroll sideways is shown as a card per row, each value labelled
 * with its column heading (see `[data-stacked]` in index.css), and goes back to a table when there is room. Wide
 * grids, such as the budget's months, stay as tables and scroll with their first column pinned.
 */
const MAX_COLUMNS = 10

function fit(table: HTMLTableElement) {
  const box = table.parentElement
  if (!box || box.clientWidth === 0) return // inside something closed: measured when it opens
  const headings = [...(table.tHead?.rows[table.tHead.rows.length - 1]?.cells ?? [])].map((c) => c.textContent?.trim() ?? '')
  // Without headings there is nothing to label a card's values with, and such lists wrap well as they are.
  if (headings.length === 0 || headings.length > MAX_COLUMNS) return

  for (const row of table.querySelectorAll(':scope > tbody > tr')) {
    const cells = (row as HTMLTableRowElement).cells
    for (let i = 0; i < cells.length; i++) cells[i]!.dataset.label = cells[i]!.colSpan > 1 ? '' : (headings[i] ?? '')
  }

  const style = getComputedStyle(box)
  const room = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  if (table.hasAttribute('data-stacked')) {
    if (room >= Number(table.dataset.needs)) table.removeAttribute('data-stacked')
  } else if (table.scrollWidth > room + 1) {
    table.dataset.needs = String(table.scrollWidth)
    table.setAttribute('data-stacked', '')
  }
}

/** Keeps every table under `root` fitted as the screen, or what is on it, changes. Returns a function to stop. */
export function fitTables(root: HTMLElement): () => void {
  let frame = 0
  const run = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => root.querySelectorAll('table').forEach(fit))
  }
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
  resize?.observe(root)
  const changes = new MutationObserver(run)
  changes.observe(root, { childList: true, subtree: true })
  run()
  return () => {
    cancelAnimationFrame(frame)
    resize?.disconnect()
    changes.disconnect()
  }
}
