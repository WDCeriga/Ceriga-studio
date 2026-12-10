/**
 * Ceriga AI tool registry: the only operations the model may ask for.
 * Shared by the server (which exposes only the active Builder's tools to the model) and the browser
 * (which validates every call against the same schema before the Builder runs it).
 *
 * Risk:
 *   read    - reads state, never changes the project
 *   edit    - reversible change, applied straight away (one undo step per AI reply)
 *   confirm - destructive or consequential: the user must approve before it runs
 */
import { SEAM_FINISHES } from '../../src/app/features/panelling/seamFinishCatalog.ts';
export type AssistantBuilder = 'garment' | 'artwork' | 'labels' | 'packaging';
export type ToolRisk = 'read' | 'edit' | 'confirm';
export type JsonSchema = {
  type?: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: readonly (string | number)[];
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  maxItems?: number;
  pattern?: string;
  additionalProperties?: boolean;
};
export type ToolSpec = {
  name: string;
  /** Short user-facing label for the activity list. */
  label: string;
  description: string;
  builders: readonly AssistantBuilder[];
  risk: ToolRisk;
  parameters: JsonSchema;
};

const ALL: readonly AssistantBuilder[] = ['garment', 'artwork', 'labels', 'packaging'];
const hex: JsonSchema = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$', description: 'Colour as #RRGGBB.' };
const obj = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description: string, maxLength = 200): JsonSchema => ({ type: 'string', description, maxLength });
const num = (description: string, minimum?: number, maximum?: number): JsonSchema => ({ type: 'number', description, ...(minimum !== undefined ? { minimum } : {}), ...(maximum !== undefined ? { maximum } : {}) });
const pathPoint=obj({x:num('Native normalized path x percent.',-200,300),y:num('Native normalized path y percent.',-200,300)},['x','y']);

