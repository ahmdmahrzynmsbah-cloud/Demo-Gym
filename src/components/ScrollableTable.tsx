import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, MoveHorizontal } from 'lucide-react';

interface ScrollableTableProps {
  isRtl: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Horizontally scrollable and click-and-drag pannable table wrapper.
 * Displays subtle navigation arrows and a drag hint only when the table
 * actually overflows horizontally on the current screen width.
 */
export default function ScrollableTable({ isRtl, children, className = '' }: ScrollableTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const overflowing = maxScroll > 4;
    setHasOverflow(overflowing);

    if (!overflowing) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }

    const dir = getComputedStyle(el).direction;
    if (dir === 'rtl') {
      // Chromium/Safari/Firefox modern RTL: scrollLeft is 0 at the right edge and negative toward the left
      const absScroll = Math.abs(el.scrollLeft);
      setCanScrollRight(absScroll > 2);
      setCanScrollLeft(absScroll < maxScroll - 2);
    } else {
      setCanScrollLeft(el.scrollLeft > 2);
      setCanScrollRight(el.scrollLeft < maxScroll - 2);
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateScrollState();
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }

    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);

    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, children]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, label')) return;

    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;

    dragStateRef.current = {
      active: true,
      startX: e.pageX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const state = dragStateRef.current;
      const el = scrollRef.current;
      if (!state.active || !el) return;

      const deltaX = e.pageX - state.startX;
      if (Math.abs(deltaX) > 3) {
        state.moved = true;
      }
      el.scrollLeft = state.startScrollLeft - deltaX;
    };

    const handleMouseUp = () => {
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current.moved = false;
    }
  };

  const scrollVisually = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const amount = Math.max(260, Math.round(el.clientWidth * 0.6));
    el.scrollBy({
      left: direction === 'left' ? -amount : amount,
      behavior: 'smooth',
    });
  };

  return (
    <div className={className}>
      {hasOverflow && (
        <div className="flex items-center justify-between gap-2 px-4 py-2 bg-black/20 border-b border-muted-teal/15 text-[11px] text-muted-teal no-print">
          <div className="flex items-center gap-1.5 font-semibold">
            <MoveHorizontal className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {isRtl
                ? 'اسحب الجدول يميناً ويساراً أو استخدم الأسهم للتنقل'
                : 'Drag or scroll horizontally to view all columns'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0" dir="ltr">
            <button
              type="button"
              onClick={() => scrollVisually('left')}
              disabled={!canScrollLeft}
              aria-label={isRtl ? 'التمرير لليسار' : 'Scroll left'}
              className="p-1.5 rounded-lg bg-slate-gray/40 border border-muted-teal/20 text-white hover:bg-primary hover:text-black disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollVisually('right')}
              disabled={!canScrollRight}
              aria-label={isRtl ? 'التمرير لليمين' : 'Scroll right'}
              className="p-1.5 rounded-lg bg-slate-gray/40 border border-muted-teal/20 text-white hover:bg-primary hover:text-black disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollRef}
        onMouseDown={handleMouseDown}
        onClickCapture={handleClickCapture}
        className={`overflow-x-auto table-scroll-x ${
          hasOverflow
            ? isDragging
              ? 'cursor-grabbing select-none'
              : 'cursor-grab'
            : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
}
