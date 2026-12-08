"""Builds the Brand Kit v2 mock-up frames (static HTML). Run: python docs/brand-kit/v2/build.py"""
import pathlib

HERE = pathlib.Path(__file__).parent
H = '<svg width="{s}" height="{s}" viewBox="0 0 24 24"><path d="M6 4v16M18 4v16M6 12h12" stroke="{c}" stroke-width="2.4" fill="none"/></svg>'
def mark(s=22, c='#f3efe6'): return H.format(s=s, c=c)

SIDE = '''<aside class="side">
  <div class="wm">CERIGA<i>.</i></div><div class="new">+ New project</div>
  <div class="nav"><i class="ico"></i>Home</div><div class="nav"><i class="ico"></i>Create</div>
  <div class="nav"><i class="ico"></i>Projects</div><div class="nav"><i class="ico"></i>Orders</div><div class="nav"><i class="ico"></i>Inbox</div>
  <div class="gap"></div>
  <div class="nav on"><i class="ico"></i>Brand Kit</div><div class="nav"><i class="ico"></i>Asset Library</div>
  <div class="foot"><span class="bmark" style="width:28px;height:28px;border-radius:8px">{m}</span><span><b>{name}</b><span>{sub}</span></span></div>
</aside>'''

def page(title, body, name='Halden', sub='Brand Kit', foot_mark=True, extra=''):
    side = SIDE.format(m=mark(14) if foot_mark else '<b style="color:#fff;font:600 12px Inter, system-ui, sans-serif">C</b>', name=name, sub=sub)
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><link rel="stylesheet" href="kit.css"></head><body>
<div class="ptop"><span class="wm" style="padding:0">CERIGA<i>.</i></span><span style="color:var(--muted)">☰</span></div>
<div class="shell">{side}<main>{body}</main></div>{extra}</body></html>'''

HEAD = f'''<header class="head">
  <span class="bmark">{mark()}</span>
  <div class="grow"><h1>Halden <span class="kbd" style="font-weight:500">Example brand</span></h1><p>Heavyweight essentials, made slowly.</p></div>
  <button class="btn">Brand sheet</button><button class="btn">Share</button><button class="btn dark">Use in a project</button>
