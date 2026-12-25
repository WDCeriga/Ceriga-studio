import {LabelMaterial} from './ItemMaterial';
import {readLabelSurface} from '../../lib/surfaceMigration';
import {resolveLabelColours,labelBorderPath,labelFoldInsets} from '../../lib/labelSurfaceRules';
import {surfaceShapePath} from '../../lib/surfaceDesign';
import {labelBlockFrame,resolvedLabelSections} from '../../lib/labelSectionFrames';
import {ArtworkSurfaceSvg} from './ArtworkSurfaceSvg';
import {SurfaceDecoration,SurfaceText} from './SurfaceDesign';
import {labelEdgeGeometry} from '../../data/labelGeometry';
import { memo, useEffect, useId, useMemo, useState } from 'react';
import { CARE_OPTIONS, PREVIEW_CARE, DEFAULT_REGION_TRANSFORM, labelTextSections, type CareCategory, type GarmentLabel, type LabelRegion } from '../../data/garmentLabels';

const loadedFonts = new Map<string, Promise<FontFace>>();
export function loadLabelFont(label: GarmentLabel) {
  const fonts = [{ font: label.font, fontData: label.fontData, fontWeight: label.fontWeight }, ...(label.blocks ?? []), ...(label.designSections ?? [])];
  return Promise.all(fonts.map(loadFont));
}

function loadFont(label: { font: string; fontData?: string; fontWeight?: number;fontStyle?:'normal'|'italic' }) {
  if (!label.fontData) return document.fonts.load(`${label.fontWeight ?? 400} 16px ${JSON.stringify(label.font)}`);
  const key = label.font + label.fontData + label.fontWeight + label.fontStyle;
  if (!loadedFonts.has(key)) {
    const face = new FontFace(label.font, `url(${label.fontData})`,{weight:String(label.fontWeight??400),style:label.fontStyle??'normal'});
    loadedFonts.set(key, face.load().then(font => { document.fonts.add(font); return font; }));
  }
  return loadedFonts.get(key)!;
}

let measureCanvas: HTMLCanvasElement | undefined;
export function labelLayout(label: GarmentLabel) {
  label=resolveLabelColours(label);
  const base=label.blocks ? blockLabelLayout(label) : legacyLabelLayout(label);
  if(!label.edgeToEdge||label.layoutMode==='free'||!label.blocks||!base.zones.length)return base;
  const total=base.zones.reduce((sum,zone)=>sum+(label.blocks!.find(block=>block.key===zone.key)?.share??1),0);let y=0;
  // Section colours still reach the edges; only the words keep off the folds.
  const folds=label.clearOfFolds?labelFoldInsets(label):{top:0,bottom:0},clear=Math.max(1,label.heightMm-folds.top-folds.bottom);
  return {...base,zones:base.zones.map((zone,index)=>{const block=label.blocks!.find(block=>block.key===zone.key)!,above=index?0:folds.top,below=index===base.zones.length-1?folds.bottom:0,height=clear*(block.share??1)/total,padding=Math.max(0,block.paddingMm??label.marginMm),width=label.widthMm,availableWidth=Math.max(.01,width-2*padding),availableHeight=Math.max(.01,height-2*padding),scale=Math.min(block.fillSection?20:1,availableWidth/zone.contentWidth,availableHeight/zone.contentHeight),x=padding+(zone.alignment==='left'?zone.contentWidth*scale/2:zone.alignment==='right'?availableWidth-zone.contentWidth*scale/2:availableWidth/2),result={...zone,x:0,y,width,height:above+height+below,scale,transform:`translate(${x} ${y+above+height/2}) scale(${scale} ${scale})`};y+=above+height+below;return result;})};
}

