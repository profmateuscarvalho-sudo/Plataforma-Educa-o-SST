// src/types/page-flip.d.ts
// A biblioteca page-flip (StPageFlip, MIT) não traz tipos próprios; declaração mínima do que o leitor usa.
declare module 'page-flip' {
  export interface PageFlipSettings {
    width: number
    height: number
    size?: 'fixed' | 'stretch'
    minWidth?: number
    maxWidth?: number
    minHeight?: number
    maxHeight?: number
    showCover?: boolean
    usePortrait?: boolean
    autoSize?: boolean
    drawShadow?: boolean
    maxShadowOpacity?: number
    flippingTime?: number
    mobileScrollSupport?: boolean
    clickEventForward?: boolean
    useMouseEvents?: boolean
    startPage?: number
  }

  export interface PageFlipEvent {
    data: unknown
    object: PageFlip
  }

  export class PageFlip {
    constructor(element: HTMLElement, settings: Partial<PageFlipSettings>)
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void
    on(
      event: 'flip' | 'changeOrientation' | 'changeState' | 'init' | 'update',
      callback: (e: PageFlipEvent) => void,
    ): PageFlip
    flipNext(corner?: 'top' | 'bottom'): void
    flipPrev(corner?: 'top' | 'bottom'): void
    flip(page: number, corner?: 'top' | 'bottom'): void
    turnToPage(page: number): void
    getCurrentPageIndex(): number
    getPageCount(): number
    destroy(): void
  }
}
