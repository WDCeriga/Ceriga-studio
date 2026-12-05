import { useEffect } from 'react';

/** Customer pages use the Builder's light look while they are open (styles in studio-light.css). */
export function useStudioLight() {
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.add('studio-light');
    root.classList.remove('dark');
    return () => {
      // index.html's early "app-light" (no black flash on load) ends with the customer pages too.
      root.classList.remove('studio-light', 'app-light');
      if (wasDark) root.classList.add('dark');
    };
  }, []);
}
