import {ChevronDown} from 'lucide-react';
import {VisualOptionGrid,LengthSilhouette,LengthImage} from '../design-system';
import {formatMeasurementDisplay,type MeasurementUnit} from '../../../lib/measurements';
import './torso-crop.css';
import './sweatpants-controls.css';

const PRESETS = [['24', 'Extra cropped'], ['14', 'Cropped'], ['0', 'Original'], ['-10', 'Longer']] as const;
type Preset = typeof PRESETS[number][0];

/** Quick body lengths for T-shirts and hoodies. Each one sets the Body length measurement, so the picture and the number agree. */
export function TorsoCropControl({lengthCm,fitLengthCm,unit,onChange,garmentImage}:{lengthCm:number;fitLengthCm:number;unit:MeasurementUnit;
  /** Percentage shorter than the fit; negative is longer. */
  onChange:(shorterPercent:number)=>void;
  /** Real render of this garment (e.g. hoodie). When given, previews cut that image; otherwise the T-shirt silhouette is used. */
  garmentImage?:string}){
  const shorter = fitLengthCm > 0 ? (1 - lengthCm / fitLengthCm) * 100 : 0;
  const current = PRESETS.find(([amount]) => Math.abs(Number(amount) - shorter) < .6)?.[0] ?? null;
  return <details className="sweatpants-choice torso-crop-control cx" open>
    <summary><span>Body length<small>{formatMeasurementDisplay(String(lengthCm), unit)} {unit}</small></span><ChevronDown size={16}/></summary>
    <VisualOptionGrid label="Body length" columns={4} value={current}
      options={PRESETS.map(([amount, label]) => ({ id: amount as Preset, label,
        preview: garmentImage ? <LengthImage src={garmentImage} shortenPercent={Number(amount)} /> : <LengthSilhouette shortenPercent={Number(amount)} /> }))}
      onChange={id => onChange(Number(id))} />
  </details>;
}