export const ASSISTANT_TOOLS: ToolSpec[] = [
  {name:'edit_label_layout',label:'Refining label layout',builders:['labels'],risk:'edit',description:'Use native label content-block layout, hierarchy, garment attachment, tag face, edge cut, border, folding allowance and sewing controls. Never add stitching to a printed hang tag. Read the label first. Does not invent garment composition, care or origin.',parameters:obj({label_id:str('Existing label id.',80),face:{type:'string',enum:['front','back']},hierarchy:{type:'string',enum:['brand-first','size-first','large-size-top','large-size-bottom','inline','split']},position:str('Native placement id offered for this category and garment.',50),cut:{type:'string',enum:['straight','rounded','angled']},border_width_mm:num('Border width mm.',0,3),border_inset_mm:num('Border inset mm.',0,15),border_style:{type:'string',enum:['solid','stitched']},stitching:{type:'string',enum:['none','top','bottom','top-bottom','sides']},stitch_colour:hex,stitch_inset_mm:num('Sewing inset mm.',0,15),fold_mm:num('Fold allowance mm.',0,40),margin_mm:num('Content margin mm.',0,20),blocks:{type:'array',maxItems:12,items:obj({key:{type:'string',enum:['brand','size','composition','careText','origin','business','additional']},enabled:{type:'boolean'},align:{type:'string',enum:['left','center','right']},font_size_mm:num('Native block font size mm.',1,30),colour:hex,space_above_mm:num('Space above mm.',0,25),space_below_mm:num('Space below mm.',0,25)},['key'])}},['label_id'])},
  {name:'get_artwork_controls',label:'Reading artwork geometry',builders:['artwork'],risk:'read',description:'Read the real editable path, warp, perspective, mask, repeat/blend/fade and child-layer state of an existing artwork object before changing advanced controls.',parameters:obj({id:str('Existing object id.',80)},['id'])},
  {name:'edit_artwork_structure',label:'Editing native artwork structure',builders:['artwork'],risk:'edit',description:'Use the manual native pen path, group/ungroup, shape combine, live repeat, live blend, warp, perspective, mask and fade operations. Sources stay editable. Read ids and get_artwork_controls first. Pen nodes use percentages of the object bounds; new paths use the supplied frame in artwork units. Combine preserves its editable source shapes. No arbitrary SVG/code is accepted.',parameters:obj({operation:{type:'string',enum:['duplicate','flip','group','ungroup','combine','repeat','release-repeat','blend','release-blend','warp','perspective','path','mask','fade']},id:str('Target id, omitted for a new group/combine/path.',80),ids:{type:'array',maxItems:20,items:str('Selected source or mask id.',80)},combine:{type:'string',enum:['join','subtract','intersect','exclude','divide']},repeat_mode:{type:'string',enum:['radial','mirror-x','mirror-y','mirror-4','turn']},count:{type:'integer',minimum:2,maximum:48},span:num('Repeat angular span.',1,360),gap:num('Native knockout gap.',0,100),steps:{type:'integer',minimum:1,maximum:100},warp_preset:{type:'string',enum:['arc','arc-lower','arc-upper','arch','bulge','squeeze','wave','flag','fish','rise']},bend:num('Warp bend.',-100,100),horizontal:num('Horizontal warp distortion.',-100,100),vertical:num('Vertical warp distortion.',-100,100),reset:{type:'boolean'},flip_x:{type:'boolean'},flip_y:{type:'boolean'},quad:{type:'array',maxItems:4,items:obj({x:num('Normalized corner x.',-2,3),y:num('Normalized corner y.',-2,3)},['x','y'])},nodes:{type:'array',maxItems:128,items:obj({x:num('Path node x percent.',-200,300),y:num('Path node y percent.',-200,300),in:pathPoint,out:pathPoint},['x','y'])},closed:{type:'boolean'},fill:hex,stroke:hex,stroke_width:num('Native stroke width.',0,30),x:num('Frame centre x in artwork units.'),y:num('Frame centre y in artwork units.'),width:num('Frame width.',1,3000),height:num('Frame height.',1,3000),fade_angle:num('Gradient direction degrees.',-360,360),fade_start:num('Fade start percent.',0,100),fade_end:num('Fade end percent.',0,100),blend_mode:{type:'string',enum:['normal','darken','multiply','color-burn','lighten','screen','color-dodge','plus-lighter','overlay','soft-light','hard-light','difference','exclusion','hue','saturation','color','luminosity']}},['operation'])},
  {name:'trace_artwork',label:'Tracing uploaded artwork',builders:['artwork'],risk:'edit',description:'Run the existing manual image-to-vector tracing worker on an uploaded artwork image. The trace remains editable and needs visual review; it is not automatically production-ready. expand converts an existing trace into native editable vector children, just like Expand in the editor.',parameters:obj({id:str('Existing uploaded image id.',80),colours:{type:'integer',minimum:1,maximum:12},detail:num('Trace detail.',0,100),smooth:num('Curve smoothing.',0,100),ignore_white:{type:'boolean'},expand:{type:'boolean'}},['id'])},
  /* ── Shared ─────────────────────────────────────────────── */
  { name: 'get_design_state', label: 'Reading the design', builders: ALL, risk: 'read',
    description: 'Read the current, real state of the open design (after any changes). Use it before referring to details you have not seen, and to verify a change landed.',
    parameters: obj({ detail: { type: 'string', enum: ['summary', 'full'], description: 'full adds every object and option.' } }) },
  { name: 'search_design_knowledge', label: 'Checking design guidance', builders: ALL, risk: 'read',
    description: 'Search Ceriga\'s design and manufacturing knowledge (fabrics, GSM, fits, print methods, embroidery limits, typography, colour, labels, packaging). Each result says whether it is general guidance, manufacturing guidance or a Ceriga capability. Never present general guidance as a confirmed factory specification.',
    parameters: obj({ query: str('What to look up, in plain words.'), topic: { type: 'string', enum: ['fabric', 'fit', 'print', 'embroidery', 'typography', 'colour', 'composition', 'label', 'packaging', 'production', 'style', 'any'] } }, ['query']) },
  { name: 'get_brand_kit', label: 'Reading your Brand Kit', builders: ALL, risk: 'read',
    description: 'Read the customer\'s approved Brand Kit: brand name, colours (with any confirmed production references), fonts, logo and graphic names, company details. Use these instead of inventing a brand identity.',
    parameters: obj({}) },
  { name: 'analyse_reference', label: 'Studying your reference', builders: ALL, risk: 'read',
    description: 'Measure an attached reference image from its pixels: estimated garment colours after background masking (with approximate shares; shadows, multiple garments and similar backgrounds can affect these), and any stripe repeat (direction, how many repeats over the garment, band colours, how wide the dark band is). Always call it before matching a reference’s colours or pattern, and use its hex values instead of guessing.',
    parameters: obj({ image: num('Attachment number, from 1.', 1, 40),crop:obj({x:num('Left fraction.',0,1),y:num('Top fraction.',0,1),width:num('Width fraction.',.02,1),height:num('Height fraction.',.02,1)},['x','y','width','height']) }, ['image']) },
  { name: 'view_design', label: 'Looking at the design', builders: ['garment', 'artwork'], risk: 'read',
    description: 'See a picture of the garment exactly as it looks now (front or back), with all colours, patterns and artwork. Use it after building something from a reference or a detailed brief: compare it with the reference side by side, list what still differs (colour, stripe width and spacing, which parts are covered, size and position of artwork, fonts), fix those, and look again. Do not tell the user it matches until you have looked.',
    parameters: obj({ side: { type: 'string', enum: ['front', 'back'], description: 'Default: the side on screen.' } }) },
  { name: 'offer_choices', label: 'Suggesting options', builders: ALL, risk: 'read',
    description: 'Show options as visual tiles the user taps (always set fabric, swatch or font when the option is one, so it looks like the Builder). Use it (1) whenever you recommend or compare options the user could apply: fabrics, colours, stitching, hems, washes, fits, construction, fonts, effects, label or packaging choices. Each button applies that option. (2) To ask where a change should go when that is unclear (whole garment, body only, hood and cuffs, sleeves…), using the real parts in the design state. (3) When something asked for does not exist in Ceriga: offer the closest real options instead of guessing. Every choice must exist in the design state or tool lists. For a garment part (sleeve, neckline or collar, hood, pocket, button, zip, patch) that is not offered, set upload_part so the user can upload a photo and have Ceriga draw that part. The question is shown above the buttons, so do not repeat the options as a list in your reply: one short line at most, and apply nothing until they pick.',
    parameters: obj({ question: str('One short question, e.g. "Which fabric should I apply?" or "Where should the charcoal go?"', 160),
      choices: { type: 'array', maxItems: 6, items: obj({
        label: str('What the button says, e.g. "Heavyweight fleece · 450 GSM" or "Body only".', 60),
        detail: str('Optional few words on why, e.g. "Most structure for the hood".', 90),
        send: str('The exact request sent when tapped, written as the user, e.g. "Apply heavyweight fleece to the whole hoodie". Omit to send the label.', 200),
        swatch: str('Hex colour: the option shows as a colour tile, e.g. #3A3A3C. For a single colour.', 7),
        palette: { type: 'array', maxItems: 6, description: 'For a colourway or any multi-colour option: every colour with where it goes, largest area first. Shown as a strip in proportion.', items: obj({ hex, role: str('Where it goes, e.g. "Body", "Sleeves", "Rib trims", "Print".', 30), share: num('Rough share of the garment, 1–100.', 1, 100) }, ['hex', 'role']) },
        fabric: str('Fabric id from the library: the option shows the real fabric texture, as on the Fabric page.', 60),
        font: str('Font family from the font list: the option shows text set in that font.', 60),
        sample: str('Text to preview a font with, e.g. the user’s brand or logo text. Defaults to the label.', 40) }, ['label']) },
      upload_part: { type: 'string', enum: ['sleeve', 'neckline', 'hood', 'pocket', 'button', 'zip', 'patch'], description: 'Offer to draw this part from a photo the user uploads.' } }, ['question', 'choices']) },
  { name: 'check_production', label: 'Checking production details', builders: ALL, risk: 'read',
    description: 'Run Ceriga\'s real production checks on the open design (small text, fine lines, colour counts, label requirements, unconfirmed dimensions, raster artwork). Only claim something is production-ready if this returns no problems.',
    parameters: obj({}) },

  {name:'edit_detail_style',label:'Refining trim design',builders:['garment'],risk:'edit',description:'Use native name, visibility, flip, zipper hardware, cord/eyelet/aglet and patch wording/material/edge controls for an existing detail. Does not move the detail or replace it with artwork. Use native pull and patch material choices.',parameters:obj({id:str('Existing trim id.',80),name:str('Detail name.',80),hidden:{type:'boolean'},flip_x:{type:'boolean'},flip_y:{type:'boolean'},zip:obj({zipPullStyle:str('Native zipper pull id.',60),zipPullColor:hex,zipPullScale:num('Pull scale.',.5,1.25),zipSliderPosition:num('Slider position.',0,1),zipBottomOpening:num('Two-way bottom opening.',0,.9),zipSliderColor:hex,zipSliderScale:num('Slider scale.',.5,1.25),zipTeethColor:hex,zipHardwareScale:num('Hardware scale.',.1,3)}),cord:obj({eyelet:{type:'string',enum:['none','stitched','metal','plastic','rubber','embroidered']},tip:{type:'string',enum:['cylinder','cone','bullet','plastic','shrink','rubber','knot','custom']},spacing:num('Native cord spacing.',.55,1.45),thickness:num('Native cord thickness.',.65,1.6),visibleLength:num('Visible cord length.',.45,1),eyeletSize:num('Eyelet size.',.7,1.3),eyeletBore:num('Eyelet opening.',.45,.75),tipLength:num('Tip length.',.6,1.25),tipWidth:num('Tip width.',.6,1.45),loopOffset:num('Hanging loop position.',-1,1)}),patch:obj({material:{type:'string',enum:['embroidered','woven','chenille','pvc','leather','fauxLeather','metal','silicone','printed','twill']},shape:{type:'string',enum:['rectangle','rounded','square','circle','oval','shield','arch','banner','auto']},text:str('User-approved patch wording.',300),textColour:hex,textFont:str('Native font family.',80),textSize:num('Patch wording size.',4,70),textX:num('Wording x percent.',-100,100),textY:num('Wording y percent.',-100,100),textRotation:num('Wording rotation.',-180,180),textTracking:num('Wording spacing.',-3,12),textMethod:{type:'string',enum:['embroidered','woven','printed','embossed','debossed','engraved','moulded','chenille','cast','enamel','foil']},borderThickness:num('Border thickness percent.',0,12),artworkScale:num('Artwork scale percent.',10,150),borderStyle:{type:'string',enum:['stitched','merrow','plain']},stitchedEdge:{type:'boolean'},relief:{type:'string',enum:['raised','recessed']},finish:{type:'string',enum:['stitched','heatPress','velcro','sewOn','ironOn','prongs','rivets','sewingHoles']},edgeStyle:{type:'string',enum:['merrow','laser','folded','raw']},depth:{type:'string',enum:['flat','low','medium','high']},preserveColours:{type:'boolean'},cornerRadius:num('Corner radius.',0,50),padding:num('Artwork padding.',0,30)})},['id'])},
  /* ── Garment Builder ───────────────────────────────────── */
  {name:'place_detail_image',label:'Placing patch artwork',builders:['garment'],risk:'edit',description:'Upload the user’s actual attached logo/image into an existing native patch or logo tab, using the manual patch artwork importer. Preserves its original colours and editable patch material/edge/position controls. Does not generate a substitute logo.',parameters:obj({id:str('Existing patch/tab detail id.',80),attachment:num('Attached image number.',1,40)},['id','attachment'])},
  {name:'edit_fabric_blend',label:'Applying fabric blend recipe',builders:['garment'],risk:'edit',description:'Use the manual Fabric blend inspector’s shared recipe and compatibility validation. Choose two real library fabrics; the dominant share sets the visible texture. This is a representative library recipe, not confirmed supplier composition. Omit parts for the whole garment.',parameters:obj({first:str('First library fabric id.',80),second:str('Second library fabric id.',80),percent:num('Share of the first fabric; the second is 100 minus this.',0,100),parts:{type:'array',maxItems:20,items:str('Existing garment part id.',80)}},['first','second','percent'])},
  {name:'edit_fit_dimensions',label:'Adjusting garment length',builders:['garment'],risk:'edit',description:'Use native length adjustment for tank tops or trousers/shorts, or torso crop for T-shirts and hoodies. Use only requested adjustments, not estimated finished measurements. Waistband and faux-fly dimensions apply only to trousers.',parameters:obj({length_adjust_cm:num('Tank/trouser native adjustment.',-10,15),body_crop_percent:num('T-shirt/hoodie torso crop.',0,30),waistband_height_cm:num('Trouser waistband height.',1,12),fly_length_cm:num('Trouser faux-fly length.',1,18)})},
  {name:'edit_hem',label:'Refining hem construction',builders:['garment'],risk:'edit',description:'Use the real Hem & Cuffs dimensions, colours and stitch controls on an existing region. Read controls.hems for available regions/constructions. Affects only that region, retaining other hems. Dimensions must come from the user or a clearly labelled design suggestion.',parameters:obj({region:str('Existing hem region id.',80),construction:{type:'string',enum:['single-fold','double-fold','raw','distressed','binding','rib','extended-rib','elasticated','adjustable','turn-up']},depth_cm:num('Band/casing height cm.',.1,12),opening_cm:num('Finished opening cm.',1,100),colour:hex,stitch_colour:hex,stitch_style:{type:'string',enum:['standard','double','triple','zigzag','overlock','coverstitch','flatlock','chain','none']}},['region'])},
  {name:'edit_hem_edge_wear',label:'Painting hem edge wear',builders:['garment'],risk:'edit',description:'Use the manual Tear & fray edge brush on a hem/cuff listed in controls.hems. Cuts the actual edge locally while retaining rib construction, colour and material. at is 0–1 along that edge; radius is its fractional half-width. Do not substitute generic artwork holes or switch the whole rib band to raw. Restore/reset removes only painted edge damage.',parameters:obj({region:str('Existing hem/cuff id.',80),mode:{type:'string',enum:['paint','restore','reset']},marks:{type:'array',maxItems:256,items:obj({at:num('Position along edge.',0,1),radius:num('Fractional half-width.',.005,.3),depth:num('Fraction of band depth removed; top stays attached.',.01,.75),fray:num('Loose fibres amount.',0,100),seed:{type:'integer',minimum:0,maximum:4294967295}},['at','radius','depth','fray','seed'])}},['region','mode'])},
  {name:'edit_stitching',label:'Editing seam stitching',builders:['garment'],risk:'edit',description:'Use native stitching settings for a specific seam region or all seams. Read controls.stitching first. Existing manual stitch-style, thread and material controls; not a print or decorative drawn line.',parameters:obj({region:{type:'string',enum:['all','neckline','sleeve','bottom','shoulder','armhole','side','undersleeve']},style:{type:'string',enum:['standard','double','triple','zigzag','overlock','coverstitch','flatlock','chain','piping','none']},piping_width_mm:num('Native piping width in mm.',.5,8),colour:hex,thread:{type:'string',enum:['fine','regular','heavy']},spacing_mm:num('Native stitch row spacing mm.',3,10),density:num('Stitches per inch.',4,14),material:{type:'string',enum:['core-poly','cotton','polyester','nylon']}},['region'])},
  {name:'edit_material_settings',label:'Refining fabric settings',builders:['garment'],risk:'edit',description:'Use native fabric texture intensity and inside-fabric/colour controls. Interior defaults remain linked unless explicitly changed. Read available garment parts and fabric ids first.',parameters:obj({part:str('Existing part id; omit for whole-garment texture.',80),texture:num('Visual texture intensity, 0–100.',0,100),interior_fabric:str('Existing fabric id for the inside.',80),interior_colour:hex,match_interior:{type:'boolean'}})},
  {name:'edit_grading',label:'Editing measurement grading',builders:['garment'],risk:'edit',description:'Use the manual grading and size comparison controls. Only use measurement increments supplied by the user; never infer finished dimensions from a photograph. Changing base size preserves existing grading rules.',parameters:obj({base_size:{type:'string',enum:['xs','s','m','l','xl','xxl']},measurement:str('Existing measurement id for a grading rule.',80),step_cm:num('User-supplied increment between sizes.',-20,20),compare:{type:'boolean'},compare_first:{type:'string',enum:['xs','s','m','l','xl','xxl']},compare_second:{type:'string',enum:['xs','s','m','l','xl','xxl']}})},
  {name:'get_detail_geometry',label:'Reading trim placement',builders:['garment'],risk:'read',description:'Open native Details & trims and read its actual body coordinate frame. Combine with get_panelling surface outlines before placing a zipper onto a hood or sleeve. Use native drawing start/end coordinates for zipper routes rather than guessing body fractions.',parameters:obj({})},
  {name:'get_panelling',label:'Reading garment panels',builders:['garment'],risk:'read',description:'Open the native Seams & panelling editor and read actual surface outlines, panel ids and existing seams for this fit and view. Use for contrast body side inserts and two-tone sleeve panels. Coordinates use the native 2048-square garment drawing, not screen pixels. Read before editing seams, then read again for the resulting panel ids and colour them with set_part_colour.',parameters:obj({})},
  {name:'edit_panel_seam',label:'Editing garment panel seam',builders:['garment'],risk:'edit',description:'Add or update a real editable seam in the manual panelling editor. Read get_panelling first. Give an existing surface id and 2–16 ordered points in native drawing coordinates; boundary-to-boundary seams divide that surface into colourable panels. This is construction, not a print or a note. Returns new_panels: colour every one of them with set_part_colour (a seam alone leaves the panel in the base colour).',parameters:obj({id:str('Existing seam id to update; omit to add.',80),surface:str('Actual surface id from get_panelling.',80),name:str('Short seam name.',80),points:{type:'array',maxItems:16,items:obj({x:num('Native drawing x.',0,2048),y:num('Native drawing y.',0,2048),incoming:obj({x:num('Incoming curve handle x.',0,2048),y:num('Incoming curve handle y.',0,2048)},['x','y']),outgoing:obj({x:num('Outgoing curve handle x.',0,2048),y:num('Outgoing curve handle y.',0,2048)},['x','y'])},['x','y'])},mirror:{type:'boolean'},finish:{type:'string',enum:SEAM_FINISHES.map(row=>row.id),description:'Same seam finishes as the manual inspector. Use the closest visible appearance without asserting how the reference was manufactured.'},finish_width:num('Native visual finish width.',.5,8),stitch_length:num('Native stitch spacing.',1,12),edge_colour:{...hex,description:'Piping, tape or binding edge colour; defaults to colour.'},colour:{...hex,description:'Visible seam thread colour, not panel fabric. Use set_part_colour for panel fabric.'}},['surface','points'])},
  {name:'set_quantities',label:'Updating quote quantities',builders:['garment'],risk:'edit',description:'Use the manual sample/bulk quantity controls. Only use quantities the user supplied. Balanced/even distribution is a design suggestion. Does not submit an order or make a payment. Existing sample minimum and bulk-run limits apply.',parameters:obj({run_id:str('Existing run id; sample for samples.',80),new_bulk:{type:'boolean'},total:{type:'integer',minimum:0,maximum:1000000},sizes:obj({xs:{type:'integer',minimum:0,maximum:1000000},s:{type:'integer',minimum:0,maximum:1000000},m:{type:'integer',minimum:0,maximum:1000000},l:{type:'integer',minimum:0,maximum:1000000},xl:{type:'integer',minimum:0,maximum:1000000},xxl:{type:'integer',minimum:0,maximum:1000000}}),distribution:{type:'string',enum:['balanced','even']}})},
  { name:'edit_detail',label:'Editing garment details',builders:['garment'],risk:'edit',description:'Use the manual Details & trims objects and catalogue. Add a native detail, edit a placed one, duplicate it or copy to the opposite view. Positions are garment-relative fractions, not manufacturing dimensions. Read catalogue and ids from design state. Never invent hardware variants.',parameters:obj({action:{type:'string',enum:['add','update','duplicate','opposite']},id:str('Existing detail id, except add.',80),type:str('Available detail type from state.',40),variant:str('Available variant id.',80),view:{type:'string',enum:['front','back']},x:num('Body-relative x; negative or >1 reaches sleeves.',-2,3),y:num('Body-relative y; negative reaches the hood.',-2,3),native_x:num('Native 2048 drawing start x; read get_detail_geometry and get_panelling first.',0,2048),native_y:num('Native start y.',0,2048),native_end_x:num('Zipper end x on garment fabric.',0,2048),native_end_y:num('Zipper end y on garment fabric.',0,2048),scale:num('Native detail scale.',.2,5),rotation:num('Degrees.',-180,180),colour:hex,stitch:hex,hardware:hex},['action'])},
  { name:'remove_detail',label:'Removing a garment detail',builders:['garment'],risk:'confirm',description:'Remove an existing native garment detail.',parameters:obj({id:str('Detail id.',80)},['id'])},
  { name:'manage_colourways',label:'Working with colourways',builders:['garment'],risk:'edit',
    description:'Create a named complete garment palette, switch to a saved palette, or compare all saved palettes. The same three saved slots as the manual Colourways panel. To create variants, apply a complete palette then save it; do not call a single colour a full colourway.',
    parameters:obj({action:{type:'string',enum:['save','switch','compare']},name:str('Name for a new palette.',60),id:str('Saved colourway id to switch to.',80)},['action']) },
  { name: 'set_fit', label: 'Changing the fit', builders: ['garment'], risk: 'edit',
    description: 'Change the garment fit to one of the fits listed in the design state. Measurements regrade to the new fit, the same as choosing it in Fit & Measurements.',
    parameters: obj({ fit: str('Fit id from the design state, e.g. slim, regular, boxy, oversized.', 40) }, ['fit']) },
  { name: 'draw_custom_part', label: 'Drawing a custom part', builders: ['garment'], risk: 'edit',
    description: 'Draw a garment part from a photo the user attached, with Ceriga’s custom-part generator (the same one as "Custom AI sleeves / neckline / hood" and custom details on the Construction page), and put it on the garment. Works for sleeves, necklines, hoods and pockets, buttons, zips or patches. Use when the user wants a part Ceriga does not offer and has sent a photo of it. Takes up to a minute or two.',
    parameters: obj({ part: { type: 'string', enum: ['sleeve', 'neckline', 'hood', 'pocket', 'button', 'zip', 'patch'] }, image: num('Attachment number (#n) of the photo.', 1, 40), view: { type: 'string', enum: ['front', 'back'], description: 'Pockets, buttons, zips and patches only: which side. Default front.' } }, ['part', 'image']) },
  { name: 'set_garment_option', label: 'Changing construction', builders: ['garment'], risk: 'edit',
    description: 'Change a construction option (neckline, hood, sleeves, shoulder, hem, pockets…) to one of the choices listed for it in the design state under options.',
    parameters: obj({ option: str('Option key from the design state.', 60), value: str('Choice id from that option\'s list.', 120) }, ['option', 'value']) },
  { name: 'set_garment_colour', label: 'Recolouring the garment', builders: ['garment'], risk: 'edit',
    description: 'Colour the whole garment in one colour (every fabric part). Use set_part_colour for contrast parts afterwards.',
    parameters: obj({ colour: hex, name: str('Optional colour name to remember, e.g. washed charcoal.', 60) }, ['colour']) },
  { name: 'set_part_colour', label: 'Colouring a part', builders: ['garment'], risk: 'edit',
    description: 'Colour one garment part (or its linked group, such as both sleeves) using a part id from the design state.',
    parameters: obj({ part: str('Part id from the design state.', 80), colour: hex, include_linked: { type: 'boolean', description: 'Also colour the linked parts (e.g. both cuffs). Default true.' } }, ['part', 'colour']) },
  { name: 'set_fabric', label: 'Changing the fabric', builders: ['garment'], risk: 'edit',
    description: 'Assign a fabric from the Ceriga fabric library to the whole garment, or to one part. Library compositions and GSM are representative, not a supplier specification.',
    parameters: obj({ fabric_id: str('Fabric id from the design state fabric list.', 60), part: str('Optional part id; omit for the whole garment.', 80) }, ['fabric_id']) },
  { name: 'update_measurements', label: 'Updating measurements', builders: ['garment'], risk: 'edit',
    description: 'Set one or more points of measure in centimetres for the base size (or a named size). Other sizes regrade from the size chart rules. Only change measurements the user asked for or agreed to.',
    parameters: obj({ changes: { type: 'array', maxItems: 20, items: obj({ id: str('Measurement id from the design state.', 60), value_cm: num('New value in cm.', 0.5, 300), size: str('Size, e.g. m. Omit for the base size.', 8) }, ['id', 'value_cm']) } }, ['changes']) },
  { name: 'set_wash', label: 'Applying a wash', builders: ['garment'], risk: 'edit',
    description: 'Apply or remove a garment wash or dye finish. type none removes it. Fading washes (vintage, mineral, acid, stone, pigment) take a placement for both sides: centre, shoulders (upper), hem (lower), sleeves, seams & edges, random patches or full. Enzyme and dyes are always whole-garment. Painted or shaped custom fades are done by the user with the fade brush in Wash & Finish.',
    parameters: obj({ type: { type: 'string', enum: ['none', 'vintage', 'mineral', 'acid', 'stone', 'enzyme', 'pigment', 'garmentDye', 'overdye'] }, placement: { type: 'string', enum: ['full', 'center', 'upper', 'lower', 'sleeves', 'edges', 'random'] }, intensity: num('0–100', 0, 100), colour: hex }, ['type']) },
  { name: 'set_stitching_colour', label: 'Changing the stitching', builders: ['garment'], risk: 'edit',
    description: 'Set the visible thread colour for the garment\'s topstitching.',
    parameters: obj({ colour: hex }, ['colour']) },
  { name: 'add_spec_note', label: 'Adding a note', builders: ['garment'], risk: 'edit',
    description: 'Add a note to the tech pack for a section. Use it to record intent the Builder has no control for (e.g. "heavyweight 450 GSM requested, to confirm with factory"). Mark recommendations as recommendations.',
    parameters: obj({ section: { type: 'string', enum: ['measurements', 'fabric', 'neck', 'sleeves', 'hem', 'pockets', 'fading', 'stitching'] }, text: str('The note.', 600) }, ['section', 'text']) },

  /* ── Artwork Studio ────────────────────────────────────── */
  { name: 'create_text', label: 'Adding text', builders: ['artwork'], risk: 'edit',
    description: 'Add real, editable text to the artwork. Positions are in artwork units on the current print side; see the print area and units per cm in the design state.',
    parameters: obj({ text: str('The words.', 400), font: str('Font family from the design state font list.', 60), height_cm: num('Cap height in cm (preferred).', 0.3, 60), font_size: num('Font size in artwork units, if height_cm is not given.', 4, 600), colour: hex, x: num('Centre x.'), y: num('Centre y.'), weight: { type: 'string', enum: ['normal', 'bold'] }, align: { type: 'string', enum: ['left', 'center', 'right'] }, letter_spacing: num('Letter spacing, -50 to 200.', -50, 200), curve: num('Arc the text: -100 (down) to 100 (up). A clearly curved logo or varsity arch needs 70–100; under 40 barely shows. 0 is straight.', -100, 100), rotation: num('Degrees.', -180, 180), outline: { type: 'boolean', description: 'Outline-only lettering.' }, name: str('Layer name.', 60), side: { type: 'string', enum: ['front', 'back'] } }, ['text']) },
  { name: 'create_shape', label: 'Adding a shape', builders: ['artwork'], risk: 'edit',
    description: 'Add a native, editable vector shape from the shape list in the design state.',
    parameters: obj({ shape: str('Shape id, e.g. rect, ellipse, star, shield, racing-plate, badge.', 60), x: num('Centre x.'), y: num('Centre y.'), width: num('Width in units.', 2, 2000), height: num('Height in units.', 2, 2000), fill: hex, stroke: hex, stroke_width: num('Outline width in units; 0 for none.', 0, 60), filled: { type: 'boolean' }, rotation: num('Degrees.', -180, 180), opacity: num('0–100', 0, 100), name: str('Layer name.', 60), side: { type: 'string', enum: ['front', 'back'] } }, ['shape']) },
  { name: 'create_pattern', label: 'Adding a pattern', builders: ['artwork'], risk: 'edit',
    description: 'Add an editable repeating pattern (stripes, checks, plaid, camo…) the way the Builder applies one. cover "garment" fills the whole garment front and back like the "Apply across whole garment" button (the usual choice for striped, checked or camo garments); parts fills only those garment parts (sleeves, hood, pockets…), for colour-blocked or contrast panels; "area" is a free block in the print area (a graphic, not the fabric). For a two-colour stripe or check give ground: the background colour, which is applied to the covered garment or parts in the same step, while colours[0] is the stripe or check colour. Size it in cm with repeat_cm (one full stripe plus gap) and stripe_cm (the stripe itself).',
    parameters: obj({ pattern: str('Pattern id from the design state, e.g. stripes-h for horizontal stripes, stripes for vertical.', 60),
      cover: { type: 'string', enum: ['garment', 'parts', 'area'], description: 'Default garment.' },
      parts: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 40 }, description: 'Garment part ids to fill (from pattern_targets), when cover is parts.' },
      colours: { type: 'array', maxItems: 6, items: hex, description: 'Pattern colours. For one-colour patterns (stripes, checks, dots) this is the stripe colour.' },
      ground: { ...hex, description: 'Background colour under the pattern, put on the covered garment or parts.' },
      repeat_cm: num('One full repeat in cm (stripe + gap). Breton stripes ~2–3, rugby ~6–10, pinstripe ~1.', 0.3, 60),
      stripe_cm: num('Width of the stripe itself in cm.', 0.1, 40),
      both_sides: { type: 'boolean', description: 'Front and back (default true).' }, keep_collar_plain: { type: 'boolean', description: 'Default true: rib collar stays plain.' },
      scale: num('Repeat count across the area, 2–32, if repeat_cm is not given.', 2, 32), target: str('One garment part id (same as parts with one item).', 60), opacity: num('0–100', 0, 100), side: { type: 'string', enum: ['front', 'back'] } }, ['pattern']) },
  { name: 'update_pattern', label: 'Refining a pattern', builders: ['artwork'], risk: 'edit',
    description: 'Edit the existing live pattern, preserving its id and manual editability. Use this instead of adding duplicate patterns when correcting a reference. Rotation is the repeat direction, not the garment outline. Sett entries reference the supplied palette.',
    parameters: obj({ id: str('Existing pattern object id.', 80), colours: { type:'array', maxItems:8, items:hex }, ground:hex,
      repeat_cm:num('Full repeat width in cm.',.3,60), stripe_cm:num('Stripe width in cm.',.1,40), rotation:num('Pattern direction in degrees.',-360,360),
      scale:num('Repeat count.',2,32), keep_collar_plain:{type:'boolean'}, both_sides:{type:'boolean'}, opacity:num('Opacity.',0,100),
      sett:{type:'array',maxItems:24,items:obj({colour:num('Palette index.',0,7),width:num('Relative band width.',1,120)},['colour','width'])},
      print_method:str('An existing print method from the design state.',60) },['id']) },
  { name: 'update_object', label: 'Editing artwork', builders: ['artwork'], risk: 'edit',
    description: 'Change an existing artwork object\'s content or style. Only the fields given change; everything else stays the same.',
    parameters: obj({ id: str('Object id from the design state.', 80), text: str('New words (text only).', 400), font: str('Font family.', 60), font_size: num('Font size in units.', 4, 600), height_cm: num('Cap height in cm (text only).', 0.3, 60), colour: hex, fill: hex, stroke: hex, stroke_width: num('Outline width.', 0, 60), opacity: num('0–100', 0, 100), weight: { type: 'string', enum: ['normal', 'bold'] }, letter_spacing: num('-50 to 200', -50, 200), curve: num('Arc: -100 (down) to 100 (up). A clearly curved logo or arch needs 70–100; under 40 barely shows. 0 straightens it.', -100, 100), outline: { type: 'boolean' }, shadow: { type: 'object', description: 'Soft drop shadow (the editor Shadow control; use this for "drop shadow", not the long-shadow effect). Set enabled false to remove.', properties: { enabled: { type: 'boolean' }, colour: hex, blur: num('Softness 0–20', 0, 20), x: num('Offset right, -8 to 8 (text) or any (shapes, images)', -40, 40), y: num('Offset down, -8 to 8 (text) or any (shapes, images)', -40, 40), opacity: num('0–100', 0, 100) }, required: ['enabled'] }, print_method:str('An existing print method from design state; never a factory capability guarantee.',60), name: str('Layer name.', 60), hidden: { type: 'boolean' }, locked: { type: 'boolean' } }, ['id']) },
  {name:'place_object',label:'Placing artwork on the garment',builders:['artwork'],risk:'edit',description:'Use the manual garment placement presets, preserving the editable object. Show the correct side first. These are design presets, not confirmed production dimensions.',parameters:obj({id:str('Existing object id.',80),placement:{type:'string',enum:['left-chest','centre-chest','full-front','upper-back','full-back','centre']}},['id','placement'])},
  { name: 'transform_objects', label: 'Moving artwork', builders: ['artwork'], risk: 'edit',
    description: 'Move, resize, scale or rotate one or more objects. Absolute values (x, y, width, height, rotation) or relative ones (dx, dy, scale, rotate_by).',
    parameters: obj({ ids: { type: 'array', maxItems: 40, items: str('Object id.', 80) }, x: num('New centre x.'), y: num('New centre y.'), dx: num('Move right by.'), dy: num('Move down by.'), width: num('New width.', 1, 3000), height: num('New height.', 1, 3000), scale: num('Multiply size by, e.g. 1.2.', 0.05, 20), rotation: num('Set rotation in degrees.', -360, 360), rotate_by: num('Add degrees.', -360, 360) }, ['ids']) },
  { name: 'align_objects', label: 'Aligning artwork', builders: ['artwork'], risk: 'edit',
    description: 'Align or distribute objects, relative to the print area (to: area) or to each other (to: selection).',
    parameters: obj({ ids: { type: 'array', maxItems: 40, items: str('Object id.', 80) }, align: { type: 'string', enum: ['left', 'center', 'right', 'top', 'middle', 'bottom', 'distribute-horizontal', 'distribute-vertical', 'stack'] }, to: { type: 'string', enum: ['area', 'selection'] }, gap: num('Gap between stacked objects, in units.', 0, 400) }, ['ids', 'align']) },
  { name: 'arrange_layer', label: 'Reordering layers', builders: ['artwork'], risk: 'edit',
    description: 'Bring an object to the front or send it back.',
    parameters: obj({ id: str('Object id.', 80), to: { type: 'string', enum: ['front', 'back', 'forward', 'backward'] } }, ['id', 'to']) },
  { name: 'apply_effect', label: 'Applying an effect', builders: ['artwork'], risk: 'edit',
    description: 'Apply a live, editable effect to text or a shape (distressed, cracked, faded, vintage-print, halftone, screen-print, embroidery, puff-print, glow, long-shadow, duotone, gradient…). Use remove to take one off.',
    parameters: obj({ id: str('Object id.', 80), effect: str('Effect id from the design state.', 40), amount: num('Strength 0–100.', 0, 100), remove: { type: 'boolean' } }, ['id', 'effect']) },
  { name: 'apply_image_filter', label: 'Editing an image', builders: ['artwork'], risk: 'edit',
    description: 'Apply a non-destructive filter to an image object: remove-background, remove-colour, extract-light, extract-dark, halftone, duotone, threshold, vintage, screen-print and the others in the design state. none clears it.',
    parameters: obj({ id: str('Image object id.', 80), filter: str('Filter id.', 40), ink: hex, background: hex, intensity: num('0–100', 0, 100) }, ['id', 'filter']) },
  { name: 'select_object', label: 'Selecting', builders: ['artwork'], risk: 'edit',
    description: 'Select an object on the canvas (or clear the selection with id null) so the user sees what you are talking about.',
    parameters: obj({ id: { type: 'string', description: 'Object id, or empty to clear.', maxLength: 80 } }, ['id']) },
  { name: 'show_side', label: 'Switching side', builders: ['artwork'], risk: 'edit',
    description: 'Show the front or back of the garment in the artwork canvas.',
    parameters: obj({ side: { type: 'string', enum: ['front', 'back'] } }, ['side']) },
  { name: 'place_reference_image', label: 'Placing your image', builders: ['artwork'], risk: 'edit',
    description: 'Place an attached image on the artwork, as a raster image: the user\u2019s own logo or artwork, or, with crop, a graphic cut out of a reference photo when the user wants that graphic on their garment (never another brand\u2019s logo or trademark). Rebuild lettering as real text instead of cropping it. After placing a photo crop, use apply_image_filter (e.g. extract-light or extract-dark with an ink colour) so only the ink prints, not the fabric around it.',
    parameters: obj({ attachment: { type: 'integer', minimum: 1, maximum: 10, description: 'Attachment number as listed in the conversation (1 = first).' },
      crop: obj({ x: num('Left edge, 0–1 of the image width.', 0, 1), y: num('Top edge, 0–1 of the image height.', 0, 1), width: num('0–1', 0.02, 1), height: num('0–1', 0.02, 1) }, ['x', 'y', 'width', 'height']), x: num('Centre x.'), y: num('Centre y.'), width: num('Width in units.', 10, 2000), remove_background: { type: 'boolean' }, name: str('Layer name.', 60), side: { type: 'string', enum: ['front', 'back'] } }, ['attachment']) },
  { name: 'add_distress', label: 'Adding wear', builders: ['artwork'], risk: 'edit',
    description: 'Put worn details on the garment, as the Artwork page\u2019s Wear tools do: holes, abrasion (scuffed, thinned patches) or rips. Each mark is its own editable object. Place them where wear really happens (hems, cuffs, collar, shoulders, near seams) and vary size and rotation so they look natural.',
    parameters: obj({ kind: { type: 'string', enum: ['holes', 'abrasion', 'rips'] },
      marks: { type: 'array', maxItems: 16, items: obj({ x: num('Centre x in artwork units.'), y: num('Centre y in artwork units.'), size_cm: num('Width in cm.', 0.3, 40), rotation: num('Degrees.', -180, 180) }, ['x', 'y']) },
      roughness: num('Edge roughness 0–100.', 0, 100), fray: num('Fraying 0–100.', 0, 100), side: { type: 'string', enum: ['front', 'back'] } }, ['kind', 'marks']) },
  { name: 'generate_artwork', label: 'Creating artwork', builders: ['artwork'], risk: 'edit',
    description: 'Generate an original raster illustration, motif, texture or pattern tile with the image model and place it as an image object. Use only when native text, shapes, patterns and effects cannot achieve the result. The result is raster, not vector: say so, and that it may need vectorising before production.',
    parameters: obj({ prompt: str('Detailed visual description: subject, style, line quality, colour count and palette, no text unless asked.', 1600), kind: { type: 'string', enum: ['illustration', 'graphic', 'texture', 'pattern-tile', 'reference'] }, transparent: { type: 'boolean', description: 'Transparent background (default true for illustrations and graphics).' }, colours: { type: 'array', maxItems: 6, items: hex }, x: num('Centre x.'), y: num('Centre y.'), width: num('Width in units.', 20, 2000), name: str('Layer name.', 60), side: { type: 'string', enum: ['front', 'back'] } }, ['prompt', 'kind']) },
  { name: 'delete_objects', label: 'Removing artwork', builders: ['artwork'], risk: 'confirm',
    description: 'Remove artwork objects. Needs the user\'s approval.',
    parameters: obj({ ids: { type: 'array', maxItems: 80, items: str('Object id.', 80) }, reason: str('Why, in a few words, for the approval card.', 160) }, ['ids']) },
  { name: 'replace_all_artwork', label: 'Replacing all artwork', builders: ['artwork'], risk: 'confirm',
    description: 'Clear every object on the current side before building a new composition. Needs the user\'s approval. Prefer adding next to existing artwork unless the user asked for a fresh start.',
    parameters: obj({ side: { type: 'string', enum: ['front', 'back'] }, reason: str('For the approval card.', 160) }, ['side']) },

  /* ── Labels ────────────────────────────────────────────── */
  { name: 'create_label', label: 'Creating a label', builders: ['labels'], risk: 'edit',
    description: 'Add a new label: neck (main), care, tag (sleeve/hem) or hand (hang tag).',
    parameters: obj({ category: { type: 'string', enum: ['neck', 'care', 'tag', 'hand'] }, preset: { type: 'string', enum: ['classic', 'framed', 'minimal', 'brand-led', 'size-led', 'care-stack'] } }, ['category']) },
  {name:'get_surface_artwork',label:'Reading label or packaging artwork',builders:['labels','packaging'],risk:'read',description:'Read the real editable artwork document in mm, including object ids. Use before changing label artwork or a packaging panel.',parameters:obj({area:{type:'string',enum:['labels','packaging']},label_id:str('Label id for labels.',80),panel:str('Existing packaging panel id.',40),face:{type:'string',enum:['front','back']}},['area'])},
  {name:'place_surface_image',label:'Placing label or packaging artwork',builders:['labels','packaging'],risk:'edit',description:'Place an actual user attachment on an existing native label or packaging panel, using the same editable image object as manual upload. Preserves its original colours. It remains a raster image, not vector.',parameters:obj({area:{type:'string',enum:['labels','packaging']},label_id:str('Label id.',80),panel:str('Existing packaging panel.',40),face:{type:'string',enum:['front','back']},attachment:num('Image attachment number.',1,40),x_mm:num('Centre x in mm.',-100,1200),y_mm:num('Centre y in mm.',-100,1200),width_mm:num('Width in mm.',.1,1200)},['area','attachment'])},
  {name:'edit_surface_artwork',label:'Editing surface artwork',builders:['labels','packaging'],risk:'edit',description:'Use the manual native label/tag/packaging surface editor. Coordinates and sizes are mm. Text and shapes remain live objects. Read the surface first for ids. Does not add fictitious packaging panels or inserts.',parameters:obj({area:{type:'string',enum:['labels','packaging']},label_id:str('Label id.',80),panel:str('Existing packaging panel.',40),face:{type:'string',enum:['front','back']},operation:{type:'string',enum:['text','shape','update','transform','filter']},id:str('Existing object id for update, transform or filter.',80),text:str('Text supplied or approved by the user. Never invent legal care/origin/composition.',400),font:str('Available font family.',60),font_size_mm:num('Native font size in mm.',1,30),colour:hex,shape:str('Available shape id.',60),fill:hex,stroke:hex,x_mm:num('Centre x in mm.',-100,1200),y_mm:num('Centre y in mm.',-100,1200),width_mm:num('Width in mm.',.1,1200),height_mm:num('Height in mm.',.1,1200),rotation:num('Degrees.',-360,360),filter:str('Existing image filter id.',60)},['area','operation'])},
  { name: 'update_label', label: 'Editing a label', builders: ['labels'], risk: 'edit',
    description: 'Change a label\'s content or style. Only the fields given change. Never fill composition, care or country of origin unless the user gave them: leave them for the user to confirm.',
    parameters: obj({ label_id: str('Label id from the design state.', 80), name: str('Label name.', 60), brand: str('Brand name text.', 80), size: str('Size text, e.g. M.', 12), composition: str('Fibre composition exactly as the user stated it.', 200), origin: str('Country of origin as the user stated it.', 80), business: str('Company details.', 300), care:obj({washing:str('Existing care option id supplied by the user.',30),bleaching:str('Existing option id.',30),drying:str('Existing option id.',30),ironing:str('Existing option id.',30),cleaning:str('Existing option id.',30)}), additional: str('Extra line.', 200), background: hex, text_colour: hex, border: { type: 'boolean' }, border_colour: hex, font: str('Font family from the label font list.', 60), font_weight: { type: 'integer', minimum: 100, maximum: 900 }, font_size_mm: num('Text size in mm.', 1, 30), letter_spacing_mm: num('mm', -1, 5), align: { type: 'string', enum: ['left', 'center', 'right'] }, method: { type: 'string', enum: ['card', 'woven', 'fabric', 'heat', 'dtf', 'dtg', 'screen'] }, fold: { type: 'string', enum: ['straight', 'end', 'centre', 'mitre', 'loop', 'manhattan', 'die'] }, shape: str('Shape id from the design state.', 40) }, ['label_id']) },
  { name: 'set_label_dimensions', label: 'Resizing a label', builders: ['labels'], risk: 'edit',
    description: 'Set a label\'s finished width and height in millimetres.',
    parameters: obj({ label_id: str('Label id.', 80), width_mm: num('Width in mm.', 8, 200), height_mm: num('Height in mm.', 8, 300) }, ['label_id', 'width_mm', 'height_mm']) },
  { name: 'apply_label_preset', label: 'Restyling a label', builders: ['labels'], risk: 'edit',
    description: 'Apply one of the label layout presets.',
    parameters: obj({ label_id: str('Label id.', 80), preset: { type: 'string', enum: ['classic', 'framed', 'minimal', 'brand-led', 'size-led', 'care-stack'] } }, ['label_id', 'preset']) },
  { name: 'apply_brand_to_label', label: 'Applying your brand', builders: ['labels'], risk: 'edit',
    description: 'Apply the Brand Kit brand name, primary colours and label/display font to a label.',
    parameters: obj({ label_id: str('Label id.', 80) }, ['label_id']) },
  { name: 'select_label', label: 'Opening a label', builders: ['labels'], risk: 'edit',
    description: 'Select a label so it shows on the canvas.',
    parameters: obj({ label_id: str('Label id.', 80) }, ['label_id']) },
  { name: 'delete_label', label: 'Removing a label', builders: ['labels'], risk: 'confirm',
    description: 'Remove a label. Needs the user\'s approval.',
    parameters: obj({ label_id: str('Label id.', 80), reason: str('For the approval card.', 160) }, ['label_id']) },

  /* ── Packaging ─────────────────────────────────────────── */
  { name: 'set_packaging_type', label: 'Choosing packaging', builders: ['packaging'], risk: 'edit',
    description: 'Switch to a packaging template (polybags, mailers, boxes) from the design state list. Designs for other templates are kept.',
    parameters: obj({ template_id: str('Template id.', 40) }, ['template_id']) },
  { name: 'update_packaging', label: 'Editing packaging', builders: ['packaging'], risk: 'edit',
    description: 'Change packaging colours, size, shipping label area or production notes. Dimensions stay unconfirmed until the user confirms them.',
    parameters: obj({ exterior: hex, interior: hex, width_mm: num('mm', 40, 1200), height_mm: num('mm', 40, 1200), depth_mm: num('mm', 5, 800), shipping_label: { type: 'boolean' }, notes: str('Production notes (finish, print method, inserts, tissue, stickers).', 1200), panel: str('Panel to show: front, back, top, left, right, interior-lid, interior-base.', 20) }) },
  { name: 'add_packaging_text', label: 'Adding packaging text', builders: ['packaging'], risk: 'edit',
    description: 'Add editable text to a packaging panel.',
    parameters: obj({ panel: str('Panel id.', 20), text: str('The words.', 300), font: str('Font family.', 60), font_size: num('Size in mm.', 2, 200), colour: hex, align: { type: 'string', enum: ['left', 'center', 'right'] }, position: { type: 'string', enum: ['top', 'middle', 'bottom'] }, name: str('Name.', 60) }, ['panel', 'text']) },
  { name: 'update_packaging_element', label: 'Editing packaging artwork', builders: ['packaging'], risk: 'edit',
    description: 'Change a packaging element\'s text, colour, font, size or position.',
    parameters: obj({ id: str('Element id.', 80), text: str('Text.', 300), colour: hex, font: str('Font.', 60), font_size: num('mm', 2, 200), x: num('Centre, mm from panel left.'), y: num('Centre, mm from panel top.'), width: num('mm', 2, 1200), height: num('mm', 2, 1200), rotation: num('deg', -180, 180) }, ['id']) },
  { name: 'remove_packaging_element', label: 'Removing packaging artwork', builders: ['packaging'], risk: 'confirm',
    description: 'Remove a packaging element. Needs the user\'s approval.',
    parameters: obj({ id: str('Element id.', 80), reason: str('For the approval card.', 160) }, ['id']) },
];

