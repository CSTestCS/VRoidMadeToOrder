// Static game data: catalog of fabrics, threads, dye ingredients, trims and buttons,
// plus the vocabulary used to generate customer requests.

// tex: Poly Haven scan folder under assets/textures (CC0), or 'proc:<kind>' for generated textures.
// mode: 'tint' = scan is desaturated and multiplied with the bought colour; 'orig' = scan colours kept.
// tileM: how many metres of fabric one texture tile covers.
export const FABRICS = [
  { id: 'muslin', name: 'Muslin', tex: 'stretch_poplin', mode: 'tint', tileM: 0.12, quality: 0.12, price: 3, width: 1.0, rough: 0.9, sheen: 0.25, opacity: 1, dye: 1.0, pattern: 0, tags: ['casual', 'breathable', 'cheap'], colors: ['#efe6d2', '#e8dcc0'] },
  { id: 'burlap', name: 'Hessian (burlap)', tex: 'rough_linen', mode: 'tint', tileM: 0.25, quality: 0.05, price: 2, width: 1.0, rough: 0.98, sheen: 0.1, opacity: 1, dye: 0.7, pattern: 0.05, tags: ['sturdy', 'rustic', 'cheap'], colors: ['#b59a72', '#a58a60'] },
  { id: 'calico', name: 'Calico print', tex: 'fabric_pattern_05', mode: 'orig', tileM: 0.22, quality: 0.2, price: 4, width: 1.1, rough: 0.88, sheen: 0.2, opacity: 1, dye: 0.6, pattern: 0.6, tags: ['casual', 'cute', 'cheap'], colors: ['#ffffff'] },
  { id: 'gingham', name: 'Gingham', tex: 'proc:gingham', mode: 'tint', tileM: 0.05, quality: 0.25, price: 5, width: 1.1, rough: 0.85, sheen: 0.2, opacity: 1, dye: 0.8, pattern: 0.5, tags: ['casual', 'cute'], colors: ['#c0392b', '#2e5fa8', '#2f7d4a', '#222222', '#e58fb0'] },
  { id: 'poplin', name: 'Cotton poplin', tex: 'stretch_poplin', mode: 'tint', tileM: 0.1, quality: 0.35, price: 7, width: 1.4, rough: 0.8, sheen: 0.3, opacity: 1, dye: 1.0, pattern: 0, tags: ['casual', 'breathable', 'formal'], colors: ['#ffffff', '#f3e7cf', '#1f2a44', '#8fb3d9', '#c94f5a', '#2b2b2b', '#e9c84a', '#6aa36f'] },
  { id: 'waffle', name: 'Waffle piqué', tex: 'waffle_pique_cotton', mode: 'tint', tileM: 0.12, quality: 0.35, price: 8, width: 1.4, rough: 0.92, sheen: 0.2, opacity: 1, dye: 1.0, pattern: 0.1, tags: ['casual', 'sporty', 'breathable'], colors: ['#ffffff', '#1f2a44', '#9ab7a0', '#e2a6b2'] },
  { id: 'terry', name: 'Terry cloth', tex: 'terry_cloth', mode: 'tint', tileM: 0.12, quality: 0.3, price: 7, width: 1.5, rough: 0.98, sheen: 0.15, opacity: 1, dye: 1.0, pattern: 0.05, tags: ['casual', 'soft', 'warm'], colors: ['#ffffff', '#f0c9a8', '#a8d0e0'] },
  { id: 'linen', name: 'Linen', tex: 'rough_linen', mode: 'tint', tileM: 0.18, quality: 0.5, price: 11, width: 1.4, rough: 0.9, sheen: 0.25, opacity: 1, dye: 0.9, pattern: 0.05, tags: ['breathable', 'summer', 'natural'], colors: ['#ece3d0', '#d6c7a6', '#9fb2a0', '#5d6c86'] },
  { id: 'denim', name: 'Denim', tex: 'denim_fabric', mode: 'orig', tileM: 0.15, quality: 0.45, price: 10, width: 1.5, rough: 0.85, sheen: 0.15, opacity: 1, dye: 0.5, pattern: 0.1, tags: ['sturdy', 'casual'], colors: ['#ffffff'] },
  { id: 'corduroy', name: 'Corduroy', tex: 'ribbed_corduroy', mode: 'tint', tileM: 0.14, quality: 0.5, price: 12, width: 1.4, rough: 0.8, sheen: 0.55, opacity: 1, dye: 0.9, pattern: 0.15, tags: ['warm', 'casual', 'sturdy'], colors: ['#8a5a32', '#4a5a2c', '#7a2c34', '#2c3550'] },
  { id: 'fleece', name: 'Polar fleece', tex: 'polar_fleece', mode: 'tint', tileM: 0.15, quality: 0.35, price: 9, width: 1.5, rough: 1.0, sheen: 0.3, opacity: 1, dye: 0.3, pattern: 0, tags: ['warm', 'soft', 'sporty'], colors: ['#d64545', '#3c5a99', '#e8e8e8', '#3d3d3d'] },
  { id: 'herringbone', name: 'Wool herringbone', tex: 'poly_wool_herringbone', mode: 'orig', tileM: 0.2, quality: 0.7, price: 22, width: 1.5, rough: 0.9, sheen: 0.35, opacity: 1, dye: 0.8, pattern: 0.25, tags: ['warm', 'formal'], colors: ['#ffffff'] },
  { id: 'boucle', name: 'Wool bouclé', tex: 'wool_boucle', mode: 'tint', tileM: 0.15, quality: 0.75, price: 26, width: 1.4, rough: 0.95, sheen: 0.3, opacity: 1, dye: 0.9, pattern: 0.2, tags: ['warm', 'luxury', 'formal'], colors: ['#f2ece0', '#d8b4a6', '#8a8f9a', '#202020'] },
  { id: 'suede', name: 'Faux suede', tex: 'scuba_suede', mode: 'tint', tileM: 0.15, quality: 0.6, price: 18, width: 1.4, rough: 0.9, sheen: 0.6, opacity: 1, dye: 0.4, pattern: 0, tags: ['luxury', 'warm', 'edgy'], colors: ['#a0673a', '#5a3a28', '#2a2a2a', '#7a8a6a'] },
  { id: 'leather', name: 'Leather', tex: 'fabric_leather_02', mode: 'tint', tileM: 0.25, quality: 0.8, price: 34, width: 1.2, rough: 0.55, sheen: 0.1, clearcoat: 0.25, opacity: 1, dye: 0.25, pattern: 0.05, tags: ['edgy', 'sturdy', 'luxury'], colors: ['#2a1d17', '#6b3a22', '#111111', '#7a1f25'] },
  { id: 'floral', name: 'Floral cotton', tex: 'fabric_pattern_07', mode: 'orig', tileM: 0.25, quality: 0.45, price: 10, width: 1.1, rough: 0.85, sheen: 0.25, opacity: 1, dye: 0.6, pattern: 0.85, tags: ['cute', 'summer', 'casual'], colors: ['#ffffff'] },
  { id: 'velvet', name: 'Velvet', tex: 'velour_velvet', mode: 'tint', tileM: 0.15, quality: 0.85, price: 32, width: 1.4, rough: 0.7, sheen: 1.0, sheenRough: 0.35, opacity: 1, dye: 0.7, pattern: 0, tags: ['luxury', 'formal', 'warm'], colors: ['#5a1a2e', '#1d2a5c', '#1f4a32', '#111111', '#8a6a2a'] },
  { id: 'jacquard', name: 'Quatrefoil jacquard', tex: 'quatrefoil_jacquard_fabric', mode: 'tint', tileM: 0.2, quality: 0.9, price: 40, width: 1.4, rough: 0.6, sheen: 0.8, sheenRough: 0.3, opacity: 1, dye: 0.6, pattern: 0.7, tags: ['luxury', 'formal'], colors: ['#d9c48a', '#a83246', '#2f4a7a', '#f2efe6'] },
  { id: 'silk', name: 'Silk charmeuse', tex: 'proc:silk', mode: 'tint', tileM: 0.1, quality: 0.95, price: 45, width: 1.1, rough: 0.28, sheen: 1.0, sheenRough: 0.2, opacity: 1, dye: 1.0, pattern: 0, tags: ['luxury', 'formal', 'summer'], colors: ['#f4efe4', '#b8243c', '#1b3a6b', '#e7b6c4', '#2b2b2b', '#d6a33a', '#2f6b55'] },
  { id: 'satin', name: 'Poly satin', tex: 'proc:satin', mode: 'tint', tileM: 0.1, quality: 0.4, price: 9, width: 1.5, rough: 0.3, sheen: 0.9, sheenRough: 0.25, opacity: 1, dye: 0.2, pattern: 0, tags: ['formal', 'cute'], colors: ['#ffffff', '#c8102e', '#101010', '#f4b6c2', '#4b6cb7', '#6a2c91'] },
  { id: 'chiffon', name: 'Chiffon (sheer)', tex: 'proc:chiffon', mode: 'tint', tileM: 0.05, quality: 0.65, price: 14, width: 1.5, rough: 0.6, sheen: 0.6, opacity: 0.45, dye: 0.8, pattern: 0, tags: ['sheer', 'summer', 'formal'], colors: ['#ffffff', '#f5c6d0', '#bfe3e8', '#1a1a1a', '#e9d8a6'] },
  { id: 'lace', name: 'Lace', tex: 'proc:lace', mode: 'tint', tileM: 0.12, quality: 0.8, price: 28, width: 1.3, rough: 0.7, sheen: 0.4, opacity: 1, cutout: true, dye: 0.7, pattern: 0.9, tags: ['sheer', 'luxury', 'cute', 'formal'], colors: ['#ffffff', '#f2e6d0', '#111111', '#c9a0b4'] },
];
export const fabricById = id => FABRICS.find(f => f.id === id);

