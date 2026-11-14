"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./SkipLink.module.css";
import { useEffect } from "react";

const TARGET_ID = "conteudo";
const TARGET_HASH = `#${TARGET_ID}`;

/**
 * Keep the skip link usable even if the user activates it before the
 * authenticated workspace (and its main landmark) has finished loading.
 */
function focusMain(): boolean {
  const main = document.getElementById(TARGET_ID);
  if (!(main instanceof HTMLElement)) return false;

  main.focus({ preventScroll: true });
  if (document.activeElement !== main) return false;

  main.scrollIntoView({ block: "start" });
  return true;
}

export function SkipLink() {
  useEffect(() => {
    let observer: MutationObserver | null = null;

    function stopWatching() {
      observer?.disconnect();
      observer = null;
    }

    function focusWhenReady() {
      if (window.location.hash !== TARGET_HASH) {
        stopWatching();
        return;
      }

      if (focusMain()) {
        stopWatching();
        return;
      }

      if (observer) return;
      observer = new MutationObserver(() => {
        if (window.location.hash !== TARGET_HASH || focusMain()) {
          stopWatching();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    // Covers both normal clicks and native anchor navigation before hydration.
    window.addEventListener("hashchange", focusWhenReady);
    focusWhenReady();

    return () => {
      window.removeEventListener("hashchange", focusWhenReady);
      stopWatching();
    };
  }, []);

  return (
    <a
      href={TARGET_HASH}
      className={withStyles(viewStyles, "skip-link")}
      onClick={() => {
        // Keep native hash navigation as a fallback if main is not mounted.
        focusMain();
      }}
    >
      Pular para o conteúdo principal
    </a>
  );
}