// Surface workspaces share the exact same advanced operation schemas and engine.
for(const [name,source,label] of [['edit_surface_structure','edit_artwork_structure','Editing surface structure'],['trace_surface_artwork','trace_artwork','Tracing surface artwork']] as const){
 ASSISTANT_TOOLS.push({name,label,builders:['labels','packaging'],risk:'edit',description:'Use the native label/packaging surface editor with the same operation as '+source+'. Read the surface first. Frame units are mm; pen nodes are percentages of that frame. Released documents stay read-only.',parameters:obj({area:{type:'string',enum:['labels','packaging']},label_id:str('Existing label id.',80),panel:str('Existing packaging panel.',40),face:{type:'string',enum:['front','back']},edit:ASSISTANT_TOOLS.find(tool=>tool.name===source)!.parameters},['area','edit'])});
}

export const TOOL_BY_NAME = new Map(ASSISTANT_TOOLS.map(tool => [tool.name, tool]));
export const toolsFor = (builder: AssistantBuilder | AssistantBuilder[]) => { const areas = Array.isArray(builder) ? builder : [builder]; return ASSISTANT_TOOLS.filter(tool => tool.builders.some(area => areas.includes(area))); };

/** OpenAI Responses function-tool definitions for one Builder. */
export function openAiTools(builder: AssistantBuilder | AssistantBuilder[]) {
  return toolsFor(builder).map(tool => ({ type: 'function' as const, name: tool.name, description: tool.description, parameters: tool.parameters, strict: false }));
}