</header>
<nav class="tabs"><span class="tab on">Overview</span><span class="sep"></span><span class="tab">Logos <small>4</small></span><span class="tab">Colours <small>6</small></span><span class="tab">Type <small>3</small></span><span class="tab">Artwork <small>8</small></span><span class="sep"></span><span class="tab">Labels <small>4</small></span><span class="tab">Packaging <small>2</small></span><span class="tab">Materials</span><span class="tab">Company</span>
</nav>'''

def visual(dim=False):
    return f'''<section class="group">
  <div class="ghead"><span class="overline">Visual identity</span><p>What people see on the garment, the tag and the screen</p></div>
  <div class="board">
    <div class="tile logo-main">
      <div class="tile-h" style="color:#fff"><b>Logos</b><small style="color:rgba(255,255,255,.6)">4</small><span class="r"><span class="grounds"><i class="checker"></i><i style="background:var(--h-bone)"></i><i style="background:#1b1c1e"></i><i class="on" style="background:var(--h-forest)"></i></span><span class="add">+ Add</span></span></div>
      <span class="word">HALDEN</span>
      <div class="logo-strip">
        <span class="lthumb checker">{mark(30,'#1f3a2e')}</span>
        <span class="lthumb" style="background:#1b1c1e">{mark(30)}</span>
        <span class="lthumb" style="background:var(--h-bone)"><span class="word sm" style="color:var(--h-forest)">HALDEN</span></span>
        <span class="lthumb" style="background:var(--h-clay)"><svg width="40" height="40" viewBox="0 0 74 74"><circle cx="37" cy="37" r="33" fill="none" stroke="#f3efe6" stroke-width="2"/><path d="M28 24v26M46 24v26M28 37h18" stroke="#f3efe6" stroke-width="3"/></svg></span>
      </div>
      <div class="logo-foot"><span class="chip">Primary</span>Wordmark · SVG · transparent</div>
    </div>
    <div class="tile palette">
      <div class="tile-h"><b>Colours</b><small>Core palette · 6</small><span class="r"><span class="add">Palettes ▾</span><span class="add">+ Add</span></span></div>
      <div class="band big" style="background:var(--h-forest);color:#fff"><div><b>Forest</b><br><span>#1F3A2E · 31 58 46</span></div><span class="ref ref-ok">19-5918 TCX</span></div>
      <div class="band light" style="background:var(--h-bone)"><div><b>Bone</b> <span>#F3EFE6</span></div><span class="ref ref-ok">11-0602 TCX</span></div>
      <div class="band light" style="background:var(--h-sand)"><div><b>Sand</b> <span>#D9C9AD</span></div><span class="ref ref-approx">Approx. only</span></div>
      <div class="band" style="background:var(--h-clay);color:#fff"><div><b>Clay</b> <span>#B5603D</span></div><span class="ref ref-ok">17-1444 TCX</span></div>
      <div style="display:flex;gap:6px;height:30px"><span class="band" style="background:var(--h-moss);flex:1;padding:0"></span><span class="band" style="background:var(--h-ink);flex:1;padding:0"></span><span class="band light" style="flex:1.2;padding:0 8px;align-items:center;background:#fff;box-shadow:0 0 0 1px var(--line2);font-size:11px;color:var(--muted)">+2 accents</span></div>
    </div>
    <div class="tile type">
      <div class="tile-h"><b>Typography</b><small>3 styles · 2 fonts</small><span class="r"><span class="add">Aa Fonts</span><span class="add">+ Style</span></span></div>
      <div class="trow"><span class="role">Display</span><span style="font:500 34px/1.05 var(--serif);letter-spacing:-.01em">Made slowly, worn for years.</span><span class="spec">Halden Serif · Medium · 40</span></div>
      <div class="trow"><span class="role">Body</span><span style="font:400 14px/1.5 Inter, system-ui, sans-serif;color:var(--ink2)">Cut in Porto from 480 gsm loopback cotton. Garment dyed, pre-washed and finished by hand.</span><span class="spec">Inter · Regular · 14</span></div>
      <div class="trow"><span class="role">Label</span><span style="font:600 11px/1.4 Inter, system-ui, sans-serif;letter-spacing:.14em;text-transform:uppercase">100% organic cotton · Wash at 30°</span><span class="spec">Inter · Semibold · 7 pt · +14</span></div>
    </div>
    <div class="tile art">
      <div class="tile-h"><b>Artwork</b><small>8 · from Asset Library</small><span class="r"><span class="add">View all</span><span class="add">+ Add</span></span></div>
      <div class="atile p-dots"><label>Dot repeat · pattern</label></div>
      <div class="atile p-stripe"><label>Field stripe · pattern</label></div>
      <div class="atile" style="background:var(--h-sand)"><svg width="74" height="74" viewBox="0 0 90 90"><circle cx="45" cy="45" r="40" fill="none" stroke="#1f3a2e" stroke-width="2"/><text x="45" y="50" text-anchor="middle" font-family="Georgia" font-size="13" letter-spacing="3" fill="#1f3a2e">LISBOA</text></svg><label>Back print · screen</label></div>
      <div class="atile" style="background:#1b1c1e"><span class="word sm">HALDEN</span><label>Woven patch</label></div>
    </div>
  </div>