function blockLabelLayout(label: GarmentLabel) {
  const curved = label.shape === 'circle' || label.shape === 'oval';
  const insetX = Math.max(label.marginMm, label.construction === 'physical' && label.fold === 'end' ? Math.min(label.foldMm, label.widthMm / 5) + .5 : 0) + (curved ? label.widthMm * .15 : 0);
  const edgeY = label.marginMm + (curved ? label.heightMm * .15 : label.category === 'hand' ? 5 : 0), folds = label.clearOfFolds ? labelFoldInsets(label) : { top: 0, bottom: 0 };
  const insetY = Math.max(edgeY, folds.top), insetBottom = Math.max(edgeY, folds.bottom);
  const usableWidth = Math.max(1, label.widthMm - insetX * 2);
  const usableHeight = Math.max(1, label.heightMm - insetY - insetBottom);
  const sections = labelTextSections(label);
  const active = label.blocks!.filter(block => block.enabled);
  const symbols = active.some(block => block.key === 'careText')
    ? (Object.keys(CARE_OPTIONS) as CareCategory[]).map(key => [key, label.care[key]] as const).filter(([, value]) => Boolean(value))
    : [];
  const symbolSize = Math.min(4.5, usableWidth / Math.max(1, symbols.length));
  const sectioned = label.sectionLayout && label.sectionLayout !== 'stack';
  const paired = !sectioned && ['inline', 'split'].includes(label.hierarchy ?? '') && active.some(block => block.key === 'brand') && active.some(block => block.key === 'size');
  const rows: typeof active[] = [];
  for (const block of active) {
    if (paired && (block.key === 'brand' || block.key === 'size')) {
      if (!rows.some(row => row.some(entry => entry.key === 'brand'))) rows.push([active.find(entry => entry.key === 'brand')!, active.find(entry => entry.key === 'size')!]);
    } else rows.push([block]);
  }
  measureCanvas ??= document.createElement('canvas');
  const context = measureCanvas.getContext('2d')!;
  let oversizedWord = false;
  let logoWidth = 0;
  let logoHeight = 0;
  const measured = rows.map(row => row.map((block, column) => {
    const sectionIndex = active.findIndex(entry => entry.key === block.key);
    const columnCount = sectioned ? 2 : 1;
    const leftColumn = active.filter(entry=>['brand','size'].includes(entry.key));
    const rightColumn = active.filter(entry=>!['brand','size'].includes(entry.key));
    const splitColumn = label.sectionLayout === 'columns' && leftColumn.length > 0 && rightColumn.length > 0;
    const frame=labelBlockFrame(label,block);
    const width = frame?.width??(block.box ? usableWidth * block.box.width / 100 : splitColumn ? usableWidth * (['brand','size'].includes(block.key) ? .35 : .65) : sectioned ? usableWidth / columnCount : row.length === 1 ? usableWidth : (usableWidth - 1) * (column === 0 ? .7 : .3));
    const x = frame?.x??(block.box ? insetX + usableWidth * block.box.x / 100 : splitColumn ? insetX + (['brand','size'].includes(block.key) ? 0 : usableWidth * .35) : sectioned ? insetX + (sectionIndex % 2) * width : insetX + (column === 1 ? (usableWidth - 1) * .7 + 1 : 0));
    const hasLogo = block.key === 'brand' && Boolean(label.logo);
    const hasSymbols = block.key === 'careText' && symbols.length > 0;
    const size = block.fontSizeMm;
    context.font = `${block.fontWeight} ${size}px "${block.font}"`;
    const measure = (text: string) => context.measureText(text).width + Math.max(0, text.length - 1) * (block.letterSpacingMm??label.letterSpacingMm);
    const textLines: { text: string; section: string; size: number; weight: number; y: number }[] = [];
    let cursor = hasSymbols ? symbolSize + 1.5 : 0;
    let contentWidth = hasSymbols ? symbols.length * symbolSize : 0;
    const addLine = (text: string) => { contentWidth = Math.max(contentWidth, measure(text)); cursor += size; textLines.push({ text, section: block.key, size, weight: block.fontWeight, y: cursor }); cursor += size * ((block.lineSpacing??130)/100-1); };
    for (const paragraph of (sections.find(section => section.key === block.key)?.text ?? '').split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        if (measure(word) * 1.5 / size > width) oversizedWord = true;
        if (line && measure(`${line} ${word}`) > width) { addLine(line); line = word; }
        else line = line ? `${line} ${word}` : word;
      }
      if (line) addLine(line);
    }
    if (hasLogo && label.logo) {
      logoWidth = Math.min(width * label.logoWidth / 100, usableHeight * label.logo.aspect);
      logoHeight = logoWidth / label.logo.aspect;
      contentWidth = logoWidth; cursor = logoHeight;
    }
    const contentHeight = Math.max(.01, cursor);
    textLines.forEach(line => { line.y -= contentHeight / 2; });
    const minimumScale = hasLogo ? .1 : Math.min(1, 1.5 / size);
    const spacing = block.spaceAboveMm + block.spaceBelowMm;
    return { block, x, width, textLines, contentWidth: Math.max(.01, contentWidth), contentHeight, hasLogo, hasSymbols, minimumScale, spacing,
      minimumHeight: contentHeight * minimumScale + spacing };
  }));
  const minimums = measured.map(row => Math.max(...row.map(entry => entry.minimumHeight)));
  const minimumTotal = minimums.reduce((total, height) => total + height, 0);
  const shares = measured.map(row => Math.max(...row.map(entry => entry.block.share)));
  const totalShares = shares.reduce((total, share) => total + share, 0);
  let cursorY = insetY;
  let overflow = oversizedWord || minimumTotal > usableHeight;
  const zones = measured.flatMap((row, index) => {
    const height = minimumTotal > usableHeight ? usableHeight * minimums[index] / minimumTotal : minimums[index] + (usableHeight - minimumTotal) * shares[index] / totalShares;
    const y = cursorY; cursorY += height;
    return row.map(({ block, x, width, textLines, contentWidth, contentHeight, hasLogo, hasSymbols, minimumScale, spacing }) => {
      const sectionIndex = active.findIndex(entry => entry.key === block.key);
      const splitColumn = label.sectionLayout === 'columns' && active.some(entry=>['brand','size'].includes(entry.key)) && active.some(entry=>!['brand','size'].includes(entry.key));
      const columnBlocks = active.filter(entry=>['brand','size'].includes(entry.key)===['brand','size'].includes(block.key));
      const sectionRows = splitColumn ? columnBlocks.length : Math.ceil(active.length / 2);
      const frame=labelBlockFrame(label,block);
      const zoneHeight = frame?.height??(block.box ? usableHeight * block.box.height / 100 : sectioned ? usableHeight / sectionRows : height);
      const zoneY = frame?.y??(block.box ? insetY + usableHeight * block.box.y / 100 : sectioned ? insetY + (splitColumn ? columnBlocks.findIndex(entry=>entry.key===block.key) : Math.floor(sectionIndex / 2)) * zoneHeight : y);
      const availableHeight = Math.max(.01, zoneHeight - spacing);
      const fit = Math.min(block.fillSection ? 20 : 1, width * .98 / contentWidth, availableHeight / contentHeight);
      const scale = Math.max(minimumScale, fit);
      if (fit + .001 < minimumScale) overflow = true;
      const roomX = Math.max(0, width - contentWidth * scale);
      const centerX = x + contentWidth * scale / 2 + (block.alignment === 'left' ? 0 : block.alignment === 'right' ? roomX : roomX / 2);
      const centerY = zoneY + block.spaceAboveMm + availableHeight / 2;
      return { key: block.key, x, y: zoneY, width, height: zoneHeight, textLines, hasLogo, hasSymbols, contentWidth, contentHeight, scale, font: block.font, color: block.color, alignment: block.alignment,
        symbolsY: -contentHeight / 2, transform: `translate(${centerX} ${centerY}) scale(${scale} ${scale})` };
    });
  });
  const textLines = zones.flatMap(zone => zone.textLines);
  return { insetX, insetY, usableWidth, usableHeight, logoWidth, logoHeight, zones, lines: textLines.map(line => line.text), textLines, symbols, symbolSize,
    overflow, requiredHeight: Math.ceil(minimumTotal + insetY + insetBottom), oversizedWord };
}

