/** Позиции скролла до innerHTML — иначе списки прыгают вверх при renderScreen. */
export type ScrollPositions = {
  screenMain: number;
  splitBody: number;
  listScroll: number;
};

export function captureScrollPositions(screen: HTMLElement): ScrollPositions {
  const listScroll = screen.querySelector<HTMLElement>(".list-scroll");
  return {
    screenMain: screen.scrollTop,
    splitBody: screen.querySelector<HTMLElement>(".screen-split-body")?.scrollTop ?? 0,
    listScroll: listScroll?.scrollTop ?? 0,
  };
}

export function restoreScrollPositions(screen: HTMLElement, saved: ScrollPositions): void {
  const restore = () => {
    if (saved.screenMain > 0) screen.scrollTop = saved.screenMain;
    const splitBody = screen.querySelector<HTMLElement>(".screen-split-body");
    if (splitBody && saved.splitBody > 0) splitBody.scrollTop = saved.splitBody;
    const listScroll = screen.querySelector<HTMLElement>(".list-scroll");
    if (listScroll && saved.listScroll > 0) listScroll.scrollTop = saved.listScroll;
  };
  requestAnimationFrame(() => {
    restore();
    requestAnimationFrame(restore);
  });
}