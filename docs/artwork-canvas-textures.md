# Artwork canvas textures

Background now offers fine grain, paper and folded paper in two editable slots: behind artwork and over artwork. These are ordinary image layers with saved canvasTexture metadata in the existing asset_projects.elements JSON, so no database schema change is required. They support layer visibility, ordering, unlocking, undo, save and normal artwork export. They export even when the background colour is None. Strength, size and variation remain editable; resizing the canvas refits managed texture layers without changing other artwork.

Images also have a non-destructive Grain filter using the existing grain renderer. Text, shapes and drawing effects retain their existing grain controls. Ceriga AI uses edit_canvas_texture for asset canvases and apply_image_filter/apply_effect for individual objects.

The AI preview now captures the asset artboard rather than its outer workspace. A browser regression checks opposite corners at three zoom levels without changing the live camera, actual texture PNG export, and the Background controls at laptop and iPad sizes.

Checks: npm run test:artwork-director; npm run test:artwork-snapshot:browser; npm run typecheck; npm run build.
