import {fabricSwatchUrl} from '../../../lib/fabricTextureScans';
import {swatchTint} from '../../../data/fabricSwatchTint';
import './fabric-swatch.css';

/** A close-up of the cloth in the colour it will be made in. The picture only loads once it scrolls into view. */
export function FabricSwatch({fabricId,colour,className='material-fabric-swatch'}:{fabricId:string;colour?:string;className?:string}){
 const source=fabricSwatchUrl(fabricId);
 return <span className={`${className} fabric-swatch`} style={{backgroundColor:swatchTint(colour)}} aria-hidden="true">{source&&<img src={source} alt="" loading="lazy" decoding="async" draggable={false}/>}</span>;
}