function legacyLabelLayout(label: GarmentLabel) {
  const curved = label.shape === 'circle' || label.shape === 'oval';
  const insetX = Math.max(label.marginMm, label.construction === 'physical' && label.fold === 'end' ? Math.min(label.foldMm, label.widthMm / 5) + .5 : 0) + (curved ? label.widthMm * .15 : 0);
  const insetY = label.marginMm + (curved ? label.heightMm * .15 : label.category === 'hand' ? 5 : 0);
  const usableWidth = Math.max(1, label.widthMm - insetX * 2);
  const usableHeight = Math.max(1, label.heightMm - insetY * 2);
  const structured = label.category === 'care' || label.category === 'hand' || label.construction === 'printed' || label.category === 'neck' && Boolean(label.composition.trim() || label.careText.trim() || label.origin.trim() || Object.values(label.care).some(Boolean));
  const sections = labelTextSections(label);
  const proportions = label.preset === 'brand-led' ? (structured ? [.3, .45, .58, .88] : [.62, .86])
    : label.preset === 'size-led' ? (structured ? [.18, .48, .61, .88] : [.32, .84])
    : label.preset === 'care-stack' ? (structured ? [.16, .3, .45, .9] : [.4, .7])
    : label.preset === 'minimal' ? (structured ? [.24, .4, .54, .86] : [.5, .85])
    : structured ? [.2, .38, .53, .85] : [.52, .84];
  const ranges: [LabelRegion, number, number][] = structured
    ? [['top', 0, proportions[0]], ['upper', proportions[0], proportions[1]], ['middle', proportions[1], proportions[2]], ['lower', proportions[2], proportions[3]], ['bottom', proportions[3], 1]]
    : [['top', 0, proportions[0]], ['upper', proportions[0], proportions[1]], ['bottom', proportions[1], 1]];
  const sectionRegions: Record<string, LabelRegion> = { brand: 'top', size: 'upper', composition: 'middle', careText: 'lower', origin: 'bottom', business: 'bottom', additional: 'bottom' };
  const symbols = label.category === 'care' || label.category === 'neck' ? Object.entries(label.care).filter(([, value]) => Boolean(value)) : [];
  const symbolSize = Math.min(4.5, usableWidth / Math.max(1, symbols.length));
  const topHeight = usableHeight * ranges[0][2] * .9;
  const logoWidth = label.logo ? Math.min(usableWidth * label.logoWidth / 100, topHeight * label.logo.aspect) : 0;
  const logoHeight = label.logo ? logoWidth / label.logo.aspect : 0;
  measureCanvas ??= document.createElement('canvas');
  const context = measureCanvas.getContext('2d')!;
  const measure = (text: string) => context.measureText(text).width + Math.max(0, text.length - 1) * label.letterSpacingMm;
  let oversizedWord = false;
  const zones = ranges.map(([key, start, end]) => {
    const height = usableHeight * (end - start);
    const y = insetY + usableHeight * start;
    const textLines: { text: string; section: string; size: number; weight: number; y: number }[] = [];
    const hasSymbols = key === 'lower' && symbols.length > 0;
    let cursor = hasSymbols ? symbolSize + 1.5 : 0;
    let contentWidth = hasSymbols ? symbols.length * symbolSize : 0;
    for (const section of sections.filter(section => sectionRegions[section.key] === key)) {
      const size = section.key === 'size' ? label.sizeFontSizeMm ?? label.fontSizeMm * 1.15 : label.fontSizeMm * (section.key === 'brand' ? 1.5 : .85);
      const weight = section.key === 'brand' ? Math.max(700, label.fontWeight) : label.fontWeight;
      context.font = `${weight} ${size}px "${label.font}"`;
      const addLine = (text: string) => {
        contentWidth = Math.max(contentWidth, measure(text));
        cursor += size;
        textLines.push({ text, section: section.key, size, weight, y: cursor });
        cursor += size * ((label.lineSpacing??130)/100-1);
      };
      for (const paragraph of section.text.split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
          if (measure(word) > usableWidth * 3) oversizedWord = true;
          if (line && measure(`${line} ${word}`) > usableWidth) { addLine(line); line = word; }
          else line = line ? `${line} ${word}` : word;
        }
        if (line) addLine(line);
      }
    }
    const hasLogo = key === 'top' && Boolean(label.logo);
    contentWidth = Math.max(.01, hasLogo ? logoWidth : contentWidth);
    const contentHeight = Math.max(.01, hasLogo ? logoHeight : cursor);
    for (const line of textLines) line.y -= contentHeight / 2;
    const settings = { ...DEFAULT_REGION_TRANSFORM, ...label.regions?.[key] };
    const radians = settings.rotation * Math.PI / 180;
    const rotatedWidth = Math.abs(Math.cos(radians)) * contentWidth + Math.abs(Math.sin(radians)) * contentHeight;
    const rotatedHeight = Math.abs(Math.sin(radians)) * contentWidth + Math.abs(Math.cos(radians)) * contentHeight;
    const scale = Math.min(settings.scale / 100, usableWidth * .96 / rotatedWidth, height * .9 / rotatedHeight) * (key === 'upper' ? Math.min(label.sizeScale ?? 100, 100) / 100 : 1);
    const roomX = Math.max(0, (usableWidth - rotatedWidth * scale) / 2);
    const roomY = Math.max(0, (height - rotatedHeight * scale) / 2);
    const alignment = key === 'upper' ? label.sizePosition ?? 'center' : label.textAlign;
    const xPosition = hasLogo ? (label.logoX - 50) * 2 : alignment === 'left' ? -100 : alignment === 'right' ? 100 : 0;
    const yPosition = hasLogo ? (label.logoY - 50) * 2 : key === 'upper' ? ({ top: -100, 'upper-middle': -50, center: 0, 'lower-middle': 50, bottom: 100 }[label.sizeVertical ?? 'center']) : 0;
    const centerX = label.widthMm / 2 + roomX * Math.max(-100, Math.min(100, settings.x + xPosition)) / 100;
    const centerY = y + height / 2 + roomY * Math.max(-100, Math.min(100, settings.y + yPosition)) / 100;
    return { key, x: insetX, y, width: usableWidth, height, textLines, hasLogo, hasSymbols, contentWidth, contentHeight, scale, font: label.font, color: label.foreground, alignment: 'center' as const,
      symbolsY: -contentHeight / 2,
      transform: `translate(${centerX} ${centerY}) rotate(${settings.rotation}) scale(${scale * (settings.flipX ? -1 : 1)} ${scale * (settings.flipY ? -1 : 1)})` };
  });
  const textLines = zones.flatMap(zone => zone.textLines);
  return { insetX, insetY, usableWidth, usableHeight, logoWidth, logoHeight, zones, lines: textLines.map(line => line.text), textLines, symbols, symbolSize,
    overflow: oversizedWord, requiredHeight: Math.ceil(label.heightMm), oversizedWord };
}

