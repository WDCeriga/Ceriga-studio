import base64
import io
import json
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image, ImageDraw
import asset_profiles as profiles

class PresetUploadTests(unittest.TestCase):
    def mask(self, box):
        image=Image.new("RGBA",(2048,2048));ImageDraw.Draw(image).rectangle(box,fill="black")
        out=io.BytesIO();image.save(out,format="PNG")
        return base64.b64encode(out.getvalue()).decode()

    def test_target_mask_keeps_actual_canvas_geometry(self):
        mask=profiles.target_mask({"targetMasks":{"body":self.mask((400,200,1500,1800))}},"body")
        self.assertEqual(mask.shape,(2048,2048));self.assertTrue(mask[300,600]);self.assertFalse(mask[100,600])
        for invalid in ("not base64",base64.b64encode(b"not png").decode()):
            with self.assertRaises(ValueError):profiles.target_mask({"targetMasks":{"body":invalid}},"body")

    def test_necks_register_to_current_preset_not_slim_tee(self):
        for family in ("tshirt","hoodie","tanktop"):
            request={"garmentType":family,"fit":"oversized","view":"back","targetMasks":{"body":self.mask((300,200,1700,1800)),"neck":self.mask((700,200,1300,400))}}
            svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path d="M700 200H1300V400H700Z"/></svg>'
            result={"neckSvg":svg,"bodySvg":svg,"collarTopology":{}}
            with patch.object(profiles.collar,"build_from_drawing",return_value=result) as register:
                asset=profiles.CollarRegistrationProfile().register(Image.new("RGB",(512,512),"white"),request)
            self.assertEqual(asset["compatibility"],{"garmentTypes":[family],"fits":["oversized"],"views":["back"]})
            self.assertEqual(register.call_args.kwargs["socket_masks"]["body"].shape,(2048,2048))
            self.assertEqual(asset["registration"]["socket"],"current-garment-neck-v1")

    def test_pockets_have_family_scoped_compatibility(self):
        drawing=Image.new("RGB",(512,512),"white");ImageDraw.Draw(drawing).rectangle((130,100,380,410),outline="black",width=3)
        for family in ("tshirt","hoodie","trousers","tanktop"):
            asset=profiles.PocketPlacementProfile().register(drawing,{"garmentType":family,"fit":"regular","view":"front","detailType":"pocket"})
            self.assertEqual(asset["compatibility"]["garmentTypes"],[family])
            profiles.validate_svg(asset["svg"])
            if family=="trousers":self.assertLess(asset["registration"]["defaultTransform"]["y"],.3)

class GarmentFidelityReviewTests(unittest.TestCase):
    def review(self,result):
        from asset_providers import AstraProvider
        provider=object.__new__(AstraProvider);provider.model="offline-model"
        payload={"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":json.dumps(result)}]}]}
        from unittest.mock import Mock
        provider.transport=Mock();provider.transport.post.return_value=payload
        return provider.reviewWholeGarmentRaster(Image.new("RGB",(100,100),"white"),Image.new("RGB",(100,100),"white"),{"view":"back"})

    def test_wrong_view_cannot_pass(self):
        result=self.review({"passed":True,"sourceView":"back","generatedView":"front","issues":[]})
        self.assertFalse(result["passed"]);self.assertTrue(result["issues"]);self.assertTrue(result["wrong"])

    def test_a_missing_part_is_not_the_wrong_garment(self):
        result=self.review({"passed":False,"sourceView":"back","generatedView":"back","issues":[{"text":"Pocket missing","severity":"blocking"}]})
        self.assertTrue(result["blocked"]);self.assertFalse(result["wrong"])

    def test_correct_view_can_pass_without_measurements(self):
        self.assertTrue(self.review({"passed":True,"sourceView":"back","generatedView":"back","issues":[]})["passed"])

    def test_invalid_review_fails_closed(self):
        for result in ({},None,[],{"passed":"yes","issues":[]}):
            with self.assertRaises(ValueError):self.review(result)

if __name__=="__main__":unittest.main()
