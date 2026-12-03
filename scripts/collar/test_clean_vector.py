import io
import unittest
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
import resvg_py

from clean_vector import part_svg


class CleanVectorTests(unittest.TestCase):
    def pocket(self):
        image=Image.new('L',(256,256))
        draw=ImageDraw.Draw(image)
        draw.polygon([(50,40),(205,40),(205,195),(180,220),(75,220),(50,195)],fill=255)
        fabric=np.asarray(image)>0
        ink=fabric & ~ndimage.binary_erosion(fabric,iterations=2)
        ink[60,65:190]=True
        for x in range(65,190,12):ink[72,x:x+6]=True
        return fabric,ink

    def test_colour_changes_fabric_not_only_lines(self):
        fabric,ink=self.pocket()
        svg=part_svg(fabric,ink).replace('fill="#000000"','fill="#3faabb"')
        image=Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string=svg,width=256,height=256))).convert('RGBA')
        self.assertEqual(image.getpixel((128,128)),(63,170,187,255))
        self.assertEqual(image.getpixel((10,10))[3],0,'No background card or photograph')
        root=ET.fromstring(svg)
        paths=list(root.iter('{http://www.w3.org/2000/svg}path'))
        self.assertTrue(all(p.get('fill')=='none' for p in paths if p.get('data-line-kind')))
        self.assertTrue(any(p.get('stroke-width')=='2.4' for p in paths),'Preserve separate stitch dashes')
        self.assertTrue(any(p.get('stroke-width')=='3.6' for p in paths),'Retain a real seam path')
        self.assertLess(len(svg),45000,'Simple pockets must not become dense raw-ink traces')

    def test_holes_and_silhouette_are_preserved(self):
        fabric,ink=self.pocket()
        fabric[100:150,100:150]=False
        ink=fabric & ~ndimage.binary_erosion(fabric,iterations=2)
        svg=part_svg(fabric,ink).replace('fill="#000000"','fill="#3faabb"')
        image=Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string=svg,width=256,height=256))).convert('RGBA')
        self.assertEqual(image.getpixel((125,125))[3],0,'A genuine opening must remain open after recolouring')
        alpha=np.asarray(image)[...,3]>128
        self.assertGreater((alpha&fabric).sum()/(alpha|fabric).sum(),.97)

    def test_stray_islands_cannot_be_installed(self):
        fabric,ink=self.pocket()
        for x in range(5,245,10):fabric[5,x]=True
        with self.assertRaisesRegex(ValueError,'Stray fabric islands'):
            part_svg(fabric,ink)


if __name__=='__main__':unittest.main()
