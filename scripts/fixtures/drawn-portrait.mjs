/** A painted portrait written the way Ceriga AI writes one: several draw_artwork calls on one 1000-wide grid. */
const B = '#1487b8', D = '#0f5f87', N = '#10293b', L = '#6fb2d0', W = '#ece9e1', O = '#cf9a2b', R = '#8e2630', K = '#0b1116';
const p = (name, shapes) => ({ name, shapes });
const paint = (name, d, line, width, extra = {}) => ({ name, d, line, width, brush: 'dry-brush', ...extra });
export const portraitCalls = [
  { parts: [
    p('Background', [{ name: 'Black', shape: 'rect', box: { x: 500, y: 500, width: 1000, height: 1000 }, fill: K }, paint('Scumble left', 'M-20 90 C160 40 240 130 420 40', '#1b2c38', 60, { opacity: 60 }), paint('Scumble right', 'M860 640 C900 520 980 560 1030 420', '#1b2c38', 70, { opacity: 60 })]),
    p('Neck and shoulders', [
      { name: 'Body', d: 'M-20 1020 L-20 880 C60 820 150 800 215 770 C235 700 225 640 230 590 L735 560 C735 640 730 700 750 760 C840 800 940 830 1020 890 L1020 1020 Z', fill: B },
      { name: 'Neck shadow', d: 'M215 600 C300 800 420 880 520 870 C640 860 710 740 745 600 L760 790 C700 900 640 1000 610 1020 L330 1020 C290 940 250 840 215 780 Z', fill: D, inside: 'Body' },
      { name: 'Deep shadow', d: 'M330 830 C420 900 560 900 660 800 C640 900 560 960 480 960 C400 950 350 900 330 830 Z', fill: N, inside: 'Body' },
      paint('Collarbone left', 'M40 960 C130 900 220 900 320 985', N, 26), paint('Collarbone right', 'M960 960 C860 900 760 910 660 990', N, 26),
      paint('Shoulder light left', 'M-10 890 C70 835 150 815 225 780', O, 16), paint('Shoulder light right', 'M745 770 C830 805 930 835 1010 885', O, 18),
      paint('Neck tendon', 'M262 760 C280 850 290 920 330 1010', W, 11), paint('Neck glow', 'M715 720 C705 800 700 870 690 950', O, 14)]),
    p('Left ear', [{ name: 'Ear', d: 'M205 395 C150 375 105 385 85 425 C65 470 95 520 120 570 C135 615 160 650 205 640 C225 630 228 560 225 500 Z', fill: B, line: O, width: 13, brush: 'dry-brush' }, { name: 'Inner ear', d: 'M190 440 C150 430 130 450 135 490 C145 520 160 530 155 570 C170 600 195 590 200 560 Z', fill: N, inside: 'Ear' }, paint('Ear light', 'M105 440 C130 405 165 405 200 420', L, 18)]),
    p('Right ear', [{ name: 'Ear', d: 'M765 375 C800 315 850 290 885 315 C925 350 905 410 880 460 C865 520 835 575 780 560 C755 540 750 450 765 375 Z', fill: B, line: O, width: 12, brush: 'dry-brush' }, { name: 'Inner ear', d: 'M795 395 C825 350 860 345 868 380 C865 420 835 430 838 470 C830 515 800 520 788 495 Z', fill: N, inside: 'Ear' }, paint('Ear light', 'M785 370 C815 325 850 312 885 335', W, 10)]),
    p('Head', [
      { name: 'Skull', d: 'M190 120 C270 80 380 30 500 22 C640 15 745 90 778 220 C800 330 778 470 745 600 C735 680 700 750 660 800 C600 850 500 870 420 850 C350 835 300 760 260 690 C215 600 175 430 165 290 C160 220 170 160 190 120 Z', fill: B },
      { name: 'Temple light', d: 'M190 110 L330 70 C300 150 250 230 200 330 L160 320 Z', fill: L, inside: 'Skull' },
      { name: 'Jaw shadow left', d: 'M170 420 C230 520 260 600 320 660 C300 720 330 780 400 860 L240 760 Z', fill: D, inside: 'Skull' },
      { name: 'Cheek shadow right', d: 'M790 380 C720 430 690 520 700 600 C700 700 660 770 560 860 L760 820 Z', fill: D, inside: 'Skull' },
      { name: 'Brow shadow', d: 'M190 300 C280 230 420 250 500 330 C600 250 700 230 790 300 L780 380 C680 340 590 360 520 420 C420 340 290 340 200 390 Z', fill: D, inside: 'Skull' },
      paint('Forehead stroke', 'M330 190 C450 140 600 150 720 210', D, 20, { opacity: 80 }), paint('Forehead light', 'M400 120 C500 95 590 100 660 130', L, 22, { opacity: 80 }),
      paint('Cheek stroke left', 'M250 520 C290 570 330 600 380 610', L, 24), paint('Cheek stroke right', 'M640 470 C680 500 700 540 705 590', L, 20), paint('Chin light', 'M420 800 C480 825 560 820 610 785', L, 26)]),
  ] },
  { parts: [
    p('Hair', [{ name: 'Hair', d: 'M480 70 C500 20 560 -10 610 5 L650 -15 L668 12 L730 0 L728 34 L800 40 L778 70 L842 92 L800 112 L838 150 L798 160 L820 215 C815 250 800 280 790 300 C775 220 745 150 690 112 C620 80 550 72 480 70 Z', fill: N, line: N, width: 10, brush: 'dry-brush' }, paint('Strands', 'M560 45 C640 40 720 80 760 150', '#24506b', 9), paint('Strands two', 'M620 25 C700 40 760 90 790 170', '#24506b', 7)]),
    p('Left eye', [
      { name: 'Socket', d: 'M205 345 C270 260 400 255 490 330 C470 400 400 440 320 440 C260 430 225 390 205 345 Z', fill: N },
      { name: 'White', d: 'M235 352 C290 292 390 288 465 335 C440 392 380 420 325 416 C285 405 255 380 235 352 Z', fill: W },
      { name: 'Iris', shape: 'ellipse', box: { x: 385, y: 352, width: 66, height: 66 }, fill: O, inside: 'White' }, { name: 'Pupil', shape: 'ellipse', box: { x: 385, y: 352, width: 32, height: 32 }, fill: K }, { name: 'Glint', shape: 'ellipse', box: { x: 394, y: 341, width: 9, height: 9 }, fill: W },
      paint('Lid light', 'M200 350 C240 315 290 285 345 270', W, 13), paint('Lower lid', 'M215 370 C250 425 300 450 360 440', W, 11), paint('Bag', 'M250 470 C310 500 380 490 430 455', N, 14)]),
    p('Right eye', [
      { name: 'Squeeze', d: 'M580 380 C650 320 720 305 780 330 C750 370 690 400 640 405 C615 402 595 395 580 380 Z', fill: N },
      paint('Crease 1', 'M595 378 C650 345 710 312 765 285', W, 11), paint('Crease 2', 'M600 382 C660 362 725 350 775 352', W, 10), paint('Crease 3', 'M598 388 C660 392 720 398 768 412', W, 12), paint('Fold', 'M590 420 C650 440 710 440 750 425', N, 12)]),
    p('Brows', [{ name: 'Left brow', d: 'M255 262 C340 235 430 262 525 312 L520 345 C440 305 350 280 262 288 Z', fill: N, line: N, width: 12, brush: 'dry-brush' }, { name: 'Right brow', d: 'M575 330 C620 285 690 240 775 232 L782 256 C710 275 640 315 590 362 Z', fill: N, line: N, width: 12, brush: 'dry-brush' }, paint('Frown', 'M545 240 C530 275 535 300 545 330', N, 14), paint('Frown light', 'M400 218 C450 228 495 248 530 280', W, 12)]),
    p('Nose', [{ name: 'Nose shadow', d: 'M545 330 C570 410 610 480 615 520 C600 560 500 570 440 545 C450 500 500 470 515 420 Z', fill: D }, { name: 'Nostril left', d: 'M440 540 C445 505 475 495 510 515 C500 540 470 550 440 540 Z', fill: N }, { name: 'Nostril right', d: 'M560 520 C580 495 610 500 622 530 C600 545 575 542 560 520 Z', fill: N }, paint('Bridge', 'M555 330 C525 385 520 410 545 460 C560 490 550 520 530 545', W, 15), paint('Bridge glow', 'M570 320 C555 350 545 375 535 400', O, 14)]),
  ] },
  { parts: [
    p('Mouth and teeth', [
      { name: 'Mouth', d: 'M345 655 C400 610 560 560 660 550 C680 610 690 680 672 730 C560 735 420 765 325 775 C315 735 325 690 345 655 Z', fill: K, line: R, width: 26, brush: 'dry-brush' },
      ...[[352, 668, 398, 640, 402, 690, 356, 706], [408, 634, 452, 616, 456, 678, 410, 688], [462, 612, 520, 592, 524, 664, 464, 676], [582, 578, 622, 568, 634, 636, 586, 648]].map(([a, b, c, d, e, f, g, h], i) => ({ name: `Top tooth ${i + 1}`, d: `M${a} ${b} L${c} ${d} L${e} ${f} C${e - 14} ${f + 8} ${g + 12} ${h + 6} ${g} ${h} Z`, fill: W })),
      { name: 'Gold tooth', d: 'M530 592 L574 580 L580 646 C566 658 546 662 532 656 Z', fill: O, line: O, width: 4, brush: 'gouache' },
      ...[[338, 764, 362, 716, 394, 752], [398, 754, 420, 702, 454, 744], [462, 742, 474, 692, 512, 736], [518, 734, 536, 684, 562, 728], [568, 726, 588, 672, 614, 722], [620, 720, 640, 660, 662, 716]].map(([a, b, c, d, e, f], i) => ({ name: `Bottom tooth ${i + 1}`, d: `M${a} ${b} L${c - 8} ${d + 4} L${c + 12} ${d} L${e} ${f} Z`, fill: W }))]),
    p('Contour lines', [paint('Jaw left', 'M195 400 C200 460 225 590 255 690 C300 730 325 790 345 830 C420 870 500 865 560 840', W, 13), paint('Jaw right', 'M780 380 C755 440 765 520 735 600 C725 660 690 750 655 800', W, 12), paint('Laugh line left', 'M440 575 C390 600 330 640 305 700', W, 13), paint('Laugh line right', 'M640 530 C675 590 700 680 690 740', W, 12), paint('Temple gold', 'M675 105 C715 150 740 200 765 270', O, 16), paint('Cheek gold', 'M225 455 C265 470 295 495 320 525', O, 12), paint('Skull edge', 'M190 125 C170 180 160 250 170 320', L, 14)]),
    p('Scars', [paint('Scar 1', 'M200 205 C250 160 300 110 350 75', R, 13), paint('Scar 2', 'M205 245 C260 195 320 150 370 100', R, 15), paint('Scar 3', 'M285 215 C315 185 350 155 385 130', R, 12), paint('Scar 4', 'M225 295 C240 275 250 262 262 250', R, 12)]),
  ] },
];