</section>'''

def physical():
    return f'''<section class="group">
  <div class="ghead"><span class="overline">Physical identity</span><p>What a factory makes: labels, packaging, materials and the company behind them</p></div>
  <div class="phys">
    <div class="ptile labels">
      <div class="tile-h"><b>Labels</b><small>Saved from Labels Studio · 4</small><span class="r"><span class="add">+ New label</span></span></div>
      <div class="lab"><span class="card" style="width:110px;height:48px;background:var(--h-forest)"><span class="word sm" style="font-size:13px">HALDEN</span></span><b>Main neck</b><span>Woven · 50 × 20 mm</span></div>
      <div class="lab"><span class="card" style="width:46px;height:46px;background:var(--h-bone);font:600 16px Inter, system-ui, sans-serif;color:var(--h-forest)">M</span><b>Size</b><span>Woven · 20 × 20</span></div>
      <div class="lab"><span class="card" style="width:52px;height:92px;background:#fff;font-size:5.5px;line-height:1.6;color:#555;padding:6px">HALDEN<br>HALDEN LTD<br>RN 123456<br>— content —<br>— care —</span><b>Care</b><span>Satin · per product</span></div>
      <div class="lab"><span class="card" style="width:52px;height:88px;background:var(--h-sand);border-radius:4px">{mark(22,'#1f3a2e')}</span><b>Hang tag</b><span>350 gsm card</span></div>
    </div>
    <div class="ptile pack">
      <div class="tile-h"><b>Packaging</b><small>2 templates</small><span class="r"><span class="add">+ New</span></span></div>
      <div style="border-radius:10px;background:var(--h-forest);display:grid;place-items:center;min-height:150px;position:relative"><span class="word sm" style="font-size:14px">HALDEN</span><span style="position:absolute;left:8px;bottom:6px;font-size:10.5px;color:rgba(255,255,255,.7)">Mailer · 350 × 250</span></div>
      <div class="p-dots" style="border-radius:10px;position:relative"><span style="position:absolute;left:6px;bottom:6px" class="chip">Tissue</span></div>
    </div>
    <div class="ptile mat">
      <div class="tile-h"><b>Materials & trims</b><small>Preferred, used as defaults in Materials</small><span class="r"><span class="later">Phase 3</span></span></div>
      <div class="fab"><i style="background:var(--h-forest)"></i><div><b>Loopback 480</b><span>100% CO · 480 gsm</span></div></div>
      <div class="fab"><i style="background:var(--h-bone)"></i><div><b>Jersey 220</b><span>100% CO · 220 gsm</span></div></div>
      <div class="fab"><i style="background:repeating-linear-gradient(90deg,#d0cdc5 0 2px,#e6e3dc 2px 4px)"></i><div><b>1×1 rib</b><span>Cuffs & hems</span></div></div>
      <div class="fab"><i style="background:#2b2b2b;display:grid;place-items:center"></i><div><b>YKK #5 metal</b><span>Antique brass</span></div></div>
    </div>
    <div class="ptile company">
      <div class="tile-h"><b>Company details</b><small>Reused on every label</small><span class="r"><span class="add">Edit</span></span></div>
      <dl class="dl"><div><dt>Legal name</dt><dd>Halden Ltd</dd></div><div><dt>Registered address</dt><dd>12 Rua do Almada, Porto</dd></div><div><dt>RN</dt><dd>123456</dd></div><div><dt>CA</dt><dd>—</dd></div></dl>
      <div class="note">ⓘ<span><b style="color:var(--ink)">Set per product, never here:</b> country of manufacture, fibre content and care. They change with each garment, so the Labels step asks for them and checks them before you order.</span></div>
    </div>
  </div>
</section>'''

populated = page('Brand Kit — populated', f'<div class="wrap">{HEAD}{visual()}{physical()}</div>')

empty_body = f'''<div class="wrap">
<header class="head">
  <span class="bmark" style="background:var(--tint);box-shadow:inset 0 0 0 1px var(--line2)"><span style="font:600 18px Inter, system-ui, sans-serif;color:var(--faint)">?</span></span>
  <div class="grow"><h1><span style="border-bottom:1.5px dashed var(--line2);color:var(--faint);font-weight:500">Name your brand</span></h1><p>Your logos, colours, type and labels, ready in every Builder. Add what you have; nothing is required.</p></div>
