import { useEffect, useState } from 'react';
import { calmMoment } from '../../lib/calmMoment';
import { ProjectThumb } from './ProjectThumb';
import type { ProjectListItem } from '../../lib/projectsDb';

export type CoverJob = Pick<ProjectListItem, 'id' | 'updated_at' | 'garment_type' | 'flow_type' | 'product_id' | 'state'>;

/** Wait this long after the last edit, so drawing the picture never gets in the way of editing. */
const QUIET_MS = 4000;

/**
 * After the Builder saves, draws that saved version once, out of sight, with the same drawing the project
 * cards use, and stores its picture with the project. Lists then show the picture without drawing anything.
 * Any edit before it starts (or while it draws) puts it off; the next save brings a new job.
 */
export default function BuilderCover({ job, editing }: { job: CoverJob | null; editing: unknown }) {
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const key = job ? `${job.id}:${job.updated_at}` : null;
  useEffect(() => {
    setReady(false);
    if (!key || done === key) return;
    let live = true;
    // Holding a zip, a brush or a print is editing too, before it changes anything saved.
    const timer = window.setTimeout(() => { void calmMoment(QUIET_MS, 60000).then(() => { if (live) setReady(true); }); }, QUIET_MS);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key, editing, done]);
  if (!job || !ready || done === key) return null;
  return (
    <div aria-hidden="true" style={{ position: 'fixed', left: -20000, top: 0, width: 320, height: 300, pointerEvents: 'none', contain: 'strict' }}>
      <ProjectThumb project={job} onPicture={() => setDone(key)} />
    </div>
  );
}