function CareSymbol({ category, value }: { category: CareCategory; value: string }) {
  const forbidden = value === 'no';
  const dots = value === 'low' ? 1 : value === 'medium' || value === 'normal' ? 2 : value === 'high' ? 3 : 0;
  return <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
    {category === 'washing' && <><path d="M2 5 5 21H21L24 5M3 9Q6 6 9 9T15 9T23 9" />{!forbidden && <text x="13" y="17" textAnchor="middle" fill="currentColor" stroke="none" fontSize="8" fontFamily="Arial">{value}</text>}</>}
    {category === 'bleaching' && <><path d="M13 2 25 23H1Z" />{value === 'oxygen' && <path d="m6 22 11-13m-5 13 9-10" />}</>}
    {category === 'drying' && <><rect x="2" y="2" width="22" height="22" />{value === 'flat' ? <path d="M5 13H21" /> : value === 'line' ? <path d="M3 5Q13 17 23 5" /> : <circle cx="13" cy="13" r="9" />}</>}
    {category === 'ironing' && <path d="M8 4H19L24 21H2L4 12Q5 9 9 9H20" />}
    {category === 'cleaning' && <><circle cx="13" cy="13" r="11" />{!forbidden && <text x="13" y="18" textAnchor="middle" fill="currentColor" stroke="none" fontSize="14" fontFamily="Arial">{value}</text>}</>}
    {['ironing', 'drying'].includes(category) && Array.from({ length: dots }, (_, index) => <circle key={index} cx={13 + (index - (dots - 1) / 2) * 4} cy={category === 'ironing' ? 16 : 13} r="1" fill="currentColor" stroke="none" />)}
    {forbidden && <path d="M1 1 25 25M25 1 1 25" strokeWidth="1.8" />}
  </g>;
}