</header>
<section class="quick" style="display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:10px">
  <div class="slot" style="min-height:190px;background:var(--ink);color:#fff">
    <span class="deco" style="opacity:.9;display:flex;gap:6px;align-items:center"><span class="lthumb checker" style="width:56px;height:56px;border-radius:10px;opacity:.9"></span><span style="font-size:18px;opacity:.6">→</span><span style="display:flex;gap:3px"><i style="width:14px;height:40px;border-radius:4px;background:#5d6b57;display:block"></i><i style="width:14px;height:40px;border-radius:4px;background:#c9b99b;display:block"></i><i style="width:14px;height:40px;border-radius:4px;background:#9c5a3c;display:block"></i></span></span>
    <span class="overline" style="color:rgba(255,255,255,.55)">Fastest start</span>
    <b style="font-size:15px">Start from your logo</b>
    <p style="color:rgba(255,255,255,.7)">Drop a logo here. We save it to your Asset Library, check its background and suggest a palette from its colours. You confirm each one.</p>
    <div class="acts"><span class="btn sm" style="background:#fff">⤒ Upload logo</span><span class="btn sm ghost" style="color:#fff">Choose from library</span></div>
  </div>
  <div class="slot"><span class="deco" style="display:flex;gap:3px"><i style="width:18px;height:46px;border-radius:5px;background:#dcdad4;display:block"></i><i style="width:18px;height:46px;border-radius:5px;background:#e6e4df;display:block"></i><i style="width:18px;height:46px;border-radius:5px;background:#eeece8;display:block"></i></span>
    <b>Colours</b><p>Pick, paste a HEX, or search Pantone and TCX references.</p><div class="acts"><span class="btn sm">+ Add colours</span></div></div>
  <div class="slot"><span class="deco" style="font:500 40px/1 var(--serif);color:#d8d6d0">Aa</span>
    <b>Typography</b><p>Browse fonts or upload your own, then set heading, body and label styles.</p><div class="acts"><span class="btn sm">Aa Choose fonts</span></div></div>
</section>
<section class="group">
  <div class="ghead"><span class="overline">Also part of your kit</span><p>Add these as you make them; each Builder offers “Save to Brand Kit”.</p></div>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px">
    <div class="slot" style="min-height:120px"><b>Artwork</b><p>Prints, patches and repeats.</p><div class="acts"><span class="btn sm ghost" style="padding:0">+ From library</span></div></div>
    <div class="slot" style="min-height:120px"><b>Labels</b><p>Save a label from Labels Studio.</p><div class="acts"><span class="btn sm ghost" style="padding:0">Open Labels →</span></div></div>
    <div class="slot" style="min-height:120px"><b>Packaging</b><p>Save a mailer or box as a template.</p><div class="acts"><span class="btn sm ghost" style="padding:0">Open Packaging →</span></div></div>
    <div class="slot" style="min-height:120px"><b>Company details</b><p>Legal name, address and RN, reused on labels.</p><div class="acts"><span class="btn sm ghost" style="padding:0">+ Add details</span></div></div>
  </div>
</section>
<section class="group" aria-hidden="true" style="opacity:.6">
  <div class="ghead"><span class="overline">Your board</span><p>Fills in as you add things</p></div>
  <div class="board">
    <div class="tile" style="grid-column:span 7;height:200px;background:none;box-shadow:inset 0 0 0 1px var(--line2);display:grid;place-items:center"><span style="width:46%;height:22px;border-radius:6px;background:var(--tint)"></span></div>
    <div class="tile" style="grid-column:span 5;height:200px;background:none;box-shadow:inset 0 0 0 1px var(--line2);padding:14px;display:flex;flex-direction:column;gap:6px"><i style="flex:2;border-radius:8px;background:var(--tint)"></i><i style="flex:1;border-radius:8px;background:#f8f7f5"></i><i style="flex:1;border-radius:8px;background:#f8f7f5"></i></div>
    <div class="tile" style="grid-column:span 7;height:120px;background:none;box-shadow:inset 0 0 0 1px var(--line2);padding:20px;display:flex;flex-direction:column;gap:10px"><i style="width:60%;height:18px;border-radius:5px;background:var(--tint)"></i><i style="width:80%;height:8px;border-radius:4px;background:#f8f7f5"></i><i style="width:40%;height:8px;border-radius:4px;background:#f8f7f5"></i></div>
    <div class="tile" style="grid-column:span 5;height:120px;background:none;box-shadow:inset 0 0 0 1px var(--line2);padding:14px;display:grid;grid-template-columns:repeat(4,1fr);gap:6px"><i style="border-radius:8px;background:var(--tint)"></i><i style="border-radius:8px;background:#f8f7f5"></i><i style="border-radius:8px;background:var(--tint)"></i><i style="border-radius:8px;background:#f8f7f5"></i></div>
  </div>
