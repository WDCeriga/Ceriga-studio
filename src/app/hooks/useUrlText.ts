import { useEffect, useRef, useState } from 'react';

/**
 * A text box whose value lives in the URL (search boxes). Writing the URL on every key re-renders the
 * whole page through the router, so fast typing dropped letters and the caret sat at the start until it
 * caught up. The box keeps its own text and writes the URL shortly after typing stops.
 */
export function useUrlText(fromUrl: string, write: (value: string) => void, delay = 160) {
  const [text, setText] = useState(fromUrl);
  const written = useRef(fromUrl);
  const timer = useRef<number | undefined>(undefined);
  const latestWrite = useRef(write);
  latestWrite.current = write;
  // Outside changes (Clear, back button, links) still reach the box.
  useEffect(() => {
    if (fromUrl !== written.current) { written.current = fromUrl; window.clearTimeout(timer.current); setText(fromUrl); }
  }, [fromUrl]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const change = (value: string) => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { written.current = value; latestWrite.current(value); }, delay);
  };
  return [text, change] as const;
}