export const THREADS = [
  { id: 'cotton', name: 'Cotton thread', quality: 0.3, price: 2, len: 100, rough: 0.85, metal: 0, dye: 1.0, colors: ['#f4f1ea', '#111111', '#7a2a2a', '#2a3f6b', '#3f6b3a', '#c89b3c', '#8a8a8a', '#e8a0b0'] },
  { id: 'poly', name: 'Polyester thread', quality: 0.35, price: 2.5, len: 150, rough: 0.6, metal: 0, dye: 0.25, colors: ['#ffffff', '#000000', '#d42a2a', '#1f5fd4', '#ffd400', '#20a050', '#ff7ab6', '#7a3fc9'] },
  { id: 'silk', name: 'Silk floss', quality: 0.85, price: 9, len: 60, rough: 0.3, metal: 0, dye: 1.0, colors: ['#fff8ee', '#b8102e', '#0f2e7a', '#0f6a4a', '#e9b23c', '#5a1a6a', '#f2b6c8'] },
  { id: 'metallic', name: 'Metallic thread', quality: 0.9, price: 12, len: 40, rough: 0.25, metal: 1, dye: 0.0, colors: ['#d4af37', '#c0c0c0', '#b87333'] },
];
export const threadById = id => THREADS.find(t => t.id === id);