</section>
</div>'''
empty = page('Brand Kit — empty', empty_body, name='Your brand', sub='Start your Brand Kit', foot_mark=False)

# ---------- Logo interactions ----------
logo_extra = f'''<div class="scrim" style="position:fixed"></div>
<div class="drawer" style="position:fixed">
  <div class="dhead"><h3>Primary logo</h3><span class="grow"></span><span class="iconbtn">⋯</span><span class="iconbtn">✕</span></div>
  <div class="dbody">
    <div style="border-radius:14px;height:230px;position:relative;display:grid;place-items:center" class="checker">
      <span class="word" style="font-size:34px;color:var(--h-forest)">HALDEN</span>
      <span style="position:absolute;left:10px;top:10px" class="chip" >Transparent ✓</span>
      <span style="position:absolute;right:10px;top:10px;font-size:11px;color:var(--muted)">SVG · vector · 1 colour</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">
      <span class="lthumb checker" style="height:52px;box-shadow:0 0 0 2px var(--ink)"><span class="word sm" style="font-size:8px;color:var(--h-forest)">HALDEN</span></span>
      <span class="lthumb" style="height:52px;background:#fff;box-shadow:0 0 0 1px var(--line2)"><span class="word sm" style="font-size:8px;color:var(--h-forest)">HALDEN</span></span>
      <span class="lthumb" style="height:52px;background:#1b1c1e"><span class="word sm" style="font-size:8px;color:#ccc">HALDEN</span></span>
      <span class="lthumb" style="height:52px;background:var(--h-forest)"><span class="word sm" style="font-size:8px">HALDEN</span></span>
      <span class="lthumb" style="height:52px;background:var(--h-sand);position:relative"><svg width="30" height="34" viewBox="0 0 30 34"><path d="M9 2l6 3 6-3 7 5-3 6-3-1v20H5V12l-3 1-3-6z" fill="#e9e4da" stroke="#b9b2a4" transform="translate(1 0)"/></svg></span>
    </div>
    <p style="margin:-8px 0 0;font-size:11px;color:var(--faint)">Preview on transparent, white, black, brand colour and on a garment. Low contrast on black: 1.6 : 1 — add a reversed version.</p>
    <div class="field"><span class="lbl">Name</span><span class="input">Halden wordmark</span></div>
    <div class="field"><span class="lbl">Role</span><span class="seg"><span class="on">Primary</span><span>Secondary</span><span>Wordmark</span><span>Mark</span><span>Emblem</span></span></div>
    <div class="field"><span class="lbl">Versions</span>
      <div style="display:flex;gap:6px"><span class="chip">Positive</span><span class="chip" style="background:#1b1c1e;color:#fff">Reversed</span><span class="add" style="box-shadow:0 0 0 1px var(--line2)">+ Add version</span></div></div>
    <div style="display:flex;flex-direction:column;gap:2px;margin-top:auto" class="menu">
      <div class="hl">✎ Edit in Artwork Studio</div><div>⤓ Download SVG / PNG</div><div>↻ Replace file</div><div>⟲ Used in 6 projects</div>
    </div>
  </div>
  <div class="dfoot"><span style="font-size:11.5px;color:var(--faint)">Changes save automatically · v3</span><span class="grow"></span><span class="btn">Remove from kit</span></div>
