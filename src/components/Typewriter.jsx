import { useEffect, useState } from "react";
import { useReducedMotion } from "../lib/hooks.js";

// Types the text out with a block cursor. The full text is rendered invisibly underneath,
// so the card keeps its final height while typing. `instant` skips the animation.
export default function Typewriter({ text, speed = 12, instant = false, keepCursor = false, as: Tag = "span" }) {
  const reduced = useReducedMotion();
  const skip = instant || reduced;
  const [n, setN] = useState(skip ? text.length : 0);

  useEffect(() => {
    if (skip) return setN(text.length);
    setN(0);
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, speed, skip]);

  const typing = n < text.length;
  return (
    <Tag className="typewriter">
      <span className="sr-only">{text}</span>
      <span className="tw-grid" aria-hidden="true">
        <span className="tw-full">{text}</span>
        <span className="tw-live">
          {text.slice(0, n)}
          {(typing || keepCursor) && <span className="cursor" />}
        </span>
      </span>
    </Tag>
  );
}
