"use client";

import {
  CarouselContent,
  CarouselNext,
  CarouselPrevious,
  Carousel as RCCarousel,
} from "@openuidev/react-components";
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { carouselStyles, names } from "./carousel.styles";

export interface CarouselProps {
  /** One entry per item. */
  items: ReactNode[];
  /** Each item's width in px, 80 to 640 (default 240). */
  itemWidth?: number;
  /** Space between items in 4px steps. */
  gap?: number;
}

/**
 * react-components supplies the carousel: scrolling, snapping, the arrows and
 * the edge fade. Items are bare frames rather than CarouselItem, which is a
 * fixed-width card, so the child (Flashcard, Image, Card, ...) sets the
 * look and one Carousel covers every kind.
 */
export function Carousel({ items, itemWidth, gap }: CarouselProps) {
  const width = Math.min(640, Math.max(80, itemWidth ?? 240));
  // Right to left, the left arrow is the one that moves forward.
  const first = useRef<HTMLDivElement>(null);
  const [rtl, setRtl] = useState(false);
  // Streamed, the first item arrives after mount, so read the direction once it is there.
  const hasItems = items.length > 0;
  useEffect(() => {
    if (first.current) setRtl(getComputedStyle(first.current).direction === "rtl");
  }, [hasItems]);
  return (
    <RCCarousel className={clsx(carouselStyles.root, names.root)}>
      <CarouselContent
        className={clsx(carouselStyles.track, names.track)}
        style={gap != null ? { gap: Math.max(0, gap) * 4 } : undefined}
      >
        {items.map((item, i) => (
          <div
            key={i}
            ref={i === 0 ? first : undefined}
            className={clsx(carouselStyles.item, names.item)}
            style={{ width }}
          >
            {item}
          </div>
        ))}
      </CarouselContent>
      <CarouselPrevious
        shape="circle"
        icon={<ChevronLeft size={16} />}
        aria-label={rtl ? "Next" : "Previous"}
      />
      <CarouselNext
        shape="circle"
        icon={<ChevronRight size={16} />}
        aria-label={rtl ? "Previous" : "Next"}
      />
    </RCCarousel>
  );
}
