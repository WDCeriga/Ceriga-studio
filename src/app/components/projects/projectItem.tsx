import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ProjectThumb } from '../studio/ProjectThumb';
import type { ProjectListItem } from '../../lib/projectsDb';

/** The garment picture is only drawn once its card comes near the screen: long lists open at once. */
export function LazyThumb({ project }: { project: ProjectListItem }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); watch.disconnect(); } }, { rootMargin: '400px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return <span ref={ref} className="pj-render" data-ls-thumb={project.id}><span className="pj-hq">{seen && <ProjectThumb project={project} />}</span></span>;
}

/** Shared by project and group cards and rows: inline rename and the actions menu. */
export function useItem({ id, name: saved }: { id: string; name: string }, onRename: (id: string, name: string) => void, label = 'Project name') {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(saved);
  const field = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setName(saved), [saved]);
  useEffect(() => { if (editing) field.current?.select(); }, [editing]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); menuRef.current?.querySelector<HTMLElement>('button')?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [menu]);
  const commit = () => {
    setEditing(false);
    const next = name.trim();
    if (next && next !== saved) void onRename(id, next); else setName(saved);
  };
  const nameField = (
    <input
      ref={field}
      className="pj-rename"
      value={name}
      aria-label={label}
      onChange={(e) => setName(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setName(saved); setEditing(false); } }}
    />
  );
  return { menu, setMenu, editing, setEditing, menuRef, nameField };
}

/** Open upwards when there is no room below, so every option stays on screen without scrolling. */
export function useMenuUp(item: ReturnType<typeof useItem>, page?: unknown) {
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!item.menu) { setUp(false); return; }
    const wrap = item.menuRef.current, menu = wrap?.querySelector<HTMLElement>('.pj-menu');
    if (!wrap || !menu) return;
    const anchor = wrap.getBoundingClientRect(), room = window.innerHeight - anchor.bottom, need = menu.offsetHeight + 12;
    setUp(room < need && anchor.top > room);
  }, [item.menu, item.menuRef, page]);
  return up;
}
