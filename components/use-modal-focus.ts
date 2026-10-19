"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const focusableSelector = [
  "a[href]",
  "area[href]",
  "button",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "summary",
  "[tabindex]",
  "[contenteditable='true']",
].join(",");

function isVisible(element: HTMLElement): boolean {
  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== "hidden" &&
    !element.closest("[hidden], [inert], [aria-hidden='true']")
  );
}

function tabStops(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(focusableSelector)]
    .filter(
      (element) =>
        !element.matches(":disabled") &&
        (element.tabIndex >= 0 ||
          (element.matches("[contenteditable='true']") &&
            !element.hasAttribute("tabindex"))) &&
        isVisible(element),
    )
    .sort((left, right) => {
      // Positive tab indices precede normal DOM-order controls in native Tab order.
      const leftOrder = left.tabIndex > 0 ? left.tabIndex : Infinity;
      const rightOrder = right.tabIndex > 0 ? right.tabIndex : Infinity;
      return leftOrder === rightOrder ? 0 : leftOrder - rightOrder;
    });
}

/** Keyboard containment for the existing modal surfaces, with reversible focus. */
export function useModalFocus(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  onClose?: () => void,
): void {
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const container = ref.current;
    if (!enabled || !container) return;
    const previous = document.activeElement;
    const addedTabIndex = !container.hasAttribute("tabindex");
    if (addedTabIndex) container.tabIndex = -1;
    let lastInside: HTMLElement | null = null;
    let redirecting = false;

    function focusInside(target?: HTMLElement | null) {
      const fallback =
        tabStops(container!)[0] ??
        container!.querySelector<HTMLElement>("[tabindex='-1']") ??
        container!;
      const next =
        target?.isConnected && container!.contains(target) && isVisible(target)
          ? target
          : fallback;
      next.focus({ preventScroll: true });
      lastInside = next;
    }

    function containFocus(event: FocusEvent) {
      if (
        event.target instanceof HTMLElement &&
        container!.contains(event.target)
      ) {
        lastInside = event.target;
        return;
      }
      if (redirecting) return;
      redirecting = true;
      focusInside(lastInside);
      redirecting = false;
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const stops = tabStops(container!);
      const first = stops[0];
      const last = stops.at(-1);
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        focusInside(container);
      } else if (!(active instanceof HTMLElement) || !stops.includes(active)) {
        event.preventDefault();
        focusInside(event.shiftKey ? last : first);
      } else if (
        (event.shiftKey && active === first) ||
        (!event.shiftKey && active === last)
      ) {
        event.preventDefault();
        focusInside(event.shiftKey ? last : first);
      }
    }

    document.addEventListener("keydown", handleKey, true);
    document.addEventListener("focusin", containFocus, true);
    const autofocus = container.querySelector<HTMLElement>("[autofocus]");
    focusInside(autofocus);
    return () => {
      document.removeEventListener("keydown", handleKey, true);
      document.removeEventListener("focusin", containFocus, true);
      if (addedTabIndex && container.getAttribute("tabindex") === "-1")
        container.removeAttribute("tabindex");
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [enabled, ref]);
}