// absorb: per-unit absorbance in R,G,B (Beer–Lambert); colour of a unit concentration ≈ exp(-absorb)
export const INGREDIENTS = [
  { id: 'onion', name: 'Onion skins', kind: 'herb', price: 1, absorb: [0.15, 0.55, 1.25], icon: '#c87a2a' },
  { id: 'walnut', name: 'Walnut hulls', kind: 'herb', price: 1.5, absorb: [0.75, 0.95, 1.15], icon: '#5a3a22' },
  { id: 'weld', name: 'Weld', kind: 'herb', price: 2, absorb: [0.05, 0.15, 1.4], icon: '#d8c43a' },
  { id: 'turmeric', name: 'Turmeric', kind: 'herb', price: 2, absorb: [0.02, 0.3, 1.9], icon: '#f0b020' },
  { id: 'madder', name: 'Madder root', kind: 'herb', price: 4, absorb: [0.12, 1.3, 1.2], icon: '#b8322e' },
  { id: 'woad', name: 'Woad', kind: 'herb', price: 4, absorb: [1.0, 0.45, 0.15], icon: '#3e6aa8' },
  { id: 'indigo', name: 'Indigo', kind: 'herb', price: 8, absorb: [1.9, 1.1, 0.25], icon: '#1f2f7a' },
  { id: 'cochineal', name: 'Cochineal', kind: 'herb', price: 9, absorb: [0.2, 1.8, 0.7], icon: '#c4184e' },
  { id: 'logwood', name: 'Logwood', kind: 'herb', price: 6, absorb: [0.9, 1.5, 0.5], icon: '#5a2a6a' },
  { id: 'nettle', name: 'Nettle', kind: 'herb', price: 2, absorb: [0.7, 0.25, 0.9], icon: '#5f8a3a' },
  { id: 'alum', name: 'Alum', kind: 'mineral', price: 2, absorb: [0, 0, 0], effect: 'brighten', icon: '#e8e8f0' },
  { id: 'iron', name: 'Iron (ferrous sulfate)', kind: 'mineral', price: 2.5, absorb: [0.45, 0.42, 0.38], effect: 'sadden', icon: '#4a4a48' },
  { id: 'ochre', name: 'Yellow ochre', kind: 'mineral', price: 3, absorb: [0.15, 0.4, 0.95], icon: '#c8902e' },
  { id: 'copper', name: 'Copper (verdigris)', kind: 'mineral', price: 5, absorb: [0.9, 0.2, 0.55], icon: '#3aa88a' },
  { id: 'lapis', name: 'Lapis lazuli', kind: 'mineral', price: 18, absorb: [1.6, 1.0, 0.05], icon: '#1f4fb0' },
  { id: 'chalk', name: 'Chalk', kind: 'mineral', price: 1, absorb: [0, 0, 0], effect: 'dilute', icon: '#f4f2ea' },
];
export const ingredientById = id => INGREDIENTS.find(i => i.id === id);

