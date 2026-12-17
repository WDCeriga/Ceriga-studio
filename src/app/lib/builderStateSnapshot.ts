/** Imported geometry and source images are immutable: tools replace this branch when editing it.
 * Sharing it across undo/version snapshots avoids cloning megabytes of unchanged SVG/image data.
 * The remaining editor fields retain the existing independent deep-copy behaviour.
 */
export function snapshotBuilderState<T extends {importedGarment?:unknown}>(state:T):T {
 const {importedGarment,...editable}=state;
 const snapshot=structuredClone(editable) as T;
 if(Object.prototype.hasOwnProperty.call(state,'importedGarment'))snapshot.importedGarment=importedGarment;
 return snapshot;
}
