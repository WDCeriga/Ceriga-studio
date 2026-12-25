# Final artwork review

Every successful artwork mutation invalidates the last viewed revision. Before completing, the conversation engine supplies a settled render for review. If the review makes corrections, it must receive and assess a fresh render after those corrections. Up to three automatic review rounds are allowed within the existing request and step limits; no automatic paid image regeneration is introduced. If the final render fails or the correction budget ends with unviewed edits, the reply explicitly marks the result unverified instead of repeating a success claim.

Canvas captures wait for fonts, vector text, image and text effects, warps and stable artwork frames. The view tool includes measured artboard-edge diagnostics, separating potentially clipped text from other edge crops so deliberate photo bleed is preserved. These checks complement the visual image; they are not an aesthetic score or a guarantee of reference accuracy.

Regression coverage exercises the real conversation hook: one edit receives a review, a subsequent correction receives a second view, a failed view cannot claim success, the correction loop is bounded, and one billing reservation stays open through review. A browser fixture verifies actual clipped text frames are reported and a corrected frame clears the warning.