export const RIBBONS = [
  { id: 'tape', name: 'Cotton tape', style: 'plain', quality: 0.2, price: 0.5, deco: 0.15, colors: ['#f4efe4', '#222222'] },
  { id: 'grosgrain', name: 'Grosgrain ribbon', style: 'rib', quality: 0.4, price: 1.2, deco: 0.3, colors: ['#b8243c', '#1b3a6b', '#111111', '#f4efe4', '#2f6b55'] },
  { id: 'satin', name: 'Satin ribbon', style: 'satin', quality: 0.55, price: 1.8, deco: 0.4, colors: ['#ffffff', '#c8102e', '#f4b6c2', '#4b6cb7', '#111111', '#d6a33a'] },
  { id: 'velvet', name: 'Velvet ribbon', style: 'velvet', quality: 0.75, price: 3, deco: 0.45, colors: ['#5a1a2e', '#111111', '#1d2a5c'] },
  { id: 'lacetrim', name: 'Lace trim', style: 'lace', quality: 0.7, price: 3.5, deco: 0.7, colors: ['#ffffff', '#f2e6d0', '#111111'] },
  { id: 'braid', name: 'Gold braid', style: 'braid', quality: 0.9, price: 6, deco: 0.8, colors: ['#d4af37', '#c0c0c0'] },
];
export const ribbonById = id => RIBBONS.find(r => r.id === id);

export const BUTTONS = [
  { id: 'plastic', name: 'Plastic buttons', quality: 0.15, price: 1, pack: 8, mat: 'plastic', colors: ['#f4f1ea', '#111111', '#7a2a2a', '#2a3f6b'] },
  { id: 'wood', name: 'Wooden buttons', quality: 0.35, price: 2, pack: 6, mat: 'wood', colors: ['#8a5a32'] },
  { id: 'horn', name: 'Horn buttons', quality: 0.6, price: 4, pack: 6, mat: 'horn', colors: ['#3a2a20'] },
  { id: 'pearl', name: 'Mother-of-pearl', quality: 0.85, price: 8, pack: 6, mat: 'pearl', colors: ['#f2eee8'] },
  { id: 'brass', name: 'Brass buttons', quality: 0.75, price: 6, pack: 6, mat: 'metal', colors: ['#c9a24a'] },
];
export const buttonById = id => BUTTONS.find(b => b.id === id);

export const EMBROIDERY_MOTIFS = [
  { id: 'flower', name: 'Flower' }, { id: 'star', name: 'Star' }, { id: 'heart', name: 'Heart' },
  { id: 'leaf', name: 'Leaf sprig' }, { id: 'swirl', name: 'Swirl' }, { id: 'diamond', name: 'Diamond' },
];
export const BORDER_STYLES = [
  { id: 'running', name: 'Running stitch' }, { id: 'zigzag', name: 'Zig-zag' }, { id: 'scallop', name: 'Scallop' },
  { id: 'cross', name: 'Cross-stitch' }, { id: 'chain', name: 'Chain stitch' },
];

export const STARTING_STATE = {
  money: 120,
  fabrics: [
    { type: 'muslin', color: '#efe6d2', length: 3.0 },
    { type: 'burlap', color: '#b59a72', length: 1.5 },
    { type: 'calico', color: '#ffffff', length: 1.5 },
  ],
  threads: [
    { type: 'cotton', color: '#f4f1ea', length: 100 },
    { type: 'cotton', color: '#111111', length: 100 },
  ],
  ingredients: { onion: 4, walnut: 3, weld: 2, alum: 2 },
  ribbons: [{ type: 'tape', color: '#f4efe4', length: 2 }],
  buttons: [{ type: 'wood', color: '#8a5a32', count: 6 }],
};

