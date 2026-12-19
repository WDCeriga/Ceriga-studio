import {createContext} from 'react';
export const ArtworkResolutionContext=createContext(1);

/** Library/layer previews use a bounded raster size; exports never set this context. */
export const ArtworkThumbnailContext=createContext(false);

export const ArtworkExportContext=createContext(false);
