/** Ready colour sets, found by typing a word: a place, a mood, a season, a decade or a fabric. */
export type Palette = { name: string; words: string; colours: string[] };
const row = (name: string, words: string, colours: string): Palette => ({ name, words, colours: colours.split(' ').map(hex => `#${hex}`) });
export const PALETTES: Palette[] = [
  row('Sunset strip', 'sunset summer warm beach california evening miami orange pink', '2b1b3d 8c2f5b e4572e f3a712 f9e4c8'),
  row('Deep forest', 'forest nature green woods outdoor camping earth autumn', '14251c 2f4a36 6b7f4e c2a878 efe7d6'),
  row('Vintage tee', 'vintage retro 70s seventies washed old faded thrift', '3b2f2a a63d2f d98e32 e9cf9a 5b7b7a'),
  row('Nineties sport', '90s nineties sport retro windbreaker old school bright', '1d2d6b 00a19b f2c230 e23b5a f5f3ec'),
  row('Eighties neon', '80s eighties neon arcade night club synthwave cyber', '160f2e ff2e88 21d4fd f9f871 7a3cff'),
  row('Varsity', 'varsity college university team football baseball classic american', '12233f 8a1c2b f2e6c9 c99a3b 2c4a3b'),
  row('Workwear', 'workwear utility denim jeans work heritage worker chore', '1f2a38 3e5c7e b98146 d9c7a3 5a4633'),
  row('Skate', 'skate street graffiti punk loud urban', '111111 e4002b ffd400 00a651 f7f7f5'),
  row('Punk zine', 'punk rock band gig poster zine grunge', '0f0f0f f4f1ea e01e26 f2e205 7d7d7a'),
  row('Metal', 'metal gothic goth dark black heavy horror halloween', '0a0a0a 2a2a2c 6d6d70 bdbdbd 8b0f14'),
  row('Quiet neutrals', 'neutral minimal clean calm simple beige luxury quiet basic', '1f1e1c 6e675d b3a999 ddd5c7 f6f2ea'),
  row('Old money', 'luxury old money classic preppy tennis country club elegant', '1c3329 f4efe2 b59b63 7a2530 1d2b49'),
  row('Ocean', 'ocean sea blue water surf wave coast marine nautical', '06283d 1363a3 47b5c4 bfe6e2 f6efe0'),
  row('Ice', 'ice winter snow cold frost glacier ski', '16324f 4f86b5 a8d0e6 e2f1f8 ffffff'),
  row('Desert', 'desert sand western cowboy southwest dust canyon', '4a2618 a4512b d98f56 ecd1a7 5e7f73'),
  row('Autumn leaves', 'autumn fall october harvest pumpkin leaves', '3a1d13 8a2f1b cf6a1f e3a93b 5c6135'),
  row('Spring garden', 'spring flower floral garden easter pastel fresh', '3d5a40 8fb77e f4c6cf f7e08b fffaf0'),
  row('Candy', 'candy sweet pastel kids cute kawaii bubblegum', 'ff7eb6 ffc2dd a5e3ff fff2a8 b9a2ff'),
  row('Soft pastels', 'pastel baby soft light gentle', 'f3c6cf c9dff2 d8ead0 fbe8c3 d9cdee'),
  row('Matcha', 'matcha green tea cafe calm sage', '2f3e2c 6d8a55 a9bd86 e4e6cf faf6ea'),
  row('Coffee', 'coffee brown chocolate cafe mocha cosy', '2a1a13 5b3a29 98694a d2b08c f3e7d6'),
  row('Cherry', 'cherry red valentine love heart romance berry wine', '3b0a16 8e1230 d42a47 f6b2bd fff3ee'),
  row('Citrus', 'citrus lemon orange fruit summer juice fresh', 'f26b1d f9a826 fbe04a 8fbf3f fffbe8'),
  row('Tropical', 'tropical hawaii island palm holiday aloha jungle', '0d3b2e 1f8a70 ff6f59 ffd166 fdf3dc'),
  row('Reggae', 'jamaica reggae rasta music festival', '101010 007a3d f9d616 ce1126 f4ecd8'),
  row('Tokyo night', 'tokyo japan anime city night cyberpunk', '0b1026 e60039 2de2e6 f706cf f5f5f5'),
  row('Japanese ink', 'japan japanese ink brush zen koi traditional', '16161a c8321f f3ead7 3d5a73 c7a15a'),
  row('Celtic', 'ireland irish celtic green emerald', '0b3d2e 13835b c9b458 f4efe1 2b2b2b'),
  row('Italian summer', 'italy italian mediterranean amalfi lemon riviera', '1d4e89 f6d743 f4f1e8 d1495b 5e8c61'),
  row('Moroccan tile', 'morocco moroccan tile spice market', '0f4c5c e36414 fb8b24 9a031e f3e3c3'),
  row('Nordic', 'nordic scandinavian cool grey wool hygge', '22303c 5d7485 a9b7bf e3dfd6 b5533c'),
  row('Racing', 'racing motorsport car speed formula moto f1', '101215 d7141a f5f6f7 1e5bd6 ffc20e'),
  row('Biker', 'biker motorcycle leather garage flame hot rod', '141110 b5371c f28c28 e6d8bd 6c5b4c'),
  row('Military', 'military army camo surplus tactical olive', '23261c 4b5234 7c7a52 b6a67a 191a17'),
  row('Space', 'space galaxy nasa cosmic planet star universe', '0b0c1e 2b2d6b 7752b0 e98ad1 f3eeff'),
  row('Moon dust', 'moon silver grey chrome metal futuristic y2k', '1b1d22 565c66 9aa3ad d3d8dd f4f6f8'),
  row('Y2K', 'y2k 2000s chrome pink cyber icy glossy', '9ad7ff ff8fd2 c4c9d4 6b5bff ffffff'),
  row('Gold rush', 'gold rich royal champion trophy money', '15120c 5e4717 b8892f e8c766 fbf3d9'),
  row('Royal', 'royal king queen purple crown regal', '1f1147 52288f 8e5cc4 d4a83a f5efff'),
  row('Christmas', 'christmas xmas holiday december festive winter red green', '0f3d2b b3202a f5efe0 c69a3c 2a1a16'),
  row('Halloween', 'halloween spooky october pumpkin ghost', '120d16 f26a1b 6a2c91 9fd356 f3eee2'),
  row('Festival', 'festival hippie psychedelic 60s sixties flower power', 'f15a29 f9c80e 43bccd ea3546 662e9b'),
  row('Disco', 'disco funk party 70s dance groove', '4a1942 c33c54 f5853f fbd44c 25ced1'),
  row('Lavender haze', 'lavender lilac dream purple soft', '3c3260 7f6fb0 b9a9dc e6dcf5 fbf8ff'),
  row('Rose quartz', 'rose pink blush feminine soft romantic', '5a2a35 b8677a e4a7ae f5d9d6 fff8f5'),
  row('Terracotta', 'terracotta clay pottery earth warm rust', '5b2a1b a44a2d d1805a ecc3a2 f8eee2'),
  row('Slate', 'slate grey business mono modern cool', '1a2027 38444f 66757f a5b0b7 e6eaec'),
  row('One ink dark', 'mono black white one colour simple single screen print', '141414 f7f6f2'),
  row('Two ink pop', 'two colour duo bold riso print', 'ff4b3e 2346c9 fbf4e4'),
  row('Riso', 'riso risograph print zine indie poster', 'ff48b0 0078bf ffe800 00a95c f7f3e8'),
  row('Gym', 'gym fitness sport strong energy active run', '0e0f11 c6f432 f3f4f1 5a5f66 ff5a1f'),
  row('Golf club', 'golf club sport green heritage', '123524 f1ead7 b08d57 86a873 233a5e'),
  row('Safari', 'safari animal africa leopard savanna', '2c2116 8a5a2b c99a56 e8d5ab 5f6b43'),
  row('Fire', 'fire flame hot lava burn', '1a0a05 8f1402 e53b0c ff9114 ffe08a'),
  row('Toxic', 'toxic acid slime green alien rave', '0d120b 39ff14 b7ff3c 5b1f8a f4fff0'),
  row('Peach', 'peach apricot soft summer fruit', '7a3b2e e8825f f6b38e fbdcc3 fff6ee'),
];
const clean = (value: string) => value.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1);
/** Best matches first. Every typed word counts, and part of a word is enough. */
export function findPalettes(query: string): Palette[] {
  const asked = clean(query); if (!asked.length) return PALETTES;
  return PALETTES.map((palette, order) => { const words = clean(`${palette.name} ${palette.words}`); return { palette, order, score: asked.reduce((sum, word) => sum + (words.includes(word) ? 3 : words.some(item => item.startsWith(word) || word.length > 4 && word.startsWith(item) && item.length > 3) ? 2 : 0), 0) }; }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.order - b.order).map(item => item.palette);
}

const parts = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), light = (hex: string) => { const [r, g, b] = parts(hex); return .2126 * r + .7152 * g + .0722 * b; };
/**
 * Which new colour each colour in a design becomes. Dark stays dark and light stays light, so words stay readable,
 * and different colours stay different while the palette has enough of them.
 */
export function matchPalette(used: string[], palette: string[]): Map<string, string> {
  const from = [...new Set(used.filter(hex => /^#[0-9a-f]{6}$/i.test(hex)).map(hex => hex.toLowerCase()))].sort((a, b) => light(a) - light(b)), to = [...palette].sort((a, b) => light(a) - light(b)), out = new Map<string, string>();
  if (from.length === 1) { out.set(from[0], [...to].sort((a, b) => Math.abs(light(a) - light(from[0])) - Math.abs(light(b) - light(from[0])))[0]); return out; }
  from.forEach((hex, i) => out.set(hex, to[Math.round(i * (to.length - 1) / (from.length - 1))])); return out;
}