</div>
<div class="pop menu" style="position:fixed;left:770px;top:118px;width:300px;padding:6px">
  <div style="font:600 12px Inter, system-ui, sans-serif;color:var(--faint);padding:6px 10px 4px">Add a logo</div>
  <div class="hl" style="align-items:flex-start"><span style="font-size:15px">⤒</span><span><b style="font-weight:500">Upload a file</b><br><span style="font-size:11.5px;color:var(--muted)">SVG, PNG or PDF · or drop anywhere on the board</span></span></div>
  <div style="align-items:flex-start"><span style="font-size:15px">▦</span><span><b style="font-weight:500">Choose from Asset Library</b><br><span style="font-size:11.5px;color:var(--muted)">Pins it; nothing is copied</span></span></div>
  <div style="align-items:flex-start"><span style="font-size:15px">✎</span><span><b style="font-weight:500">Create in Artwork Studio</b><br><span style="font-size:11.5px;color:var(--muted)">Comes back here when you save</span></span></div>
</div>
<div class="callout" data-n="1" style="position:fixed;left:770px;top:84px">Add opens a small popover, not a big modal</div>
<div class="callout" data-n="2" style="position:fixed;left:1010px;top:330px">Every preview ground, incl. on-garment, with a contrast warning</div>
<div class="callout" data-n="3" style="position:fixed;left:1010px;top:520px">Inline name, role and versions; saves as you go</div>'''
logo = page('Brand Kit — logo', f'<div class="wrap">{HEAD}{visual()}</div>', extra=logo_extra)

# ---------- Colour interactions ----------
colour_extra = '''<div class="pop" style="position:fixed;left:700px;top:150px;width:372px;padding:14px;display:flex;flex-direction:column;gap:12px">
  <div style="display:flex;align-items:center;gap:8px"><span class="seg"><span class="on">Picker</span><span>Libraries</span><span>From image</span></span><span class="grow"></span><span class="iconbtn">✕</span></div>
  <div style="height:170px;border-radius:10px;position:relative;background:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(152,60%,40%))"><i style="position:absolute;left:64%;top:66%;width:16px;height:16px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.3);background:#1f3a2e;transform:translate(-50%,-50%)"></i></div>
  <div style="display:flex;gap:10px;align-items:center"><span class="iconbtn" style="box-shadow:0 0 0 1px var(--line2)">⌖</span>
    <div style="flex:1;height:12px;border-radius:6px;position:relative;background:linear-gradient(90deg,red,#ff0,lime,cyan,blue,#f0f,red)"><i style="position:absolute;left:42%;top:50%;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 1px 3px rgba(0,0,0,.2);transform:translate(-50%,-50%)"></i></div></div>
  <div style="display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr;gap:6px"><span class="input" style="height:30px">#1F3A2E</span><span class="input" style="height:30px">31</span><span class="input" style="height:30px">58</span><span class="input" style="height:30px">46</span></div>
  <div style="display:flex;gap:8px"><span class="input" style="flex:1;height:30px">Forest</span><span class="seg"><span class="on">Primary</span><span>Accent</span><span>Neutral</span></span></div>
  <div style="border-top:1px solid var(--line);padding-top:12px;display:flex;flex-direction:column;gap:8px">
    <div style="display:flex;align-items:baseline"><span class="lbl" style="color:var(--ink);font-weight:600">Production reference</span><span class="grow"></span><span style="font-size:11px;color:var(--faint)">What the factory matches</span></div>
    <div style="display:flex;gap:10px;align-items:center;padding:8px;border-radius:10px;background:var(--tint)"><span style="width:28px;height:28px;border-radius:7px;background:#20402f"></span><span style="flex:1;font-size:12px"><b style="font-weight:500">19-5918 TCX</b><br><span style="font-size:11px;color:var(--faint)">Closest in library · ΔE 2.1 · screen match only</span></span><span class="btn sm">Use</span></div>
    <div style="display:flex;gap:10px;align-items:center;padding:8px;border-radius:10px"><span style="width:28px;height:28px;border-radius:7px;background:#253d33"></span><span style="flex:1;font-size:12px"><b style="font-weight:500">5535 C</b><br><span style="font-size:11px;color:var(--faint)">ΔE 3.4</span></span><span class="btn sm ghost">Use</span></div>
    <label style="display:flex;gap:8px;align-items:center;font-size:12px;color:var(--ink2)"><span style="width:15px;height:15px;border-radius:4px;box-shadow:inset 0 0 0 1.5px var(--line2)"></span>Confirmed against a physical swatch</label>
  </div>