export const FEMALE_NAMES = ['Aiko', 'Hana', 'Mika', 'Yui', 'Rin', 'Emi', 'Noa', 'Lena', 'Clara', 'Iris', 'Mila', 'Ivy', 'June', 'Rosa', 'Nina', 'Ada', 'Lucia', 'Mei', 'Kira', 'Saki', 'Yuna', 'Wren', 'Ola', 'Pia', 'Dara', 'Sophie', 'Elena', 'Maya', 'Chloe', 'Anya', 'Freya', 'Nadia', 'Amara', 'Keiko', 'Sakura', 'Greta'];
export const MALE_NAMES = ['Kaito', 'Ren', 'Haru', 'Theo', 'Felix', 'Riku', 'Akira', 'Eli', 'Tomo', 'Hiroshi', 'Kenji', 'Daichi', 'Marco', 'Lukas', 'Oscar', 'Jonas', 'Mateo', 'Hugo', 'Aaron', 'Victor', 'Ivan', 'Samuel', 'Kofi', 'Tariq', 'Sven', 'Diego', 'Yusuf', 'Ethan', 'Leon', 'Arthur'];
export const FIRST_NAMES = [...FEMALE_NAMES, ...MALE_NAMES];
export const LAST_NAMES = ['Sato', 'Tanaka', 'Mori', 'Kobayashi', 'Hart', 'Lindqvist', 'Moreau', 'Rossi', 'Novak', 'Okafor', 'Silva', 'Weber', 'Park', 'Nguyen', 'Ito', 'Fujita', 'Blake', 'Marsh', 'Vance', 'Quinn'];

export const OCCASIONS = [
  { id: 'gala', text: 'a gala dinner', formal: 0.9, deco: 0.6, lux: 0.85, modest: 0.6 },
  { id: 'wedding', text: "my friend's wedding", formal: 0.8, deco: 0.6, lux: 0.7, modest: 0.7 },
  { id: 'interview', text: 'a job interview', formal: 0.8, deco: 0.15, lux: 0.5, modest: 0.85, mono: true },
  { id: 'date', text: 'a first date', formal: 0.5, deco: 0.45, lux: 0.5, modest: 0.45 },
  { id: 'beach', text: 'a beach trip', formal: 0.1, deco: 0.35, lux: 0.2, modest: 0.2, tags: ['breathable', 'summer'] },
  { id: 'concert', text: 'a rock concert', formal: 0.1, deco: 0.5, lux: 0.35, modest: 0.35, tags: ['edgy'] },
  { id: 'hike', text: 'a mountain hike', formal: 0, deco: 0.1, lux: 0.25, modest: 0.85, tags: ['sturdy', 'warm'] },
  { id: 'festival', text: 'the summer festival', formal: 0.2, deco: 0.75, lux: 0.35, modest: 0.5, colorful: true },
  { id: 'office', text: 'everyday office wear', formal: 0.65, deco: 0.15, lux: 0.4, modest: 0.85, mono: true },
  { id: 'lounging', text: 'lounging around at home', formal: 0, deco: 0.1, lux: 0.2, modest: 0.5, tags: ['soft'] },
  { id: 'winter', text: 'the coming winter', formal: 0.3, deco: 0.25, lux: 0.45, modest: 0.9, tags: ['warm'] },
  { id: 'stage', text: 'a stage performance', formal: 0.4, deco: 0.9, lux: 0.6, modest: 0.3, colorful: true },
  { id: 'club', text: 'a night out dancing', formal: 0.3, deco: 0.55, lux: 0.5, modest: 0.15 },
  { id: 'garden', text: 'a garden tea party', formal: 0.5, deco: 0.6, lux: 0.5, modest: 0.7, tags: ['cute'] },
  { id: 'funeral', text: 'a memorial service', formal: 0.85, deco: 0.05, lux: 0.5, modest: 0.95, mono: true, color: 'black' },
];

export const URGENCY = [
  { id: 'none', text: 'No rush at all.', hours: 8, mult: 0.9, w: 3 },
  { id: 'today', text: 'I need it by the end of the day.', hours: 5, mult: 1.0, w: 4 },
  { id: 'soon', text: 'Could you have it ready in about three hours?', hours: 3, mult: 1.25, w: 3 },
  { id: 'rush', text: "It's urgent — I need it within the next two hours!", hours: 2, mult: 1.6, w: 1.5 },
];
