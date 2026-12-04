import { useEffect } from 'react';

/** Customer pages use the Builder's light look while they are open (styles in studio-light.css). */
export function useStudioLight() {
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.add('studio-light');
    root.classList.remove('dark');
    return () => {
      root.classList.remove('studio-light');
      if (wasDark) root.classList.add('dark');
    };
  }, []);
}
