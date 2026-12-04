"""Builds src/styles/studio-light.css: the customer app pages in the Builder's light look.

The customer pages were written dark, with colours as Tailwind arbitrary classes (bg-[#161618]).
Rather than rewrite every page, each dark colour class they use gets a light counterpart, scoped
to html.studio-light, which only the customer layouts set. Run again after adding new colours:

    python scripts/build-studio-light.py
"""
import colorsys
import glob
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ['Dashboard', 'Notifications', 'SupportChatPage', 'Catalog', 'Drafts', 'Studio', 'ManufacturerOrder',
         'PackagingOnly', 'Orders', 'OrderDetail', 'Settings', 'Delivery', 'OrderCheckout', 'NotFound']
SKIP = ('builder', 'superadmin', 'manufacturer', 'marketing')

files = [os.path.join(ROOT, 'src/app/pages', f'{page}.tsx') for page in PAGES]
for path in glob.glob(os.path.join(ROOT, 'src/app/components/**/*.tsx'), recursive=True):
    rel = os.path.relpath(path, os.path.join(ROOT, 'src/app/components')).replace('\\', '/')
    if not rel.split('/')[0] in SKIP:
        files.append(path)
# Builder pieces that also sit inside customer pages (the packaging page uses the Builder's packaging panel).
files.append(os.path.join(ROOT, 'src/app/components/builder/LabelsPackagingStep.tsx'))

CLASS = re.compile(r'(?<![\w-])((?:[a-z-]+:)*)(bg|text|border(?:-[trblxy])?|from|via|to|ring|divide|fill|stroke|placeholder|outline|shadow|decoration|accent|caret)-\[(#[0-9a-fA-F]{3,8})\](?:/(\d+))?')
NAMED = re.compile(r'(?<![\w-])((?:[a-z-]+:)*!?)(bg|text|border(?:-[trblxy])?|divide|ring|placeholder)-(white|black)(?:/(\d+))?(?![\w-])')

found = set()
for path in files:
    if not os.path.exists(path):
        continue
    source = open(path, encoding='utf-8').read()
    for match in CLASS.finditer(source):
        found.add(('hex',) + match.groups())
    for match in NAMED.finditer(source):
        found.add(('named',) + match.groups())


def rgb(hex_colour):
    h = hex_colour.lstrip('#')
    if len(h) in (3, 4):
        h = ''.join(c * 2 for c in h[:3])
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def to_hex(r, g, b):
    return '#%02x%02x%02x' % tuple(round(max(0, min(1, v)) * 255) for v in (r, g, b))


PRIMARY_RED = {'#cc2d24', '#e5534a', '#b8261e', '#d93a31', '#ff3b30'}
INK = '#262626'


def light(kind, hex_colour):
    """The Builder-light counterpart of one dark-theme colour, or None to keep it."""
    r, g, b = rgb(hex_colour)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if kind in ('bg', 'from', 'via', 'to', 'fill', 'accent'):
        if hex_colour.lower() in PRIMARY_RED:
            return INK if hex_colour.lower() == '#cc2d24' else '#000000'  # primary actions are black in the Builder
        if l < 0.3:
            return to_hex(*colorsys.hls_to_rgb(h, min(1, 1 - (l - 0.035) * 0.45), s * (0.6 if s > 0.15 else 1)))
        return None
    if kind.startswith(('border', 'divide', 'ring', 'outline', 'stroke', 'shadow', 'decoration')):
        if l < 0.4 and s < 0.3:
            return to_hex(*colorsys.hls_to_rgb(h, 1 - l * 0.6, s))
        if l < 0.3:
            return to_hex(*colorsys.hls_to_rgb(h, 0.85, s * 0.6))
        return None
    if kind in ('text', 'placeholder', 'caret'):
        if l > 0.6:
            return to_hex(*colorsys.hls_to_rgb(h, max(0.1, min(0.46, 1.05 - l)), s))
        return None
    return None


