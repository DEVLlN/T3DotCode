import { useEffect, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
export default function DotMath({ formula, block }: { formula: string; block: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!el.current) return;
    try {
      katex.render(formula, el.current, {
        displayMode: block,
        throwOnError: false,
        trust: false,
        maxExpand: 500,
        maxSize: 20,
      });
    } catch {
      el.current.textContent = formula;
    }
  }, [formula, block]);
  return <span ref={el} className={block ? "block max-w-full overflow-x-auto" : undefined} />;
}
