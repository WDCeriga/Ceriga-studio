export type PanellingPoint = { x: number; y: number };

export interface SeamAnchor extends PanellingPoint {
  id: string;
  handleMode?: 'corner' | 'smooth' | 'independent';
  incoming?: PanellingPoint;
  outgoing?: PanellingPoint;
  boundaryId?: string;
}

export interface PanellingSeam {
  id: string;
  label: string;
  parentSurfaceId?: string;
  view?: 'front' | 'back';
  fit?: string;
  anchors: SeamAnchor[];
  construction: 'standard';
  finish?: 'plain' | 'topstitch' | 'double' | 'flatlock' | 'exposed' | 'piping' | 'overlock' | 'binding' | 'raw' | 'taped' | 'hidden' | 'zigzag' | 'chain' | 'lapped' | 'coverstitch' | 'mesh';
  seamColour?:string;
  threadColour?: string;
  finishWidth?: number;
  stitchLength?: number;
  mirrorGroupId?: string;
  mirrorLinked?: boolean;
  /** Set while a ready-made layout is unchanged, so choosing another one can replace it. */
  layout?: string;
}

export interface BoundaryLoop {
  fit?: string;
  view?: 'front' | 'back';
  id: string;
  role: 'outer' | 'hole';
  surfaceId?: string;
  points: PanellingPoint[];
}

export interface PanelRegion {
  id: string;
  legacyId?:string;
  label: string;
  parentId: string;
  path: string;
  points: PanellingPoint[];
  area: number;
  seamIds: string[];
  fillOverride?: string;
  /** The fabric here is cut away, showing the inside of the garment. */
  opening?: boolean;
  view?: 'front' | 'back';
  fit?: string;
}

export interface GraphNode extends PanellingPoint {
  id: string;
  kind: 'anchor' | 'boundary' | 'intersection';
  seamIds: string[];
  surfaceIds?: string[];
}

export interface PanellingTopology {
  nodes: GraphNode[];
  edges: { id: string; from: string; to: string; kind: 'boundary' | 'seam'; seamId?: string }[];
  panels: PanelRegion[];
}