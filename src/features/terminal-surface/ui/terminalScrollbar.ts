const MINIMUM_THUMB_HEIGHT = 24;

export interface TerminalScrollbarLayout {
  thumbHeight: number;
  thumbTop: number;
  maximumThumbTop: number;
  historySize: number;
  displayOffset: number;
}

interface CalculateTerminalScrollbarLayoutOptions {
  rows: number;
  historySize: number;
  displayOffset: number;
  trackHeight: number;
  minimumThumbHeight?: number;
}

export function calculateTerminalScrollbarLayout({
  rows,
  historySize,
  displayOffset,
  trackHeight,
  minimumThumbHeight = MINIMUM_THUMB_HEIGHT,
}: CalculateTerminalScrollbarLayoutOptions): TerminalScrollbarLayout | null {
  if (rows <= 0 || historySize <= 0 || trackHeight <= 0) return null;

  const clampedDisplayOffset = Math.min(historySize, Math.max(0, displayOffset));
  const totalLines = historySize + rows;
  const proportionalThumbHeight = trackHeight * (rows / totalLines);
  const thumbHeight = Math.min(
    trackHeight,
    Math.max(minimumThumbHeight, Math.round(proportionalThumbHeight)),
  );
  const maximumThumbTop = trackHeight - thumbHeight;
  const scrollProgress = (historySize - clampedDisplayOffset) / historySize;

  return {
    thumbHeight,
    thumbTop: Math.round(maximumThumbTop * scrollProgress),
    maximumThumbTop,
    historySize,
    displayOffset: clampedDisplayOffset,
  };
}

export function getDisplayOffsetForScrollbarThumbTop(
  thumbTop: number,
  layout: Pick<TerminalScrollbarLayout, "maximumThumbTop" | "historySize">,
): number {
  if (layout.maximumThumbTop <= 0) return layout.historySize;
  const clampedThumbTop = Math.min(layout.maximumThumbTop, Math.max(0, thumbTop));
  const scrollProgress = clampedThumbTop / layout.maximumThumbTop;
  return Math.round(layout.historySize * (1 - scrollProgress));
}
