import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { listProjects, type ProjectListItem } from '../lib/projectsDb';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { listLocalProjects, type LocalProject } from '../lib/localProjects';
import { builderSteps } from '../data/builderSteps';
import { friendlyError } from '../lib/friendlyError';

/** A draft saved on this device, shaped like a cloud project row. */
function fromLocal(p: LocalProject): ProjectListItem {
  const state = (p.state ?? {}) as Record<string, unknown>;
  const at = p.updated_at ?? new Date(0).toISOString();
  return {
    id: p.id,
    product_id: p.product_id,
    name: p.name || 'Untitled project',
    garment_type: p.flow_type === 'packaging' ? 'packaging' : p.product_id === 'labels' ? 'labels' : typeof state.garmentType === 'string' ? state.garmentType : 'tshirt',
    flow_type: p.flow_type ?? 'techpack',
    progress: Math.round(Math.min(100, Math.max(0, (p.current_step / builderSteps.length) * 100))),
    current_step: p.current_step,
    state,
    updated_at: at,
    created_at: at,
  };
}

/** The signed-in customer's saved projects, newest first. */
export function useProjects() {
  const { isAuthenticated, authReady } = useAuth();
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      // No cloud database: the Builder saves drafts on this device instead.
      try {
        const local = await listLocalProjects();
        setProjects(local.map(fromLocal).sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
      } catch {
        setProjects([]);
      }
      setLoading(false);
      return;
    }
    if (!isAuthenticated) {
      setProjects([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setProjects(await listProjects());
    } catch (err) {
      toast.error(friendlyError(err, 'Your projects couldn’t be loaded. Refresh the page to try again.'));
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (authReady) void refresh();
  }, [authReady, refresh]);

  return { projects, setProjects, loading, refresh };
}
