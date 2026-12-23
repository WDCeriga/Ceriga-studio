# Artwork Studio: creative level

What was missing between Artwork Studio and the level of work our customers admire, and what was added. The references that started this set a level, not a list of styles: nothing in the product points to them.

## Already there
Cut-outs, layers, masks, line halftone, photocopy, embroidery, picture-in-letters, brushes, blends, repeats, perspective, shadows, distress.

## Added for everyone
| Gap | Now |
|---|---|
| Drawing a photo in lines or dots | Looks: Engraving (rings, straight, waves), Stipple, Contour lines |
| Slicing, smearing and liquid distortion of pictures | Look: Slice and stretch |
| Scissor-cut paper collage | Look: Paper cut |
| One-ink looks always brought a paper block with them | "Print on" paper, light cloth or dark cloth, on all eight one-ink looks |
| Letters that melt together | Text effect: Melted |
| Cut and shifted type | Text effect: Sliced |
| Liquid metal lettering | Chrome has a Liquid style |
| Display type with character | 27 more open-licence fonts (227 total) |

All stay live and editable. Saved designs look the same as before.

## Ceriga AI in Artwork
- **It asks before it guesses.** If the look is open, `ask_creative_brief` shows ideas it invented for that request, sketched in one low-cost picture, plus quick questions. A detailed prompt, attached references or "surprise me" skips this.
- **No menu of styles.** There is no list of directions in the code or the instructions. Ideas start from the subject.
- **It keeps moving.** `ceriga.ai.ideas.v1` in the browser remembers the last 60 ideas shown and 24 picked, per device. Shown ideas are not repeated; picks tell it the person's taste.
- **It finishes.** When new artwork seems done, the studio shows the AI the piece once and asks it to judge and push it (`ART_REVIEW` in `useAssistant.ts`). This adds a step or more to each new artwork.
- It can now set every look and effect setting, put a picture in letters, and use the whole font catalogue.

## Limits
- Letters grown into one another by hand still need a generated lettering picture, or the pen and combine tools.
- Generated people are likenesses, not photographs. The card suggests uploading a photo.
- Idea memory is on the device, not on the account.

## Checks
`node scripts/verify-creative-looks.mjs`, `node scripts/verify-image-looks.mjs`, `node scripts/ai-eval/verify-artwork-ai-adapter.mjs`. The AI rules in `shared/assistant` load once when the dev server starts: restart it after changing them. Production needs the `ceriga-assistant` function deployed.
