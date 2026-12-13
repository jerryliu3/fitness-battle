/** Maps horizontal scroll offset to the active event page (web + native carousels). */
export function competeEventCarouselPageIndex(
  scrollOffset: number,
  pageWidth: number,
  pageCount: number,
) {
  if (pageWidth <= 0 || pageCount <= 0) return 0;
  return Math.max(
    0,
    Math.min(pageCount - 1, Math.round(scrollOffset / pageWidth)),
  );
}

/**
 * Returns strictly ascending horizontal scroll settle offsets for each item so
 * carousel indicator pills align squarely on every card stop, including mixed widths
 * and final trailing stops clamped at `maxScrollX`.
 */
export function competeCarouselSnapOffsets(
  itemWidths: readonly number[],
  gap: number,
  paddingHorizontal: number,
  viewportWidth: number,
): number[] {
  const count = itemWidths.length;
  if (count === 0) return [];
  if (count === 1) return [0];

  const totalWidths = itemWidths.reduce((sum, w) => sum + Math.max(0, w), 0);
  const totalContentWidth =
    paddingHorizontal * 2 + totalWidths + (count - 1) * gap;
  const maxScrollX = Math.max(count - 1, totalContentWidth - viewportWidth);

  const offsets: number[] = new Array(count);
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    if (i === 0) offsets[i] = 0;
    else if (i === count - 1) offsets[i] = maxScrollX;
    else offsets[i] = Math.min(cursor, maxScrollX);
    cursor += Math.max(0, itemWidths[i]!) + gap;
  }

  for (let i = count - 2; i >= 1; i--) {
    offsets[i] = Math.max(i, Math.min(offsets[i]!, offsets[i + 1]! - 1));
  }
  return offsets;
}

export function competeCarouselNearestOffsetIndex(
  scrollOffset: number,
  offsets: readonly number[],
): number {
  if (offsets.length <= 1) return 0;
  let bestIndex = 0;
  let bestDist = Math.abs(scrollOffset - offsets[0]!);
  for (let i = 1; i < offsets.length; i++) {
    const dist = Math.abs(scrollOffset - offsets[i]!);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export function competeCarouselPillSlot(
  scrollOffset: number,
  offsets: readonly number[],
): number {
  if (offsets.length <= 1) return 0;
  if (scrollOffset <= offsets[0]!) return 0;
  const last = offsets.length - 1;
  if (scrollOffset >= offsets[last]!) return last;
  for (let i = 0; i < last; i++) {
    const start = offsets[i]!;
    const end = offsets[i + 1]!;
    if (scrollOffset <= end) {
      const span = Math.max(1, end - start);
      return i + (scrollOffset - start) / span;
    }
  }
  return last;
}
