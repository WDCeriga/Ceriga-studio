/**
 * How garments people name are really cut, in terms of what shows in a straight front view. Image models draw the
 * common version of everything (a six-panel cap whatever is asked), so the count is worked out here, not hoped for.
 */
const COUNTS: Record<string, number> = { four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, twelve: 12 };
export function capPanels(words: string): number | null {
  const found = /\b(\d{1,2}|four|five|six|seven|eight|ten|twelve)[\s-]*panel(?:led|ed|s)?\b/i.exec(words);
  if (!found || !/\b(caps?|hats?|snapbacks?|truckers?|newsboy|baker ?boy|flat ?cap|strapbacks?|dad hat)\b/i.test(words)) return null;
  const count = COUNTS[found[1].toLowerCase()] ?? Number(found[1]);
  return count >= 4 && count <= 12 ? count : null;
}
/** Where the crown seams sit in front view: how far out from the centre line, as a share of half the crown's width. */
const seamPlaces = (count: number) => Array.from({ length: Math.floor((count - 1) / 4) }, (_, index) => `${Math.round(Math.sin((index + 1) * 2 * Math.PI / count) * 100)}%`).join(' and ');
function capFacts(count: number) {
  if (count === 5) return 'A 5-panel cap: ONE wide front panel covers the whole forehead with no centre seam. One curved seam on each side of it runs up to the top, and a narrow slice of a side panel shows beyond each seam. Exactly 3 crown shapes are visible from the front.';
  if (count === 7) return 'A 7-panel cap: one wide flat front panel with no centre seam, then three panels each side going round. From the front: the front panel plus two narrowing side panels each side. Exactly 5 crown shapes are visible, split by 4 curved seams that meet at the top button.';
  if (count % 2) return `A ${count}-panel cap: one panel centred at the front, the rest equal wedges meeting at the top button.`;
  const visible = count / 2, seams = visible - 1;
  // An even crown with a seam at the centre front shows exactly its front half.
  return visible % 2
    ? `A ${count}-panel cap: the crown is ${count} wedges meeting at the top button. A seam runs up the centre front, with ${(visible - 1) / 2 === 1 ? 'one full panel' : `${(visible - 1) / 2} full panels`} on each side of it and a narrow slice of the next panel at each edge. Exactly ${visible + 1} crown shapes are visible from the front, split by ${visible} seams: one straight centre seam and curved seams each side that leave the crown's edge about ${seamPlaces(count)} of the way out from the centre at the base.`
    : `A ${count}-panel cap: the crown is ${count} equal narrow wedges meeting at the top button. From directly in front exactly ${visible} wedges are visible, ${visible / 2} on each side of a straight centre-front seam. That is ${seams} seams in the crown: the centre one is straight and the others curve outwards like lines on a globe, all of them starting at the peak seam or sweatband edge and meeting at the single button at the top. At the base the side seams sit about ${seamPlaces(count)} of the way out from the centre, so these panels are clearly narrower than a six-panel cap's.`;
}
/** Facts that hold for this description, as plain sentences. Empty when there is nothing special to say. */
export function constructionFacts(words: string): string {
  const facts: string[] = [], count = capPanels(words);
  if (count) facts.push(capFacts(count));
  else if (/\btrucker/i.test(words)) facts.push('A trucker cap: one tall foam front panel with a gently curved top, mesh side panels either side, top button and curved peak.');
  if (/\b(caps?|snapbacks?|truckers?|strapbacks?|dad hats?)\b/i.test(words) && !/\b(swim|shower|beanie)\b/i.test(words)) facts.push('A cap seen straight from the front: a rounded crown with one eyelet near the top of each visible panel when it has eyelets, a small covered button at the very top, and the peak below as its own closed shape, foreshortened: a shallow crescent far wider than it is tall, never a deep bowl or bib, curved or flat as the style asks, with fine even rows of dashed topstitching that follow its edge. The peak joins the crown along one solid curved seam. No neck, no sleeves, no body.');
  if (/\bnewsboy|baker ?boy\b/i.test(words)) facts.push('A newsboy cap: the crown is full and floppy, wider than the band, with a short stiff peak partly under it.');
  if (/\bbucket hats?\b/i.test(words)) facts.push('A bucket hat: a flat oval top, a side wall that slopes out slightly, and a brim running all the way round with rows of topstitching.');
  if (/\braglan\b/i.test(words)) facts.push('Raglan sleeves: diagonal seams run from the neckline to the underarm; there are no shoulder seams.');
  if (/\bcargo\b/i.test(words)) facts.push('Cargo pockets sit on the outer thigh, across the side seam, with a flap, so only part of each shows from the front.');
  return facts.join(' ');
}
