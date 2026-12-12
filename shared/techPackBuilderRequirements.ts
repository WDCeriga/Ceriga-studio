import type {RequirementId,TechPackStyle} from './techPackIntake.ts';

type Garment=TechPackStyle['garment'];
export type BuilderRequirement={id:string;group:RequirementId;label:string;families?:Garment[];trigger?:RegExp;test:RegExp;dimension?:boolean};
// Mirrors the four builders' manufacturing inputs. Optional construction is checked only when specified.
// UI-only controls (zoom, colourway slots, editing tools) are deliberately excluded.
export const BUILDER_REQUIREMENTS:BuilderRequirement[]=[
 {id:'fit',group:'identity',label:'Intended fit or silhouette',test:/\b(slim|regular|relaxed|boxy|oversized|baggy|fitted|athletic|muscle|racerback|straight|tapered|wide[ -]leg|flared)\b/i},
 {id:'chest',group:'measurements',label:'Chest width / circumference',families:['tshirt','hoodie','tanktop'],test:/\b(chest|bust|pit[ -]to[ -]pit)\b/i,dimension:true},
 {id:'body-length',group:'measurements',label:'Body length',families:['tshirt','hoodie','tanktop'],test:/\b(body length|garment length|HPS|high point shoulder|back length)\b/i,dimension:true},
 {id:'shoulder',group:'measurements',label:'Shoulder width',families:['tshirt','hoodie'],test:/\b(shoulder width|across shoulder)\b/i,dimension:true},
 {id:'sleeve-length',group:'measurements',label:'Sleeve length',families:['tshirt','hoodie'],trigger:/^(?![\s\S]*\b(sleeveless|no sleeves)\b)[\s\S]*$/i,test:/\bsleeve length\b/i,dimension:true},
 {id:'tank-armhole',group:'measurements',label:'Armhole depth',families:['tanktop'],test:/\b(armhole|arm hole)\b/i,dimension:true},
 {id:'waist',group:'measurements',label:'Waist measurement',families:['trousers'],test:/\b(waist|waistband width)\b/i,dimension:true},
 {id:'hip',group:'measurements',label:'Hip / seat measurement',families:['trousers'],test:/\b(hip|seat)\b/i,dimension:true},
 {id:'leg-length',group:'measurements',label:'Inseam or outseam length',families:['trousers'],test:/\b(inseam|outseam|outside leg|inside leg)\b/i,dimension:true},
 {id:'rise',group:'measurements',label:'Rise measurement',families:['trousers'],test:/\b(front rise|back rise|rise)\b/i,dimension:true},
 {id:'leg-opening',group:'measurements',label:'Leg / cuff opening',families:['trousers'],test:/\b(leg opening|cuff opening|hem opening)\b/i,dimension:true},
 {id:'neck-shape',group:'construction',label:'Neck shape and finish',families:['tshirt','tanktop'],test:/\b(crew|scoop|v[ -]?neck|polo|athletic neck|raw neck|neck binding|rib(?:bed)? neck|neckline)\b/i},
 {id:'sleeve-cut',group:'construction',label:'Sleeve / shoulder construction',families:['tshirt','hoodie'],test:/\b(set[ -]in|raglan|saddle|drop(?:ped)? shoulder|sleeveless|short sleeves?|long sleeves?|sleeve construction)\b/i},
 {id:'hood-style',group:'construction',label:'Hooded or hoodless construction',families:['hoodie'],test:/\b(hoodless|without hood|no hood|crewneck|crew neck|[23][ -]panel hood|lined hood|unlined hood|double[ -]layer hood)\b/i},
 {id:'tank-type',group:'construction',label:'Normal, muscle or racerback tank construction',families:['tanktop'],test:/\b(normal tank|regular tank|classic tank|muscle|racerback|standard tank)\b/i},
 {id:'tank-armhole-finish',group:'construction',label:'Armhole edge finish',families:['tanktop'],test:/\barmhole[^\n]*(binding|bound|rib|raw|fold|clean|elastic|no binding)|\b(binding|bound|raw|folded)[^\n]*armhole/i},
 {id:'leg-shape',group:'construction',label:'Trouser / shorts leg silhouette',families:['trousers'],test:/\b(straight|tapered|wide|flared|baggy|slim|relaxed)\b/i},
 {id:'waist-construction',group:'construction',label:'Waistband construction',families:['trousers'],test:/\b(elastic|rib(?:bed)?|folded|flat|drawstring)[ -]waistband|\bwaistband[^\n]*(elastic|rib|fold|flat|drawstring)/i},
 {id:'fly',group:'construction',label:'Fly construction',families:['trousers'],trigger:/\b(?:zip|button|mock|false)[ -]fly\b/i,test:/\b(zip|button|mock|false)[ -]fly\b/i},
 {id:'hem-finish',group:'construction',label:'Hem / cuff finish',test:/\b(raw hem|open hem|turned hem|fold(?:ed)? hem|single[ -]fold|double[ -]fold|coverstitch|rib(?:bed)? (?:hem|cuff)|elastic cuff|adjustable hem|curved hem|dropped (?:back )?hem|double[ -]needle hem)\b/i},
 {id:'seam-method',group:'construction',label:'Seam / stitch method',test:/\b(overlock|flatlock|coverstitch|lockstitch|double[ -]needle|seam allowance|stitch type|bonded seam|seamless)\b/i},
 {id:'rib-material',group:'materials',label:'Rib / binding material specification',trigger:/\b(ribbed|rib binding|rib neck|rib cuff|rib hem)\b/i,test:/\b(?:rib|binding)[^\n]*(cotton|polyester|elastane|spandex|self|same|\d\s*%|1\s*[x:]\s*1|2\s*[x:]\s*2)|\bself[ -]fabric binding/i},
 {id:'contrast-material',group:'materials',label:'Contrast panel / mesh material',trigger:/\b(mesh (?:insert|panel)|contrast panel|lining)\b/i,test:/\b(mesh|contrast|lining)[^\n]*(polyester|cotton|nylon|self|same|\d\s*(?:%|gsm))/i},
 {id:'wash',group:'construction',label:'Wash / finish specification',trigger:/\b(garment wash|enzyme wash|acid wash|stone wash|distress|washed effect)\b/i,test:/\b(garment wash|enzyme wash|acid wash|stone wash|distress|washed effect)[^\n]*(light|medium|heavy|reference|sample|recipe|placement|level)/i},
 {id:'pocket-spec',group:'trims',label:'Pocket type, dimensions and placement',trigger:/\b(pocket|pockets)\b/i,test:/\b(pocket|pockets)\b/i,dimension:true},
 {id:'cord-spec',group:'trims',label:'Drawstring / cord dimensions and finish',trigger:/\b(drawstring|drawcord|shock[ -]cord)\b/i,test:/\b(drawstring|drawcord|shock[ -]cord)\b/i,dimension:true},
 {id:'zip-spec',group:'trims',label:'Zip type / size and placement',trigger:/\b(zipper|zips?|zip fly)\b/i,test:/\b(zipper|zips?)\b/i,dimension:true},
 {id:'hardware-spec',group:'trims',label:'Eyelets, tips, toggles and cord lock specification',trigger:/\b(eyelets?|aglets?|cord locks?|toggles?)\b/i,test:/\b(eyelets?|aglets?|cord locks?|toggles?)\b/i,dimension:true},
 {id:'utility-spec',group:'trims',label:'Utility hardware / patches / tabs specification',trigger:/\b(D[ -]ring|webbing|buckle|patch|reflective strip|side tape|utility loop|waistband tab)\b/i,test:/\b(D[ -]ring|webbing|buckle|patch|reflective strip|side tape|utility loop|waistband tab)\b/i,dimension:true},
 {id:'art-size',group:'artwork',label:'Artwork finished size',trigger:/\b(screen print|embroidery|DTF|DTG|heat transfer|sublimation|printed logo)\b/i,test:/\b(artwork|print|embroidery|logo)\b/i,dimension:true},
 {id:'art-placement',group:'artwork',label:'Artwork placement',trigger:/\b(screen print|embroidery|DTF|DTG|heat transfer|sublimation|printed logo)\b/i,test:/\b(placement|position|cent(?:er|re) (?:front|back)|left chest|right chest)\b/i},
 {id:'trim-placement',group:'trims',label:'Trim / pocket placement',trigger:/\b(pocket|drawstring|zipper|patch|D[ -]ring|utility loop|webbing)\b/i,test:/\b(side seam|slant|back pocket|front pocket|cargo|left|right|centre|center|waistband|ankle|hem|chest)\b/i},
 {id:'band-height',group:'construction',label:'Band / cuff height',trigger:/\b(rib hem|rib cuff|ribbed cuff|elastic cuff)\b/i,test:/\b(band height|cuff height|rib height|rib cuff|rib hem)\b/i,dimension:true},
 {id:'hood-dimensions',group:'measurements',label:'Hood height / depth',families:['hoodie'],trigger:/\b([23][ -]panel hood|lined hood|unlined hood|double[ -]layer hood)\b/i,test:/\b(hood height|hood depth|hood dimensions)\b/i,dimension:true},
 {id:'label-size',group:'labels',label:'Label dimensions',trigger:/\b(care label|main label|woven label|hangtag)\b/i,test:/\b(label|hangtag)\b/i,dimension:true},
 {id:'care-instructions',group:'labels',label:'Care label instructions / composition',trigger:/\bcare label\b/i,test:/\b(machine wash|hand wash|do not bleach|wash at|wash cold|care instructions|care label[^\n]*(composition|cotton|polyester|reference|artwork))\b/i},
 {id:'panel-spec',group:'construction',label:'Custom panel / seam placement',trigger:/\b(panelled|paneled|colour[ -]block|color[ -]block|custom seam)\b/i,test:/\b(panel|seam)[^\n]*(placement|position|diagram|reference|drawing|\d+\s*(?:cm|mm))\b/i},
 {id:'contrast-colour',group:'colours',label:'Contrast part colour reference',trigger:/\b(contrast binding|contrast panel|contrast cuff|contrast waistband)\b/i,test:/\bcontrast[^\n]*(pantone|RAL|#[0-9a-f]{6}|same as|reference)/i},
 {id:'packaging-spec',group:'packaging',label:'Custom packaging dimensions or identified standard',trigger:/\b(custom polybag|custom packaging|printed box|custom mailer)\b/i,test:/\b(packaging|polybag|box|mailer)[^\n]*(standard|reference|\d+\s*(?:cm|mm))/i},
 {id:'label-content',group:'labels',label:'Label content / care instructions',trigger:/\b(care label|main label|size label|woven label)\b/i,test:/\b(wash|care instructions|composition|label content|brand name|size label[^\n]*[SML])\b/i},
 {id:'label-placement',group:'labels',label:'Label placement and attachment',trigger:/\b(care label|main label|size label|woven label)\b/i,test:/\b(back neck|inside (?:left|right|side)|side seam|centre fold|center fold|sew[ -]in|heat transfer label)\b/i},
];
export function applicableBuilderRequirements(garment:Garment,text:string){
 return BUILDER_REQUIREMENTS.filter(rule=>(!rule.families||rule.families.includes(garment))&&(!rule.trigger||rule.trigger.test(text)));
}
export function builderRequirementMet(rule:BuilderRequirement,lines:string[]){
 const segments=lines.flatMap(line=>line.split(/[;|]/));
 const matches=segments.filter(line=>rule.test.test(line));
 if(!rule.dimension)return matches.length>0;
 // A measurement label without a numeric value is not a measurement.
 return matches.some(line=>/\b\d+(?:[.,]\d+)?\b/.test(line));
}
