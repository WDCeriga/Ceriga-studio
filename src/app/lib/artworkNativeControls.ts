export type NativeProperty={key:string;type:'number'|'boolean'|'string';types:string[];min?:number;max?:number;choices?:string[]};
const text=['text'],shape=['shape','customArea'],image=['image'],all=['text','shape','customArea','image','drawing','group','pattern'];
const n=(key:string,types:string[],min:number,max:number):NativeProperty=>({key,type:'number',types,min,max});const b=(key:string,types:string[]):NativeProperty=>({key,type:'boolean',types});const e=(key:string,types:string[],choices:string[]):NativeProperty=>({key,type:'string',types,choices});
export const ARTWORK_NATIVE_PROPERTIES:NativeProperty[]=[
 e('textAlign',text,['left','center','right','justify']),e('textTransform',text,['none','uppercase','lowercase','title']),e('textKerningMode',text,['metrics','optical']),e('textFrameMode',text,['point','area']),
 n('lineSpacing',text,30,500),n('textWordSpacing',text,-200,300),n('textKerning',text,-100,100),n('textScaleX',text,10,400),n('textScaleY',text,10,400),n('textBaselineShift',text,-100,100),
 b('textUnderline',text),b('textStrikethrough',text),b('verticalText',text),b('autoWidth',text),b('autoHeight',text),
 e('shapeStrokeCap',shape,['butt','round','square']),e('shapeStrokeJoin',shape,['miter','round','bevel']),e('shapeStrokeAlign',shape,['inside','center','outside']),e('shapeStrokeStyle',shape,['solid','dashed','dotted','double']),n('shapeDashLength',shape,.1,200),n('shapeDashGap',shape,.1,200),n('shapeCornerRadius',shape,0,100),b('shapeFilled',shape),
 b('aspectLocked',all),n('cornerRadius',image,0,50),n('cropTop',image,0,99),n('cropBottom',image,0,99),n('cropLeft',image,0,99),n('cropRight',image,0,99),
 n('filterBrightness',image,0,200),n('filterContrast',image,0,200),n('filterSaturate',image,0,200),n('filterExposure',image,-100,100),n('filterTemperature',image,-100,100),n('filterBlur',image,0,40),
];
