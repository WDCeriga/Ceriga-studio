/** How the user started or last edited the project — drives “Open / Continue” links. */
export type ProjectFlowType = 'techpack' | 'packaging' | 'manufacturer';

export function builderPath(
  productId: string,
  flow: ProjectFlowType,
  projectId?: string,
): string {
  let path: string;
  if (productId === 'labels') {
    path = '/labels';
  } else if (flow === 'packaging') {
    path = '/packaging';
  } else if (flow === 'manufacturer') {
    path = `/studio/manufacturer?productId=${encodeURIComponent(productId)}`;
  } else {
    // Saved garment projects reopen in the current Builder, not the legacy one.
    path = `/builder/${productId}?builder=redesign`;
  }

  if (!projectId) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}projectId=${encodeURIComponent(projectId)}`;
}