const CARE_SAMPLE: { category: CareCategory; value: string; lines: string[] }[] = [
  { category: 'washing', value: '30', lines: ['MACHINE WASH COLD'] },
  { category: 'bleaching', value: 'no', lines: ['DO NOT BLEACH'] },
  { category: 'ironing', value: 'low', lines: ['IRON LOW HEAT'] },
  { category: 'cleaning', value: 'P', lines: ['DRY CLEAN ANY', 'SOLVENT EXCEPT', 'TRICHLOROETHYLENE'] },
  { category: 'drying', value: 'flat', lines: ['DRY FLAT'] },
];
export const showsCareSample = (label: GarmentLabel) => label.category === 'care' && !Object.values(label.care).some(Boolean);
/** Example care instructions for visualising the label. They are never saved into the design or print files. */
export function CareInstructionSample({ label, width = label.widthMm, height = label.heightMm }: { label: GarmentLabel; width?: number; height?: number }) {
  if (!showsCareSample(label)) return null;
  const folds = label.clearOfFolds ? labelFoldInsets(label) : { top: 0, bottom: 0 }, clear = Math.max(1, height - folds.top - folds.bottom);
  const inset = Math.max(label.marginMm, 2), top = folds.top + clear * .25, bottom = folds.top + clear * .75, row = (bottom - top) / CARE_SAMPLE.length, symbol = Math.min(row * .68, (width - inset * 2) * .24), textX = inset + symbol + Math.max(1, width * .04), room = width - inset - textX, font = Math.min(row * .25, room / (17 * .72));
  return <g data-care-sample="" color={label.foreground} pointerEvents="none">{CARE_SAMPLE.map((item, index) => { const middle = top + row * (index + .5), lineHeight = font * 1.14; return <g key={item.category}><g transform={`translate(${inset} ${middle - symbol / 2}) scale(${symbol / 26})`}><CareSymbol category={item.category} value={item.value} /></g><text x={textX} y={middle - (item.lines.length - 1) * lineHeight / 2 + font * .36} fill="currentColor" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize={font}>{item.lines.map((line, lineIndex) => <tspan key={line} x={textX} dy={lineIndex ? lineHeight : 0}>{line}</tspan>)}</text></g>; })}</g>;
}