/** Validates tool arguments against the registry schema. Returns readable errors the model can act on. */
export function validateArgs(schema: JsonSchema, value: unknown, path = 'arguments'): string[] {
  const errors: string[] = [];
  const at = (p: string, message: string) => errors.push(`${p}: ${message}`);
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [`${path}: must be an object`];
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (record[key] === undefined || record[key] === null) at(`${path}.${key}`, 'is required');
    for (const [key, item] of Object.entries(record)) {
      if (item === undefined || item === null) continue;
      const child = schema.properties?.[key];
      if (!child) { if (schema.additionalProperties === false) at(`${path}.${key}`, 'is not a known field'); continue; }
      errors.push(...validateArgs(child, item, `${path}.${key}`));
    }
    return errors;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return [`${path}: must be a list`];
    if (schema.maxItems !== undefined && value.length > schema.maxItems) at(path, `at most ${schema.maxItems} items`);
    value.forEach((item, index) => schema.items && errors.push(...validateArgs(schema.items, item, `${path}[${index}]`)));
    return errors;
  }
  if (schema.type === 'string') {
    if (typeof value !== 'string') return [`${path}: must be text`];
    if (schema.maxLength !== undefined && value.length > schema.maxLength) at(path, `at most ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) at(path, schema.description ?? `must match ${schema.pattern}`);
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return [`${path}: must be a number`];
    if (schema.type === 'integer' && !Number.isInteger(value)) at(path, 'must be a whole number');
    if (schema.minimum !== undefined && value < schema.minimum) at(path, `must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) at(path, `must be at most ${schema.maximum}`);
  }
  if (schema.type === 'boolean' && typeof value !== 'boolean') return [`${path}: must be true or false`];
  if (schema.enum && !schema.enum.includes(value as string)) at(path, `must be one of ${schema.enum.join(', ')}`);
  return errors;
}