PROP = {'bg': 'background-color', 'text': 'color', 'from': '--tw-gradient-from', 'via': '--tw-gradient-via',
        'to': '--tw-gradient-to', 'ring': '--tw-ring-color', 'fill': 'fill', 'stroke': 'stroke', 'placeholder': 'color',
        'outline': 'outline-color', 'decoration': 'text-decoration-color', 'accent': 'accent-color', 'caret': 'caret-color',
        'shadow': '--tw-shadow-color', 'divide': 'border-color'}


def prop(kind):
    if kind.startswith('border'):
        side = {'t': 'top', 'r': 'right', 'b': 'bottom', 'l': 'left'}.get(kind[-1]) if kind != 'border' else None
        if kind in ('border-x', 'border-y'):
            return 'border-color'
        return f'border-{side}-color' if side else 'border-color'
    return PROP[kind]


def selector(variants, token):
    target = f'[class~="{variants}{token}" i]'
    variants = variants.replace('!', '')
    tail = ''
    for variant in variants.rstrip(':').split(':') if variants else []:
        tail += {'hover': ':hover', 'focus': ':focus', 'focus-visible': ':focus-visible', 'active': ':active',
                 'disabled': ':disabled', 'group-hover': '', 'placeholder': '::placeholder'}.get(variant, '')
        if variant not in ('hover', 'focus', 'focus-visible', 'active', 'disabled', 'group-hover', 'placeholder'):
            return None  # responsive and data variants keep their own rules
    if variants.startswith('group-hover'):
        return f'html.studio-light .group:hover {target}'
    return f'html.studio-light {target}{tail}'


DARK_FILLS = ['bg-[#cc2d24]', 'bg-[#ff3b30]', 'bg-[#262626]', 'bg-[#171717]', 'bg-black', 'bg-primary', 'bg-[#e5534a]', 'bg-red-', 'bg-[#534AB7]', 'bg-emerald-', 'bg-green-']
rules = []
for item in sorted(found, key=lambda t: tuple(x or '' for x in t)):
    if item[0] == 'hex':
        _, variants, kind, colour, alpha = item
        mapped = light(kind.split('-')[0] if not kind.startswith('border') else kind, colour)
        if not mapped:
            continue
        token = f'{kind}-[{colour}]' + (f'/{alpha}' if alpha else '')
        value = mapped
        if alpha:
            r, g, b = rgb(mapped)
            value = f'rgb({round(r*255)} {round(g*255)} {round(b*255)} / {int(alpha)/100})'
    else:
        _, variants, kind, name, alpha = item
        a = int(alpha) / 100 if alpha else 1
        token = f'{kind}-{name}' + (f'/{alpha}' if alpha else '')
        if kind == 'text' or kind == 'placeholder':
            value = f'rgb(38 38 38 / {max(a, 0.45)})' if name == 'white' else None  # faint white reads too pale on white
        elif kind == 'bg':
            if name == 'white':
                value = f'rgb(0 0 0 / {round(a * 0.6, 3)})' if a < 1 else None
            else:
                # Dark wells (inputs, rows) become the Builder's pale field; real overlays stay.
                value = '#fafaf9' if a <= 0.4 else None
        else:
            value = f'rgb(0 0 0 / {round(min(0.14, a * 0.9), 3)})' if name == 'white' else None
        if not value:
            continue
    sel = selector(variants or '', token)
    if not sel:
        continue
    if item[0] == 'named' and kind == 'text' and name == 'white':
        # White text stays white where the element itself is a dark or primary fill.
        guard = ''.join(f':not([class*="{d}" i])' if d.endswith('-') else f':not([class~="{d}" i])' for d in DARK_FILLS)
        sel = sel.replace('::placeholder', guard + '::placeholder') if '::placeholder' in sel else sel + guard
    p = prop(kind)
    if kind == 'placeholder':
        sel = sel + '::placeholder'
    if (variants or '').endswith('!'):
        # Tailwind's !important utilities live in a layer, and layered !important beats unlayered;
        # the earliest layer wins for !important, so these go in the base layer.
        rules.append(f'@layer base {{ {sel} {{ {p}: {value} !important; }} }}')
    else:
        rules.append(f'{sel} {{ {p}: {value}; }}')

