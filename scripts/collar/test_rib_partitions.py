"""Ribbed cloth is separated from plain cloth along a drawn join, and thin leftovers join their panel."""
import unittest

import numpy as np
from PIL import Image, ImageDraw

from garment_construction_regions import _candidate_cells, _classify


def sleeve(join: bool, ribs: bool = True) -> np.ndarray:
    page = Image.new("L", (1024, 1024), 255)
    draw = ImageDraw.Draw(page)
    draw.rectangle((300, 200, 600, 800), outline=0, width=4)
    if ribs:
        for x in range(312, 460, 10):
            draw.line((x, 215, x, 785), fill=0, width=2)
    if join:
        # A frayed join with gaps wider than ordinary stitch gaps.
        for top in range(200, 800, 100):
            draw.line([(470 + (7 if y % 12 else -7), y) for y in range(top, top + 80, 6)], fill=0, width=3)
    return np.asarray(page) < 128


class RibsLeftOffTheBack(unittest.TestCase):
    def test_ribs_go_seams_and_stitching_stay(self):
        from clean_flat import without_ribs
        page = Image.fromarray(np.where(sleeve(True), 0, 255).astype(np.uint8)).convert("RGB")
        draw = ImageDraw.Draw(page)
        # Two rows of topstitching inside the plain half.
        for x in (560, 570):
            for y in range(220, 780, 14):
                draw.line((x, y, x, y + 7), fill=0, width=2)
        before = np.asarray(page.convert("L")) < 128
        cleared, ribs = without_ribs(page)
        after = np.asarray(cleared.convert("L")) < 128
        self.assertEqual(ribs, 15)
        self.assertFalse(after[230:770, 310:455].any())
        for area in (np.s_[200:801, 298:303], np.s_[200:801, 460:480], np.s_[200:801, 555:575]):
            self.assertTrue((after[area] == before[area]).all())

    def test_a_drawing_without_ribs_is_untouched(self):
        from clean_flat import without_ribs
        page = Image.fromarray(np.where(sleeve(True, ribs=False), 0, 255).astype(np.uint8)).convert("RGB")
        self.assertEqual(without_ribs(page)[1], 0)


class RibPartitions(unittest.TestCase):
    def cells(self, ink):
        labels, candidates, _ = _candidate_cells(ink, "front", 0)
        return labels, [c for c in candidates if (labels == c["_label"]).sum() > 5000]

    def test_splits_along_a_join_with_gaps(self):
        labels, cells = self.cells(sleeve(True))
        self.assertEqual(len(cells), 2)
        self.assertNotEqual(labels[500, 345], labels[500, 540])
        # The edge follows the join, including across its gaps.
        self.assertEqual(labels[290, 464], labels[500, 345])
        self.assertEqual(labels[290, 477], labels[500, 540])

    def test_ribs_ending_in_open_cloth_split_nothing(self):
        self.assertEqual(len(self.cells(sleeve(False))[1]), 1)

    def test_a_rib_touching_its_seam_makes_no_stripe(self):
        page = Image.fromarray(np.where(sleeve(False), 0, 255).astype(np.uint8))
        draw = ImageDraw.Draw(page)
        for x in range(462, 596, 10):
            draw.line((x, 200 if x in (482, 502) else 215, x, 700), fill=0, width=2)
        self.assertEqual(len(self.cells(np.asarray(page) < 128)[1]), 1)

    def test_plain_cloth_is_untouched(self):
        self.assertEqual(len(self.cells(sleeve(True, ribs=False))[1]), 1)

    def test_sliver_joins_its_panel_but_an_opening_does_not(self):
        page = Image.new("L", (1024, 1024), 255)
        draw = ImageDraw.Draw(page)
        draw.rectangle((300, 200, 600, 800), outline=0, width=4)
        draw.line((314, 200, 314, 800), fill=0, width=3)
        ink = np.asarray(page) < 128
        for reason, regions in (("Tapered sliver along the ragged edge", 2), ("Narrow neck opening", 1)):
            labels, candidates, _ = _candidate_cells(ink, "front", 0)
            wide = max(candidates, key=lambda c: (labels == c["_label"]).sum())["id"]
            thin = next(c["id"] for c in candidates if c["id"] != wide)
            output, _, _ = _classify({"regions": [{"id": "body", "label": "Body", "semanticType": "body", "candidateIds": [wide],
                                                   "confidence": .9, "evidence": "Main panel"}],
                                      "excluded": [{"candidateIds": [thin], "reason": reason}]}, candidates, labels, "front")
            self.assertEqual(len(output[0]["candidateIds"]), regions)

    def test_skipped_cloth_becomes_a_panel_but_an_opening_does_not(self):
        page = Image.new("L", (1024, 1024), 255)
        draw = ImageDraw.Draw(page)
        draw.rectangle((300, 200, 600, 800), outline=0, width=4)
        draw.rectangle((600, 200, 720, 800), outline=0, width=4)
        ink = np.asarray(page) < 128
        for reason, regions in (("Contains both plain outer sleeve cloth and the plain cuff end", 2), ("Gap between sleeve and body", 1)):
            labels, candidates, _ = _candidate_cells(ink, "back", 0)
            wide = max(candidates, key=lambda c: (labels == c["_label"]).sum())["id"]
            other = next(c["id"] for c in candidates if c["id"] != wide)
            output, _, _ = _classify({"regions": [{"id": "body", "label": "Body", "semanticType": "body", "candidateIds": [wide],
                                                   "confidence": .9, "evidence": "Main panel"}],
                                      "excluded": [{"candidateIds": [other], "reason": reason}]}, candidates, labels, "back")
            self.assertEqual(len(output), regions)

    def test_specks_in_a_frayed_edge_are_coloured(self):
        page = Image.new("L", (1024, 1024), 255)
        draw = ImageDraw.Draw(page)
        draw.rectangle((300, 200, 600, 800), outline=0, width=4)
        draw.rectangle((400, 400, 403, 403), outline=0)
        draw.rectangle((400, 450, 407, 457), outline=0)
        ink = np.asarray(page) < 128
        labels, candidates, _ = _candidate_cells(ink, "front", 0)
        body = max(candidates, key=lambda c: (labels == c["_label"]).sum())
        self.assertEqual(labels[401, 401], body["_label"])
        output, _, _ = _classify({"regions": [{"id": "body", "label": "Body", "semanticType": "body", "candidateIds": [body["id"]],
                                               "confidence": .9, "evidence": "Main panel"}]}, candidates, labels, "front")
        self.assertEqual(len(output[0]["candidateIds"]), len(candidates))


if __name__ == "__main__":
    unittest.main()
