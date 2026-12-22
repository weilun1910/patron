"use client";

import { useEffect } from "react";

const QUESTION = "Leave without saving? You’ll lose your changes.";

/** Ask before throwing away what someone wrote. True means go ahead. */
export const confirmLeave = () => window.confirm(QUESTION);

/**
 * While `unsaved` is true, leaving the page asks first. Links inside the app, the browser's Back button, and closing
 * or reloading the tab each need their own listener, because Next moves between pages without unloading this one.
 * Back is only caught where the browser has the Navigation API.
 */
export function useUnsaved(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    // They already said yes, so the browser shouldn't ask a second time.
    let leaving = false;
    const ask = () => leaving || (leaving = confirmLeave());

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (!link?.href || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const to = new URL(link.href);
      if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
      if (ask()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!leaving) e.preventDefault();
    };
    const onNavigate = (e: Event) => {
      if (e.cancelable && (e as Event & { navigationType?: string }).navigationType === "traverse" && !ask()) e.preventDefault();
    };
    const history = (window as Window & { navigation?: EventTarget }).navigation;

    // On the window, in the capture phase, so it runs before Next's own link handler.
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    history?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
      history?.removeEventListener("navigate", onNavigate);
    };
  }, [unsaved]);
}
