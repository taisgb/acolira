"use client";

import type { MouseEvent } from "react";

/** Links keyboard and screen-reader users to the main content. */
export function SkipLink() {
  function focusMain(event: MouseEvent<HTMLAnchorElement>) {
    const main = document.getElementById("conteudo");
    // Preserve native hash-link behavior on pages without this landmark.
    if (!(main instanceof HTMLElement)) return;

    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: "start" });
  }

  return (
    <a href="#conteudo" className="skip-link" onClick={focusMain}>
      Pular para o conteúdo principal
    </a>
  );
}