</div>
<div class="pop" style="position:fixed;left:1090px;top:150px;width:300px;padding:14px;display:flex;flex-direction:column;gap:10px">
  <div style="display:flex;align-items:center"><b style="font-size:12.5px">From your logo</b><span class="grow"></span><span style="font-size:11px;color:var(--faint)">4 found</span></div>
  <div class="checker" style="height:90px;border-radius:10px;display:grid;place-items:center"><span class="word sm" style="color:var(--h-forest);font-size:16px">HALDEN</span></div>
  <div style="display:flex;gap:6px">
    <span style="flex:1;height:44px;border-radius:8px;background:#1f3a2e;box-shadow:0 0 0 2px #fff,0 0 0 3.5px var(--ink)"></span><span style="flex:1;height:44px;border-radius:8px;background:#f3efe6;box-shadow:0 0 0 2px #fff,0 0 0 3.5px var(--ink)"></span><span style="flex:1;height:44px;border-radius:8px;background:#b5603d"></span><span style="flex:1;height:44px;border-radius:8px;background:#6f7b5a"></span></div>
  <span class="btn dark sm" style="justify-content:center">Add 2 colours</span>
</div>
<div class="callout" data-n="1" style="position:fixed;left:700px;top:112px">Opens anchored to the swatch — the board stays visible</div>
<div class="callout" data-n="2" style="position:fixed;left:448px;top:600px;max-width:240px">Approximate matches stay “Approx. only” until confirmed; never sent as a spec</div>
<div class="callout" data-n="3" style="position:fixed;left:1090px;top:112px">Import palette from a logo or image</div>
<div class="callout" data-n="4" style="position:fixed;left:448px;top:420px">Drag bands to reorder; palettes group colours (Core, SS27)</div>'''
colour = page('Brand Kit — colour', f'<div class="wrap">{HEAD}{visual()}</div>', extra=colour_extra)

# ---------- Type interactions ----------
fonts = [('Fraunces','Serif','9 weights · variable','OFL',"font-family:var(--serif);font-weight:500"),('Inter','Sans','9 weights · variable','OFL',"font-family:Inter, system-ui, sans-serif;font-weight:500"),('Halden Serif','Uploaded','Regular, Medium','Your licence',"font-family:var(--serif);font-style:italic"),('Archivo Black','Display','1 weight','OFL',"font-family:Impact,Arial Black;font-weight:800"),('Space Mono','Mono','2 weights','OFL',"font-family:'Courier New',monospace")]
rows=''
for i,(n,c,w,l,st) in enumerate(fonts):
    sel = i==0
    rows += f'''<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 14px;padding:14px 16px;border-radius:12px;{'background:#fff;box-shadow:0 0 0 2px var(--ink)' if sel else 'background:var(--tint)'}">
      <span style="{st};font-size:30px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Made slowly, worn for years.</span><span style="font-size:15px;color:var(--faint)">{'★' if i in (0,1) else '☆'}</span>
      <span style="font-size:11.5px;color:var(--muted)"><b style="color:var(--ink);font-weight:500">{n}</b> · {c} · {w} · {l}</span><span></span>
      {'''<div style="grid-column:1/-1;display:flex;flex-direction:column;gap:10px;margin-top:6px;padding-top:10px;border-top:1px solid var(--line)">
        <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="chip">Light 300</span><span class="chip">Regular 400</span><span class="chip" style="background:var(--ink);color:#fff">Medium 500</span><span class="chip">Semibold 600</span><span class="chip">Bold 700</span><span class="chip">Black 900</span><span class="chip" style="font-style:italic">Italic</span></div>
        <div style="display:flex;gap:14px;align-items:center;font-size:11.5px;color:var(--muted)"><span style="width:60px">Weight</span><span style="flex:1;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--ink) 45%,var(--line2) 45%);position:relative"><i style="position:absolute;left:45%;top:50%;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.25);transform:translate(-50%,-50%)"></i></span><span>500</span></div>
        <div style="display:flex;gap:14px;align-items:center;font-size:11.5px;color:var(--muted)"><span style="width:60px">Optical size</span><span style="flex:1;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--ink) 70%,var(--line2) 70%)"></span><span>72</span></div>
        <div class="note" style="background:var(--tint);box-shadow:none">✓ <span>SIL Open Font License: free for commercial use on garments, labels and packaging; embedding in PDFs allowed.</span></div>
      </div>''' if sel else ''}
    </div>'''
type_extra = f'''<div class="scrim" style="position:fixed"></div>
<div class="drawer wide" style="position:fixed">
  <div class="dhead"><h3>Choose a font</h3><span style="font-size:12px;color:var(--faint)">for <b style="color:var(--ink);font-weight:500">Display</b> style</span><span class="grow"></span><span class="iconbtn">✕</span></div>
  <div style="display:flex;gap:8px;padding:12px 18px;border-bottom:1px solid var(--line);align-items:center">
    <span class="input" style="width:200px">⌕ <span style="color:var(--faint)">Search fonts</span></span>
    <span class="input" style="flex:1">Made slowly, worn for years.</span>
    <span class="seg"><span>S</span><span class="on">M</span><span>L</span></span>
  </div>
  <div style="flex:1;display:grid;grid-template-columns:150px minmax(0,1fr);min-height:0">
    <div style="padding:14px 10px 14px 18px;display:flex;flex-direction:column;gap:1px;border-right:1px solid var(--line);font-size:12.5px">
      <span class="nav" style="height:28px">All</span><span class="nav on" style="height:28px">★ Favourites</span><span class="nav" style="height:28px">Recent</span><span class="nav" style="height:28px">In this kit</span>
      <span class="overline" style="padding:12px 10px 6px">Category</span>
      <span class="nav" style="height:28px">Sans</span><span class="nav" style="height:28px">Serif</span><span class="nav" style="height:28px">Display</span><span class="nav" style="height:28px">Script</span><span class="nav" style="height:28px">Mono</span>
      <span class="overline" style="padding:12px 10px 6px">Yours</span>
      <span class="nav" style="height:28px">Uploaded · 2</span>
      <span style="margin-top:auto" class="btn sm">⤒ Upload font</span>
    </div>
    <div style="padding:14px 18px;display:flex;flex-direction:column;gap:8px;overflow:hidden">{rows}</div>
  </div>
  <div class="dfoot"><span style="font-size:11.5px;color:var(--muted)">Fraunces Medium · 40 / 1.05 · −1%</span><span class="grow"></span><span class="btn">Cancel</span><span class="btn dark">Use for Display</span></div>
</div>
<div class="callout" data-n="1" style="position:fixed;left:700px;top:92px">One scroll area; filters on the left, your preview text on top</div>
<div class="callout" data-n="2" style="position:fixed;left:910px;top:300px">Real weights from the font file, plus variable axes — no typing weights</div>
<div class="callout" data-n="3" style="position:fixed;left:910px;top:470px">Licence shown before you choose</div>'''
typ = page('Brand Kit — type', f'<div class="wrap">{HEAD}{visual()}</div>', extra=type_extra)

for name, html in [('populated', populated), ('empty', empty), ('logo', logo), ('colour', colour), ('type', typ)]:
    (HERE / f'{name}.html').write_text(html, encoding='utf-8')
print('built')
