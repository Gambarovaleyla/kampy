type Span = { top: number; bottom: number };

/** The label stands above the box, a hint or an error below it. */
const LABEL = 40;
const HINT = 72;

/** How far a page has to scroll so that the field being written in is seen, with its label and what stands below it. */
export function fieldShift(field: Span, page: Span): number {
  const above = field.top - LABEL - page.top;
  const below = field.bottom + HINT - page.bottom;
  // A field higher than the page starts at its top.
  if (below > 0) return Math.min(below, above);
  return Math.min(above, 0);
}
