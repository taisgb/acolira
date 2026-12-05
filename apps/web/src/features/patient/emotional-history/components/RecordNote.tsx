"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** Anotação do registro: prévia de até 3 linhas, com "Ler mais" só quando o texto realmente passa disso. */
export function RecordNote({ text, trailing }: { text: string; trailing?: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { if (!expanded) setOverflows(el.scrollHeight > el.clientHeight + 1); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="patient-history-row-note-wrap">
      <p ref={ref} className={`patient-history-row-note${expanded ? " is-expanded" : ""}`}>{text}</p>
      {(overflows || expanded || trailing) && (
        <div className="record-note-footer">
        {(overflows || expanded) && (
          <button type="button" className="patient-history-row-more" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Ler menos" : "Ler mais"}
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        )}
          {trailing}
        </div>
      )}
    </div>
  );
}