HEAD = '''/* Generated by scripts/build-studio-light.py — the customer pages in the Builder's light look. Do not edit by hand. */
html.studio-light {
  color-scheme: light;
  --background: #ffffff; --foreground: #262626;
  --card: #ffffff; --card-foreground: #262626;
  --popover: #ffffff; --popover-foreground: #262626;
  --primary: #262626; --primary-foreground: #ffffff;
  --secondary: #f5f5f4; --secondary-foreground: #262626;
  --muted: #f5f5f4; --muted-foreground: #737373;
  --accent: #f5f5f4; --accent-foreground: #262626;
  --border: #e8e8e6; --input: #e8e8e6; --input-background: #ffffff; --switch-background: #d4d4d2;
  --ring: #262626;
  --sidebar: #fbfbfa; --sidebar-foreground: #262626; --sidebar-primary: #262626; --sidebar-primary-foreground: #ffffff;
  --sidebar-accent: #f1f1ef; --sidebar-accent-foreground: #262626; --sidebar-border: #ebebe9; --sidebar-ring: #262626;
  --ceriga-bg: #ffffff; --ceriga-bg-elevated: #fbfbfa; --ceriga-surface: #ffffff;
  --ceriga-border: #e8e8e6; --ceriga-border-strong: #dcdcd9; --ceriga-border-dashed: #d4d4d1;
  --ceriga-text: #262626; --ceriga-text-secondary: #525252; --ceriga-text-muted: #737373; --ceriga-text-faint: #8a8a8a; --ceriga-text-dim: #a3a3a3;
  --ceriga-accent: #262626; --ceriga-accent-soft: #000000; --ceriga-accent-bg: #f5f5f4; --ceriga-nav-hover: #f5f5f4; --ceriga-progress-track: #ececea;
  --ceriga-status-progress-bg: #fdf5eb; --ceriga-status-progress-text: #9a5b17; --ceriga-status-progress-border: #f0dcc2;
  --ceriga-status-done-bg: #eef6f0; --ceriga-status-done-text: #3b7a4c; --ceriga-status-done-border: #cfe5d5;
}
html.studio-light, html.studio-light body, html.studio-light #root, html.studio-light .ceriga-page { background: #ffffff; color: #262626; }
/* The Builder's type scale: quiet eyebrow, medium title, one short line under it. */
html.studio-light .ceriga-page-eyebrow { font-size: 10px; letter-spacing: 0.14em; color: #8a8a8a; margin-bottom: 0.35rem; }
html.studio-light .ceriga-page-title { font-size: 20px; font-weight: 500; letter-spacing: -0.01em; color: #262626; }
html.studio-light .ceriga-page-sub { font-size: 13px; color: #737373; }
html.studio-light .ceriga-btn-ghost { border-color: #e2e2df; }
html.studio-light .ceriga-btn-ghost:hover { background: #f5f5f4; border-color: #d4d4d1; }
html.studio-light .ceriga-btn-primary { font-weight: 500; }
html.studio-light .ceriga-overlay { background: rgb(0 0 0 / 0.28); }
html.studio-light input, html.studio-light textarea, html.studio-light select { color-scheme: light; }
'''
TAIL = '''
/* Primary actions read white on black, whatever text class they carry. */
html.studio-light :is([class~="bg-[#CC2D24]" i], [class~="bg-[#FF3B30]" i]), html.studio-light :is([class~="bg-[#CC2D24]" i], [class~="bg-[#FF3B30]" i]) * { color: #ffffff; }
'''
out = os.path.join(ROOT, 'src/styles/studio-light.css')
open(out, 'w', encoding='utf-8', newline='\n').write(HEAD + '\n'.join(rules) + '\n' + TAIL)
print(f'{len(rules)} rules from {len(found)} colour classes in {len(files)} files -> {os.path.relpath(out, ROOT)}')