function labelStitchPath(label: GarmentLabel, width: number, height: number) {
  const inset = label.stitchingInsetMm ?? 1.2;
  const right = width - inset, bottom = height - inset;
  const topEdge = `M${inset} ${inset}H${right}`;
  const bottomEdge = `M${inset} ${bottom}H${right}`;
  switch (label.stitchingPlacement) {
    case 'top': return topEdge;
    case 'bottom': return bottomEdge;
    case 'top-bottom': return topEdge + bottomEdge;
    case 'sides': return `M${inset} ${inset}V${bottom}M${right} ${inset}V${bottom}`;
    default: return '';
  }
}

export function LegacyLabelArtwork({ label:sourceLabel, guide = false, layout: suppliedLayout }: { label: GarmentLabel; guide?: boolean; layout?: ReturnType<typeof labelLayout> }) {
  const label=useMemo(()=>resolveLabelColours(sourceLabel),[sourceLabel]);
  const fontKey=JSON.stringify([label,...(label.blocks??[]),...(label.designSections??[])].map(item=>[item.font,item.fontData,item.fontWeight,'fontStyle' in item?item.fontStyle:undefined]));
  const [, refreshFont] = useState(0);
  const layout = suppliedLayout ?? labelLayout(label);
  const generatedId = useId().replace(/:/g, '');
  const clip = `label-clip-${generatedId}`;
  const safe = `label-content-${generatedId}`;
  const weave = `label-weave-${generatedId}`;
  useEffect(() => {
    let active = true;
    void loadLabelFont(label).then(() => document.fonts.ready).then(() => { if (active) refreshFont(value => value + 1); }).catch(() => undefined);
    return () => { active = false; };
  }, [fontKey]);
  const width = label.widthMm;
  const height = label.heightMm;
  const physical = label.construction === 'physical';
  const curved = label.shape === 'oval' || label.shape === 'circle';
  const edge=labelEdgeGeometry(label);
  const edgeShape=edge.kind==='ellipse'?<ellipse cx={edge.cx} cy={edge.cy} rx={edge.rx} ry={edge.ry}/>:edge.kind==='path'?<path d={edge.d}/>:<rect width={edge.width} height={edge.height} rx={edge.rx}/>;
  return <g data-label-artwork={label.id} color={label.foreground} strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <clipPath id={clip}>{edgeShape}</clipPath>
      <clipPath id={safe}><rect x={layout.insetX} y={layout.insetY} width={layout.usableWidth} height={layout.usableHeight} /></clipPath>
      {label.blocks && layout.zones.map(zone => <clipPath key={zone.key} id={`${safe}-${zone.key}`}>{label.blocks?.find(block=>block.key===zone.key)?.appearance?<path d={surfaceShapePath(zone.width,zone.height,{...label.blocks.find(block=>block.key===zone.key)?.appearance,edgeToEdge:true})} transform={`translate(${zone.x} ${zone.y})`}/>:<rect x={zone.x} y={zone.y} width={zone.width} height={zone.height}/>}</clipPath>)}
      {resolvedLabelSections(label).map(section=><clipPath key={section.id} id={`${clip}-section-${section.id}`}><path d={surfaceShapePath(section.width,section.height,{...section.appearance,edgeToEdge:true})}/></clipPath>)}
      <pattern id={weave} width=".65" height=".65" patternUnits="userSpaceOnUse"><path d="M0 .15H.65M.15 0V.65" fill="none" stroke="#777777" strokeWidth=".06" opacity=".3" /></pattern>
    </defs>
    {label.fontData && <style>{`@font-face{font-family:"${label.font.replace(/["\\<>]/g, '')}";src:url("${label.fontData}")}`}</style>}
    {label.blocks?.filter(block => block.fontData).map(block => <style key={block.key}>{`@font-face{font-family:"${block.font.replace(/["\\<>]/g, '')}";src:url("${block.fontData}")}`}</style>)}

    {physical && <g data-label-fabric="" fill={label.background} stroke={label.borderVersion===2?'none':label.borderEnabled ? label.border : '#888888'} strokeWidth=".15">
      {['centre', 'manhattan'].includes(label.fold) && <path d={`M1 1H${width - 1}V${height - 1}L2 ${height - 2}Z`} transform="translate(.8 .7)" fill={label.background} />}
      {label.fold === 'loop' && <path d={`M0 0H${width}V${height - 3}Q${width / 2} ${height + 2} 0 ${height - 2}Z`} transform="translate(.5 .7)" />}
      {edgeShape}
      {label.method === 'woven' && <rect width={width} height={height} fill={`url(#${weave})`} clipPath={`url(#${clip})`} stroke="none" />}
      <g clipPath={`url(#${clip})`}>
      {label.fold === 'end' && <g data-label-fold-shade="" opacity="0" fill="#777777" stroke="none"><rect width={Math.min(label.foldMm, width / 5)} height={height} /><rect x={width - Math.min(label.foldMm, width / 5)} width={Math.min(label.foldMm, width / 5)} height={height} /></g>}
      {label.fold === 'mitre' && <path d={`M0 0 4 4M${width} 0 ${width - 4} 4`} />}
      {label.fold === 'manhattan' && <path d={`M0 ${Math.min(label.foldMm, height / 4)}H${width}`} strokeWidth=".4" opacity=".4" />}
      {['centre', 'loop'].includes(label.fold) && <path d={`M1 ${height - .8}Q${width / 2} ${height + .1} ${width - 1} ${height - .8}`} opacity=".5" />}
      {label.category === 'hand' ? <circle cx={width / 2} cy="3.5" r="1.2" fill="#e7e9ec" stroke={label.border} strokeWidth=".3" /> : label.borderVersion!==2&&<path data-label-attachment="" d={label.fold === 'end' ? `M1 1V${height - 1}M${width - 1} 1V${height - 1}` : `M1 1H${width - 1}`} fill="none" stroke={label.border} strokeWidth=".2" strokeDasharray=".6 .6" />}
      </g>
    </g>}
    <g clipPath={`url(#${clip})`}>{resolvedLabelSections(label).map(section=><g key={section.id} data-surface-frame={section.id}><SurfaceDecoration x={section.x} y={section.y} width={section.width} height={section.height} fill={section.background} appearance={section.appearance}/></g>)}</g>
    <g clipPath={`url(#${clip})`}><g clipPath={`url(#${label.borderVersion===2||label.edgeToEdge||label.blocks?.some(b=>b.fullWidth||b.frameMm||b.sectionId)?clip:safe})`}>
      {physical && label.borderEnabled && label.borderVersion!==2 && <rect data-label-border="legacy" x={layout.insetX + .1} y={layout.insetY + .1} width={Math.max(0, layout.usableWidth - .2)} height={Math.max(0, layout.usableHeight - .2)} fill="none" stroke={label.border} strokeWidth=".2" />}
      {label.preset === 'framed' && layout.zones.slice(1).map(zone => <path key={zone.key} d={`M${zone.x} ${zone.y}H${zone.x + zone.width}`} stroke={label.foreground} strokeWidth=".2" opacity=".45" />)}
      {layout.zones.map(zone => <g key={zone.key} data-surface-frame={zone.key} clipPath={label.blocks ? `url(#${safe}-${zone.key})` : undefined}>{label.blocks?.find(block=>block.key===zone.key)?.background && <SurfaceDecoration x={zone.x} y={zone.y} width={zone.width} height={zone.height} fill={label.blocks.find(block=>block.key===zone.key)!.background!} appearance={{...label.blocks.find(block=>block.key===zone.key)?.appearance,edgeToEdge:true}}/>}<g data-label-region={zone.key} transform={zone.transform} color={zone.color}>
        {zone.hasLogo && label.logo && <image data-label-logo="" href={label.logo.data} x={-layout.logoWidth / 2} y={-layout.logoHeight / 2} width={layout.logoWidth} height={layout.logoHeight} preserveAspectRatio="xMidYMid meet" />}
        <g fill={zone.color} fontFamily={zone.font} fontSize={label.fontSizeMm} fontWeight={label.fontWeight} letterSpacing={label.letterSpacingMm} textAnchor={zone.alignment === 'left' ? 'start' : zone.alignment === 'right' ? 'end' : 'middle'}>
          {zone.textLines.map((line, index) => <LabelStyledText key={index} section={line.section} options={label.blocks?.find(block=>block.key===zone.key)?.textOptions} style={label.blocks?.find(block=>block.key===zone.key)?.textStyle} tracking={label.blocks?.find(block=>block.key===zone.key)?.letterSpacingMm} text={line.text} x={zone.alignment === 'left' ? -zone.contentWidth / 2 : zone.alignment === 'right' ? zone.contentWidth / 2 : 0} y={line.y} size={line.size} weight={line.weight} width={zone.contentWidth}/>)}
        </g>
        {zone.hasSymbols && layout.symbols.map(([category, value], index) => <g key={category} aria-label={CARE_OPTIONS[category as CareCategory][value as never]} transform={`translate(${(index - layout.symbols.length / 2) * layout.symbolSize} ${zone.symbolsY}) scale(${layout.symbolSize / 28})`}><CareSymbol category={category as CareCategory} value={value} /></g>)}
      </g></g>)}
    </g></g>
    <g clipPath={`url(#${clip})`}>{resolvedLabelSections(label).map(section=><svg key={section.id} data-surface-frame={section.id} x={section.x} y={section.y} width={section.width} height={section.height} viewBox={`0 0 ${section.width} ${section.height}`} overflow="hidden"><g clipPath={label.borderVersion===2?`url(#${clip}-section-${section.id})`:undefined}><SurfaceText text={section.text} x={section.align==='left'?1:section.align==='right'?section.width-1:section.width/2} y={section.height/2} size={section.fontSizeMm} font={section.font} weight={section.fontWeight} color={section.color} align={section.align} options={section.textOptions}/></g></svg>)}</g>
    {physical && label.stitchingPlacement && label.stitchingPlacement !== 'none' && <g
      data-surface-decoration="border" data-label-stitching={label.stitchingPlacement} clipPath={`url(#${clip})`}
      fill="none" stroke={label.stitchingColour ?? '#555555'} strokeWidth={.18} strokeDasharray=".65 .5"
    ><path d={labelStitchPath(label, width, height)} /></g>}
    {physical&&label.borderVersion===2&&label.borderEnabled&&<g data-surface-decoration="border" fill="none" stroke={label.border} strokeWidth={label.borderWidthMm??.2}><path d={labelBorderPath(label)} strokeDasharray={label.borderStyle==='solid'?undefined:`${(label.borderWidthMm??.2)*3} ${(label.borderWidthMm??.2)*3}`}/></g>}
    {guide && <rect data-label-guide="" x="0" y="0" width={width} height={height} fill="none" stroke="#CC2D24" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
  </g>;
}
import {LabelStyledText} from './LabelStyledText';

const LabelSurfaceDrawing=memo(ArtworkSurfaceSvg);
/** `finish` adds the weave, folds and light of the real label. Print files leave it out. */
export function LabelArtwork({careSample=false,finish=true,...props}:Parameters<typeof LegacyLabelArtwork>[0]&{careSample?:boolean;finish?:boolean}){return <><SavedLabelArtwork {...props}/>{finish&&<LabelMaterial label={props.label}/>}{careSample&&<CareInstructionSample label={props.label}/>}</>;}
function SavedLabelArtwork(props:Parameters<typeof LegacyLabelArtwork>[0]){const label=props.label,face=['tag','hand'].includes(label.category)?label.artworkFace??label.exteriorView??'front':'label',saved=label.artworkSurfaces?.[face];
 const native=saved?readLabelSurface(label):undefined;
 return native?<LabelSurfaceDrawing surface={native.surface} document={native.document}/>:<LegacyLabelArtwork {...props}/>;
}
