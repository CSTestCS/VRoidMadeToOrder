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
  // more weaves and prints
  { id: 'cheesecloth', name: 'Cheesecloth', tex: 'proc:mesh', mode: 'tint', tileM: 0.04, quality: 0.08, price: 2, width: 0.9, rough: 0.95, sheen: 0.1, opacity: 0.75, dye: 1.0, pattern: 0.05, tags: ['breathable', 'summer', 'cheap', 'sheer'], colors: ['#f2ead6'] },
  { id: 'flannel', name: 'Cotton flannel', tex: 'polar_fleece', mode: 'tint', tileM: 0.1, quality: 0.3, price: 6, width: 1.1, rough: 1.0, sheen: 0.2, opacity: 1, dye: 0.9, pattern: 0, tags: ['warm', 'soft', 'casual'], colors: ['#d8d2c4', '#8a3a3a', '#3a4a6a', '#6a7a5a'] },
  { id: 'stripe', name: 'Striped cotton', tex: 'proc:stripe', mode: 'tint', tileM: 0.06, quality: 0.3, price: 6, width: 1.2, rough: 0.85, sheen: 0.2, opacity: 1, dye: 0.8, pattern: 0.5, tags: ['casual', 'summer'], colors: ['#1f3a6a', '#b8323a', '#2f6a4a', '#222222', '#e6a8b8'] },
  { id: 'seersucker', name: 'Seersucker', tex: 'proc:seersucker', mode: 'tint', tileM: 0.05, quality: 0.35, price: 7, width: 1.2, rough: 0.88, sheen: 0.15, opacity: 1, dye: 0.9, pattern: 0.4, tags: ['summer', 'breathable', 'casual'], colors: ['#6a9ad0', '#e0909a', '#9ac0a0', '#a8a8a8'] },
  { id: 'polka', name: 'Polka-dot cotton', tex: 'proc:polka', mode: 'tint', tileM: 0.08, quality: 0.3, price: 6, width: 1.1, rough: 0.85, sheen: 0.2, opacity: 1, dye: 0.7, pattern: 0.6, tags: ['cute', 'casual', 'summer'], colors: ['#c0283a', '#1f2a44', '#222222', '#f2a0b8', '#3a8a6a'] },
  { id: 'oxford', name: 'Oxford shirting', tex: 'stretch_poplin', mode: 'tint', tileM: 0.08, quality: 0.45, price: 9, width: 1.5, rough: 0.82, sheen: 0.25, opacity: 1, dye: 1.0, pattern: 0.05, tags: ['formal', 'casual', 'breathable'], colors: ['#ffffff', '#b8cde6', '#f0d8dc', '#e8e2d0'] },
  { id: 'chambray', name: 'Chambray', tex: 'proc:twill', mode: 'tint', tileM: 0.05, quality: 0.4, price: 9, width: 1.4, rough: 0.85, sheen: 0.2, opacity: 1, dye: 0.8, pattern: 0.1, tags: ['casual', 'summer', 'breathable'], colors: ['#8aa6c8', '#b8b8b8', '#c8a8a0'] },
  { id: 'twill', name: 'Cotton twill', tex: 'proc:twill', mode: 'tint', tileM: 0.07, quality: 0.45, price: 9, width: 1.5, rough: 0.82, sheen: 0.2, opacity: 1, dye: 0.9, pattern: 0.05, tags: ['sturdy', 'casual'], colors: ['#c8b48a', '#4a5a3a', '#1f2a44', '#2a2a2a', '#8a3a2a'] },
  { id: 'canvas', name: 'Duck canvas', tex: 'rough_linen', mode: 'tint', tileM: 0.12, quality: 0.35, price: 8, width: 1.5, rough: 0.95, sheen: 0.1, opacity: 1, dye: 0.8, pattern: 0.05, tags: ['sturdy', 'rustic'], colors: ['#d8cdb4', '#6a6a4a', '#3a3a3a', '#a0522d'] },
  { id: 'jersey', name: 'Cotton jersey', tex: 'proc:jersey', mode: 'tint', tileM: 0.04, quality: 0.35, price: 7, width: 1.6, rough: 0.9, sheen: 0.25, opacity: 1, dye: 1.0, pattern: 0, tags: ['casual', 'sporty', 'soft'], colors: ['#ffffff', '#222222', '#8a8a8a', '#c0283a', '#2a4a8a', '#f2c84a'] },
  { id: 'ribknit', name: 'Rib knit', tex: 'ribbed_corduroy', mode: 'tint', tileM: 0.06, quality: 0.4, price: 8, width: 1.4, rough: 0.9, sheen: 0.3, opacity: 1, dye: 1.0, pattern: 0.1, tags: ['casual', 'warm', 'sporty'], colors: ['#e8e2d6', '#2a2a2a', '#7a2a3a', '#3a5a4a'] },
  { id: 'mesh', name: 'Athletic mesh', tex: 'proc:mesh', mode: 'tint', tileM: 0.03, quality: 0.3, price: 6, width: 1.5, rough: 0.7, sheen: 0.3, opacity: 0.85, dye: 0.2, pattern: 0.1, tags: ['sporty', 'breathable', 'edgy'], colors: ['#ffffff', '#111111', '#d42a2a', '#1f5fd4', '#20a050'] },
  { id: 'crepe', name: 'Crêpe de chine', tex: 'proc:crepe', mode: 'tint', tileM: 0.05, quality: 0.7, price: 20, width: 1.4, rough: 0.55, sheen: 0.6, opacity: 1, dye: 1.0, pattern: 0, tags: ['formal', 'summer', 'luxury'], colors: ['#f4efe4', '#2b2b2b', '#5a6a8a', '#c87a8a', '#3a6a5a'] },
  { id: 'gabardine', name: 'Wool gabardine', tex: 'proc:twill', mode: 'tint', tileM: 0.04, quality: 0.7, price: 24, width: 1.5, rough: 0.7, sheen: 0.35, opacity: 1, dye: 0.8, pattern: 0.05, tags: ['formal', 'sturdy'], colors: ['#c8b48a', '#2a2a2a', '#3a3a4a', '#5a4a3a'] },
  { id: 'pinstripe', name: 'Pinstripe suiting', tex: 'proc:pinstripe', mode: 'tint', tileM: 0.08, quality: 0.75, price: 26, width: 1.5, rough: 0.8, sheen: 0.3, opacity: 1, dye: 0.6, pattern: 0.35, tags: ['formal', 'warm'], colors: ['#1f2333', '#2a2a2a', '#3a3a3a', '#2a3a2a'] },
  { id: 'tartan', name: 'Wool tartan', tex: 'proc:tartan', mode: 'tint', tileM: 0.18, quality: 0.6, price: 20, width: 1.4, rough: 0.92, sheen: 0.25, opacity: 1, dye: 0.6, pattern: 0.8, tags: ['warm', 'casual', 'rustic'], colors: ['#a8202e', '#1f4a32', '#1f2a5c', '#8a6a2a'] },
  { id: 'tweed', name: 'Donegal tweed', tex: 'proc:tweed', mode: 'tint', tileM: 0.08, quality: 0.65, price: 22, width: 1.5, rough: 0.98, sheen: 0.15, opacity: 1, dye: 0.7, pattern: 0.3, tags: ['warm', 'rustic', 'formal'], colors: ['#7a6a5a', '#5a6a5a', '#6a5a6a', '#8a7a5a'] },
  { id: 'cashmere', name: 'Cashmere', tex: 'wool_boucle', mode: 'tint', tileM: 0.06, quality: 0.95, price: 55, width: 1.3, rough: 0.98, sheen: 0.5, opacity: 1, dye: 0.9, pattern: 0, tags: ['luxury', 'warm', 'soft'], colors: ['#e8dcc8', '#b8a890', '#3a3a3a', '#8a2a3a', '#5a6a8a'] },
  { id: 'taffeta', name: 'Silk taffeta', tex: 'proc:satin', mode: 'tint', tileM: 0.06, quality: 0.8, price: 30, width: 1.2, rough: 0.38, sheen: 0.9, sheenRough: 0.28, opacity: 1, dye: 0.9, pattern: 0, tags: ['formal', 'luxury'], colors: ['#2a4a6a', '#6a1a3a', '#c8a03a', '#1a1a1a', '#e8c8c8'] },
  { id: 'dupioni', name: 'Raw silk dupioni', tex: 'proc:silk', mode: 'tint', tileM: 0.15, quality: 0.85, price: 36, width: 1.1, rough: 0.4, sheen: 0.85, sheenRough: 0.3, opacity: 1, dye: 1.0, pattern: 0.05, tags: ['luxury', 'formal', 'natural'], colors: ['#e8d8b0', '#8a2a2a', '#2a5a5a', '#5a3a6a'] },
  { id: 'brocade', name: 'Gold brocade', tex: 'quatrefoil_jacquard_fabric', mode: 'tint', tileM: 0.12, quality: 0.95, price: 48, width: 1.3, rough: 0.5, sheen: 0.9, sheenRough: 0.25, clearcoat: 0.15, opacity: 1, dye: 0.3, pattern: 0.85, tags: ['luxury', 'formal'], colors: ['#d4af37', '#c0c0c0', '#8a1a2a'] },
  { id: 'organza', name: 'Organza (sheer)', tex: 'proc:organza', mode: 'tint', tileM: 0.04, quality: 0.6, price: 12, width: 1.5, rough: 0.35, sheen: 0.8, sheenRough: 0.2, opacity: 0.35, dye: 0.6, pattern: 0, tags: ['sheer', 'formal', 'cute'], colors: ['#ffffff', '#f2d0d8', '#d0e6f0', '#e8d8a0', '#1a1a1a'] },
  { id: 'tulle', name: 'Tulle net', tex: 'proc:tulle', mode: 'tint', tileM: 0.02, quality: 0.45, price: 8, width: 1.5, rough: 0.6, sheen: 0.4, opacity: 0.6, cutout: true, dye: 0.4, pattern: 0.2, tags: ['sheer', 'cute', 'formal'], colors: ['#ffffff', '#f4b6c2', '#111111', '#bfe3e8', '#e9d8a6'] },
  { id: 'pleather', name: 'Faux leather', tex: 'fabric_leather_02', mode: 'tint', tileM: 0.2, quality: 0.35, price: 12, width: 1.4, rough: 0.45, sheen: 0.1, clearcoat: 0.4, opacity: 1, dye: 0.05, pattern: 0, tags: ['edgy', 'sturdy'], colors: ['#111111', '#7a1f25', '#3a2a20', '#f2f2f2'] },
];
export const fabricById = id => FABRICS.find(f => f.id === id);

export const THREADS = [
  { id: 'cotton', name: 'Cotton thread', quality: 0.3, price: 2, len: 100, rough: 0.85, metal: 0, dye: 1.0, colors: ['#f4f1ea', '#111111', '#7a2a2a', '#2a3f6b', '#3f6b3a', '#c89b3c', '#8a8a8a', '#e8a0b0'] },
  { id: 'poly', name: 'Polyester thread', quality: 0.35, price: 2.5, len: 150, rough: 0.6, metal: 0, dye: 0.25, colors: ['#ffffff', '#000000', '#d42a2a', '#1f5fd4', '#ffd400', '#20a050', '#ff7ab6', '#7a3fc9'] },
  { id: 'linen', name: 'Linen thread', quality: 0.45, price: 3.5, len: 80, rough: 0.9, metal: 0, dye: 0.9, colors: ['#e8dcc0', '#6a5a3a', '#2a2a2a', '#5a6a8a'] },
  { id: 'nylon', name: 'Nylon thread', quality: 0.3, price: 2, len: 200, rough: 0.5, metal: 0, dye: 0.3, colors: ['#ffffff', '#111111', '#c0c0c0', '#2a4a8a'] },
  { id: 'perle', name: 'Cotton perle', quality: 0.5, price: 4, len: 60, rough: 0.6, metal: 0, dye: 1.0, colors: ['#ffffff', '#c0283a', '#2a4a8a', '#2a7a4a', '#f2c84a', '#8a3a8a', '#f2a0b8', '#e07a2a'] },
  { id: 'rayon', name: 'Rayon embroidery thread', quality: 0.6, price: 5, len: 80, rough: 0.35, metal: 0, dye: 0.6, colors: ['#fff8ee', '#d42a4a', '#1a4ab0', '#1a8a5a', '#f0b020', '#9a2ab0', '#ff8ac0', '#30c0c0'] },
  { id: 'wool', name: 'Crewel wool', quality: 0.55, price: 4.5, len: 40, rough: 0.98, metal: 0, dye: 1.0, colors: ['#f2ead6', '#7a2a2a', '#3a5a3a', '#2a3a6a', '#c89b3c', '#5a3a5a'] },
  { id: 'silk', name: 'Silk floss', quality: 0.85, price: 9, len: 60, rough: 0.3, metal: 0, dye: 1.0, colors: ['#fff8ee', '#b8102e', '#0f2e7a', '#0f6a4a', '#e9b23c', '#5a1a6a', '#f2b6c8'] },
  { id: 'metallic', name: 'Metallic thread', quality: 0.9, price: 12, len: 40, rough: 0.25, metal: 1, dye: 0.0, colors: ['#d4af37', '#c0c0c0', '#b87333', '#e8c8d8'] },
  { id: 'gimp', name: 'Gold gimp', quality: 0.95, price: 18, len: 25, rough: 0.2, metal: 1, dye: 0.0, colors: ['#e0b840', '#d8d8d8'] },
];
export const threadById = id => THREADS.find(t => t.id === id);

// absorb: per-unit absorbance in R,G,B (Beer–Lambert); colour of a unit concentration ≈ exp(-absorb)
// effect: brighten (mordant, power = strength) · sadden (darkens and greys) · dilute (paler) ·
//         acid / alkali (shift pH-sensitive dyes) · fix (makes the dye wash-fast)
// absorbAcid / absorbBase: what a pH-sensitive dye turns into with vinegar or washing soda in the pot
export const INGREDIENTS = [
  // yellows & oranges
  { id: 'onion', name: 'Onion skins', kind: 'herb', price: 1, absorb: [0.15, 0.55, 1.25], icon: '#c87a2a' },
  { id: 'chamomile', name: 'Chamomile', kind: 'herb', price: 1.5, absorb: [0.02, 0.12, 0.8], icon: '#efe07a' },
  { id: 'weld', name: 'Weld', kind: 'herb', price: 2, absorb: [0.05, 0.15, 1.4], icon: '#d8c43a' },
  { id: 'rhubarb', name: 'Rhubarb root', kind: 'herb', price: 2, absorb: [0.05, 0.25, 1.1], icon: '#d9b04a' },
  { id: 'marigold', name: 'Marigold petals', kind: 'herb', price: 2, absorb: [0.05, 0.35, 1.5], icon: '#f2a51a' },
  { id: 'turmeric', name: 'Turmeric', kind: 'herb', price: 2, absorb: [0.02, 0.3, 1.9], icon: '#f0b020' },
  { id: 'osage', name: 'Osage orange', kind: 'herb', price: 3, absorb: [0.05, 0.2, 1.6], icon: '#e5c21e' },
  { id: 'saffron', name: 'Saffron', kind: 'herb', price: 12, absorb: [0.0, 0.45, 1.7], icon: '#f08a10' },
  { id: 'annatto', name: 'Annatto seeds', kind: 'herb', price: 3, absorb: [0.05, 0.7, 1.6], icon: '#e0571a' },
  { id: 'henna', name: 'Henna', kind: 'herb', price: 3, absorb: [0.3, 0.8, 1.3], icon: '#b4592a' },
  { id: 'pomegranate', name: 'Pomegranate rind', kind: 'herb', price: 2.5, absorb: [0.15, 0.3, 0.9], icon: '#b8a04a' },
  // reds & pinks
  { id: 'madder', name: 'Madder root', kind: 'herb', price: 4, absorb: [0.12, 1.3, 1.2], icon: '#b8322e' },
  { id: 'brazilwood', name: 'Brazilwood', kind: 'herb', price: 5, absorb: [0.15, 1.4, 0.9], icon: '#a5202e' },
  { id: 'safflower', name: 'Safflower', kind: 'herb', price: 4, absorb: [0.1, 1.0, 0.6], icon: '#e0607a' },
  { id: 'cochineal', name: 'Cochineal', kind: 'herb', price: 9, absorb: [0.2, 1.8, 0.7], icon: '#c4184e', absorbAcid: [0.05, 1.7, 1.2], absorbBase: [0.7, 1.7, 0.35] },
  { id: 'avocado', name: 'Avocado pits', kind: 'herb', price: 1.5, absorb: [0.2, 0.5, 0.55], icon: '#d49a8a' },
  { id: 'beetroot', name: 'Beetroot', kind: 'herb', price: 1, absorb: [0.3, 1.2, 0.7], icon: '#a8245a' },
  // purples & blues
  { id: 'hibiscus', name: 'Hibiscus', kind: 'herb', price: 3, absorb: [0.5, 1.4, 0.6], icon: '#a8206a', absorbAcid: [0.1, 1.4, 0.8], absorbBase: [1.0, 0.9, 0.6] },
  { id: 'cabbage', name: 'Red cabbage', kind: 'herb', price: 1, absorb: [0.9, 1.1, 0.4], icon: '#6a3a8a', absorbAcid: [0.2, 1.2, 0.6], absorbBase: [0.9, 0.3, 0.8] },
  { id: 'elderberry', name: 'Elderberries', kind: 'herb', price: 2.5, absorb: [0.9, 1.3, 0.6], icon: '#4a2a5a', absorbAcid: [0.4, 1.4, 0.8], absorbBase: [1.1, 0.8, 0.7] },
  { id: 'blueberry', name: 'Blueberries', kind: 'herb', price: 3, absorb: [1.0, 1.0, 0.4], icon: '#3a3a7a', absorbAcid: [0.5, 1.3, 0.7], absorbBase: [1.1, 0.6, 0.6] },
  { id: 'blackbean', name: 'Black beans', kind: 'herb', price: 1.5, absorb: [0.8, 0.7, 0.5], icon: '#3a4058', absorbAcid: [0.5, 0.8, 0.6], absorbBase: [0.9, 0.55, 0.6] },
  { id: 'logwood', name: 'Logwood', kind: 'herb', price: 6, absorb: [0.9, 1.5, 0.5], icon: '#5a2a6a', absorbAcid: [0.5, 1.2, 1.0], absorbBase: [1.3, 1.3, 0.6] },
  { id: 'orchil', name: 'Orchil lichen', kind: 'herb', price: 7, absorb: [0.4, 1.3, 0.3], icon: '#9a2a8a', absorbAcid: [0.2, 1.3, 0.6], absorbBase: [0.7, 1.2, 0.2] },
  { id: 'woad', name: 'Woad', kind: 'herb', price: 4, absorb: [1.0, 0.45, 0.15], icon: '#3e6aa8' },
  { id: 'indigo', name: 'Indigo', kind: 'herb', price: 8, absorb: [1.9, 1.1, 0.25], icon: '#1f2f7a' },
  // greens & browns
  { id: 'nettle', name: 'Nettle', kind: 'herb', price: 2, absorb: [0.7, 0.25, 0.9], icon: '#5f8a3a' },
  { id: 'spinach', name: 'Spinach', kind: 'herb', price: 1, absorb: [0.6, 0.15, 0.7], icon: '#3a7a2a' },
  { id: 'tea', name: 'Black tea', kind: 'herb', price: 1, absorb: [0.25, 0.45, 0.75], icon: '#9a6a3a' },
  { id: 'coffee', name: 'Coffee grounds', kind: 'herb', price: 1.5, absorb: [0.6, 0.8, 1.0], icon: '#4a3020' },
  { id: 'walnut', name: 'Walnut hulls', kind: 'herb', price: 1.5, absorb: [0.75, 0.95, 1.15], icon: '#5a3a22' },
  { id: 'sumac', name: 'Sumac leaves', kind: 'herb', price: 2, absorb: [0.4, 0.45, 0.55], icon: '#8a7a6a' },
  { id: 'tannin', name: 'Oak galls (tannin)', kind: 'herb', price: 3, absorb: [0.3, 0.32, 0.36], icon: '#8a7a5a' },
  // mineral pigments
  { id: 'ochre', name: 'Yellow ochre', kind: 'mineral', price: 3, absorb: [0.15, 0.4, 0.95], icon: '#c8902e' },
  { id: 'sienna', name: 'Burnt sienna', kind: 'mineral', price: 3, absorb: [0.25, 0.7, 1.05], icon: '#a0522d' },
  { id: 'umber', name: 'Raw umber', kind: 'mineral', price: 3, absorb: [0.6, 0.75, 0.95], icon: '#6a5030' },
  { id: 'cinnabar', name: 'Cinnabar', kind: 'mineral', price: 14, absorb: [0.05, 1.4, 1.3], icon: '#d8341e' },
  { id: 'copper', name: 'Copper (verdigris)', kind: 'mineral', price: 5, absorb: [0.9, 0.2, 0.55], icon: '#3aa88a' },
  { id: 'malachite', name: 'Malachite', kind: 'mineral', price: 12, absorb: [1.0, 0.2, 0.8], icon: '#1f8a5a' },
  { id: 'lapis', name: 'Lapis lazuli', kind: 'mineral', price: 18, absorb: [1.6, 1.0, 0.05], icon: '#1f4fb0' },
  { id: 'prussian', name: 'Prussian blue', kind: 'mineral', price: 8, absorb: [1.6, 0.9, 0.2], icon: '#1a3a6a' },
  { id: 'lampblack', name: 'Lamp black', kind: 'mineral', price: 2, absorb: [1.2, 1.2, 1.2], icon: '#1a1a1a' },
  // mordants & modifiers
  { id: 'alum', name: 'Alum', kind: 'mineral', price: 2, absorb: [0, 0, 0], effect: 'brighten', power: 1, icon: '#e8e8f0' },
  { id: 'tin', name: 'Tin (stannous)', kind: 'mineral', price: 5, absorb: [0, 0, 0], effect: 'brighten', power: 1.8, icon: '#d0d4dc' },
  { id: 'tartar', name: 'Cream of tartar', kind: 'mineral', price: 1.5, absorb: [0, 0, 0], effect: 'brighten', power: 0.5, icon: '#f4f0e6' },
  { id: 'salt', name: 'Salt', kind: 'mineral', price: 0.5, absorb: [0, 0, 0], effect: 'fix', icon: '#f6f6f6' },
  { id: 'iron', name: 'Iron (ferrous sulfate)', kind: 'mineral', price: 2.5, absorb: [0.45, 0.42, 0.38], effect: 'sadden', power: 1, icon: '#4a4a48' },
  { id: 'rust', name: 'Rust water', kind: 'mineral', price: 1, absorb: [0.2, 0.3, 0.35], effect: 'sadden', power: 0.5, icon: '#8a4a2a' },
  { id: 'vinegar', name: 'Vinegar', kind: 'mineral', price: 0.5, absorb: [0, 0, 0], effect: 'acid', icon: '#f0e8c8' },
  { id: 'soda', name: 'Washing soda', kind: 'mineral', price: 1, absorb: [0, 0, 0], effect: 'alkali', icon: '#e6eef2' },
  { id: 'chalk', name: 'Chalk', kind: 'mineral', price: 1, absorb: [0, 0, 0], effect: 'dilute', icon: '#f4f2ea' },
];
export const ingredientById = id => INGREDIENTS.find(i => i.id === id);

export const RIBBONS = [
  { id: 'tape', name: 'Cotton tape', style: 'plain', quality: 0.2, price: 0.5, deco: 0.15, colors: ['#f4efe4', '#222222'] },
  { id: 'bias', name: 'Bias binding', style: 'plain', quality: 0.3, price: 0.8, deco: 0.2, colors: ['#ffffff', '#111111', '#c0283a', '#2a4a8a', '#f2c84a', '#3a8a5a'] },
  { id: 'twilltape', name: 'Twill tape', style: 'rib', quality: 0.3, price: 0.8, deco: 0.2, colors: ['#e8dcc0', '#2a2a2a', '#3a4a6a'] },
  { id: 'grosgrain', name: 'Grosgrain ribbon', style: 'rib', quality: 0.4, price: 1.2, deco: 0.3, colors: ['#b8243c', '#1b3a6b', '#111111', '#f4efe4', '#2f6b55'] },
  { id: 'rickrack', name: 'Ric-rac', style: 'braid', quality: 0.35, price: 1, deco: 0.5, colors: ['#ffffff', '#c0283a', '#f2c84a', '#3a8aca', '#f2a0b8'] },
  { id: 'satin', name: 'Satin ribbon', style: 'satin', quality: 0.55, price: 1.8, deco: 0.4, colors: ['#ffffff', '#c8102e', '#f4b6c2', '#4b6cb7', '#111111', '#d6a33a'] },
  { id: 'organza', name: 'Organza ribbon', style: 'satin', quality: 0.5, price: 1.5, deco: 0.45, colors: ['#ffffff', '#f4d0dc', '#d0e0f0', '#e8d8a0'] },
  { id: 'piping', name: 'Cord piping', style: 'rib', quality: 0.5, price: 1.6, deco: 0.35, colors: ['#ffffff', '#111111', '#7a1f25', '#1f2a44', '#c8a03a'] },
  { id: 'velvet', name: 'Velvet ribbon', style: 'velvet', quality: 0.75, price: 3, deco: 0.45, colors: ['#5a1a2e', '#111111', '#1d2a5c', '#1f4a32'] },
  { id: 'picot', name: 'Picot-edge ribbon', style: 'lace', quality: 0.6, price: 2.2, deco: 0.55, colors: ['#ffffff', '#f4b6c2', '#bfe3e8'] },
  { id: 'lacetrim', name: 'Lace trim', style: 'lace', quality: 0.7, price: 3.5, deco: 0.7, colors: ['#ffffff', '#f2e6d0', '#111111'] },
  { id: 'jacquard', name: 'Jacquard ribbon', style: 'braid', quality: 0.75, price: 4, deco: 0.75, colors: ['#a8202e', '#1f4a32', '#1f2a5c', '#d4af37'] },
  { id: 'sequin', name: 'Sequin trim', style: 'braid', quality: 0.7, price: 5, deco: 0.9, colors: ['#d4af37', '#c0c0c0', '#111111', '#c0283a', '#e8c8d8'] },
  { id: 'braid', name: 'Gold braid', style: 'braid', quality: 0.9, price: 6, deco: 0.8, colors: ['#d4af37', '#c0c0c0'] },
];
export const ribbonById = id => RIBBONS.find(r => r.id === id);

export const BUTTONS = [
  { id: 'plastic', name: 'Plastic buttons', quality: 0.15, price: 1, pack: 8, mat: 'plastic', colors: ['#f4f1ea', '#111111', '#7a2a2a', '#2a3f6b'] },
  { id: 'bright', name: 'Bright plastic buttons', quality: 0.2, price: 1.2, pack: 8, mat: 'plastic', colors: ['#d42a2a', '#f2c84a', '#2a8a4a', '#3a8aca', '#f2a0b8', '#8a3ab0'] },
  { id: 'wood', name: 'Wooden buttons', quality: 0.35, price: 2, pack: 6, mat: 'wood', colors: ['#8a5a32', '#c8a070'] },
  { id: 'coconut', name: 'Coconut shell buttons', quality: 0.4, price: 2.5, pack: 6, mat: 'wood', colors: ['#5a3a22'] },
  { id: 'glass', name: 'Glass buttons', quality: 0.6, price: 4, pack: 6, mat: 'pearl', colors: ['#bfe3e8', '#f4b6c2', '#e8e8e8', '#2a2a2a'] },
  { id: 'horn', name: 'Horn buttons', quality: 0.6, price: 4, pack: 6, mat: 'horn', colors: ['#3a2a20', '#8a6a4a'] },
  { id: 'enamel', name: 'Enamel buttons', quality: 0.7, price: 5, pack: 6, mat: 'plastic', colors: ['#c0283a', '#1f2a5c', '#f4efe4', '#1f4a32'] },
  { id: 'brass', name: 'Brass buttons', quality: 0.75, price: 6, pack: 6, mat: 'metal', colors: ['#c9a24a'] },
  { id: 'silver', name: 'Silver buttons', quality: 0.8, price: 7, pack: 6, mat: 'metal', colors: ['#c8c8d0'] },
  { id: 'pearl', name: 'Mother-of-pearl', quality: 0.85, price: 8, pack: 6, mat: 'pearl', colors: ['#f2eee8'] },
  { id: 'jet', name: 'Jet buttons', quality: 0.9, price: 10, pack: 6, mat: 'horn', colors: ['#0a0a0a'] },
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

// first names are grouped by origin, so the surname can usually match where the name is from
const NAMES = {
  jp: {
    female: ['Aiko', 'Hana', 'Mika', 'Yui', 'Rin', 'Emi', 'Noa', 'Mei', 'Saki', 'Yuna', 'Keiko', 'Sakura', 'Haruka', 'Aoi', 'Misaki', 'Nanami', 'Ayaka', 'Kaori', 'Yuki', 'Hinata', 'Akane', 'Asuka', 'Chihiro', 'Eri', 'Fumika', 'Hikari', 'Honoka', 'Kana', 'Kanon', 'Kokoro', 'Mai', 'Mao', 'Megumi', 'Miho', 'Minami', 'Mio', 'Miyu', 'Momoka', 'Nao', 'Natsuki', 'Rena', 'Riko', 'Risa', 'Sae', 'Sayaka', 'Shiori', 'Tomoko', 'Yoko', 'Yumi', 'Yuriko', 'Ami', 'Chika', 'Erika', 'Haruna', 'Izumi', 'Kaede', 'Kasumi', 'Maki', 'Nozomi', 'Reiko', 'Sachiko', 'Satsuki', 'Tsubasa', 'Wakana', 'Yuzuki', 'Airi', 'Ayane', 'Hitomi', 'Junko', 'Michiko', 'Naomi', 'Rumi', 'Shizuka', 'Tamaki', 'Umeko'],
    male: ['Kaito', 'Ren', 'Haru', 'Riku', 'Akira', 'Tomo', 'Hiroshi', 'Kenji', 'Daichi', 'Takumi', 'Shota', 'Yuto', 'Sota', 'Daiki', 'Kazuki', 'Haruto', 'Minato', 'Yamato', 'Sora', 'Itsuki', 'Asahi', 'Hayato', 'Hiroki', 'Kenta', 'Koji', 'Kota', 'Makoto', 'Masaki', 'Naoki', 'Ryo', 'Ryota', 'Satoshi', 'Shin', 'Shun', 'Takeshi', 'Taro', 'Tatsuya', 'Tetsuya', 'Yuki', 'Yusuke', 'Yuya', 'Atsushi', 'Daisuke', 'Eiji', 'Goro', 'Hideo', 'Ichiro', 'Jun', 'Kazuya', 'Keisuke', 'Kosuke', 'Manabu', 'Noboru', 'Osamu', 'Ryusei', 'Shinji', 'Shohei', 'Sho', 'Tadashi', 'Tsubasa', 'Yoshiki', 'Yuma', 'Kiyoshi', 'Masato', 'Rintaro'],
    last: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Kato', 'Yoshida', 'Yamada', 'Sasaki', 'Yamaguchi', 'Matsumoto', 'Inoue', 'Kimura', 'Hayashi', 'Shimizu', 'Yamazaki', 'Mori', 'Abe', 'Ikeda', 'Hashimoto', 'Yamashita', 'Ishikawa', 'Nakajima', 'Maeda', 'Fujita', 'Ogawa', 'Goto', 'Okada', 'Hasegawa', 'Murakami', 'Kondo', 'Ishii', 'Saito', 'Sakamoto', 'Endo', 'Aoki', 'Fujii', 'Nishimura', 'Fukuda', 'Ota', 'Miura', 'Okamoto', 'Matsuda', 'Nakagawa', 'Nakano', 'Harada', 'Ono', 'Tamura', 'Takeuchi', 'Kaneko', 'Wada', 'Nakayama', 'Ishida', 'Ueda', 'Morita', 'Hara', 'Shibata', 'Sakai', 'Kudo', 'Yokoyama', 'Miyazaki', 'Miyamoto', 'Uchida', 'Takagi', 'Ando', 'Taniguchi', 'Ohno', 'Maruyama', 'Imai', 'Takada', 'Fujiwara', 'Hirano', 'Kubo', 'Matsui', 'Chiba', 'Iwasaki', 'Sakurai', 'Kinoshita', 'Nomura', 'Matsuo', 'Kikuchi', 'Sugiyama', 'Arai', 'Kubota', 'Hirata', 'Kumagai', 'Honda', 'Kawaguchi'],
  },
  us: {
    female: ['Emily', 'Madison', 'Ashley', 'Jessica', 'Brittany', 'Hailey', 'Taylor', 'Sarah', 'Hannah', 'Abigail', 'Olivia', 'Emma', 'Ava', 'Isabella', 'Mia', 'Harper', 'Evelyn', 'Avery', 'Ella', 'Scarlett', 'Grace', 'Lily', 'Addison', 'Aubrey', 'Brooklyn', 'Savannah', 'Riley', 'Kayla', 'Megan', 'Lauren', 'Amanda', 'Stephanie', 'Jennifer', 'Nicole', 'Samantha', 'Rachel', 'Kimberly', 'Heather', 'Amber', 'Danielle', 'Tiffany', 'Crystal', 'Kelsey', 'Courtney', 'Mackenzie', 'Morgan', 'Paige', 'Sydney', 'Destiny', 'Jasmine', 'Alexis', 'Kaylee', 'Peyton', 'Natalie', 'Allison', 'Victoria', 'Brianna', 'Haley', 'Katie', 'Becky', 'Shelby', 'Dakota', 'Cheyenne', 'Jenna', 'Erin', 'Molly', 'Caroline', 'Claire', 'Audrey', 'Stella', 'Nora', 'Hazel', 'Violet', 'Aurora', 'Penelope', 'Layla', 'Zoey', 'Kennedy', 'Lindsey', 'Tara'],
    male: ['Jacob', 'Tyler', 'Brandon', 'Austin', 'Cody', 'Jake', 'Logan', 'Michael', 'Matthew', 'Joshua', 'Christopher', 'Andrew', 'Daniel', 'Ryan', 'Justin', 'Kyle', 'Zachary', 'Dylan', 'Hunter', 'Caleb', 'Connor', 'Mason', 'Noah', 'Liam', 'Jackson', 'Aiden', 'Carter', 'Wyatt', 'Grayson', 'Owen', 'Lucas', 'Elijah', 'James', 'Benjamin', 'William', 'Henry', 'Jack', 'Levi', 'Gavin', 'Chase', 'Cole', 'Bryce', 'Trevor', 'Travis', 'Derek', 'Garrett', 'Shane', 'Dustin', 'Chad', 'Brett', 'Jared', 'Jeremy', 'Corey', 'Blake', 'Colton', 'Brady', 'Tucker', 'Bryson', 'Easton', 'Jaxon', 'Landon', 'Parker', 'Cooper', 'Nolan', 'Eric', 'Kevin', 'Jason', 'Brian', 'Scott', 'Greg', 'Troy', 'Wade', 'Dalton', 'Hank', 'Beau', 'Marcus', 'DeShawn', 'Malik', 'Terrell', 'Andre'],
    last: ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Miller', 'Davis', 'Wilson', 'Anderson', 'Taylor', 'Thomas', 'Moore', 'Jackson', 'White', 'Harris', 'Martin', 'Thompson', 'Clark', 'Lewis', 'Robinson', 'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Hill', 'Green', 'Adams', 'Baker', 'Nelson', 'Carter', 'Mitchell', 'Roberts', 'Turner', 'Phillips', 'Campbell', 'Parker', 'Evans', 'Edwards', 'Collins', 'Stewart', 'Morris', 'Murphy', 'Cook', 'Rogers', 'Morgan', 'Peterson', 'Cooper', 'Reed', 'Bailey', 'Bell', 'Howard', 'Ward', 'Cox', 'Richardson', 'Wood', 'Watson', 'Brooks', 'Bennett', 'Gray', 'James', 'Hughes', 'Price', 'Sanders', 'Myers', 'Long', 'Ross', 'Foster', 'Powell', 'Jenkins', 'Perry', 'Russell', 'Sullivan', 'Fisher', 'Henderson', 'Coleman', 'Simmons', 'Patterson', 'Jordan', 'Reynolds', 'Hamilton', 'Graham', 'Wallace', 'Cole', 'West', 'Hayes', 'Bryant', 'Griffin', 'Ellis', 'Stevens', 'Tucker', 'Porter', 'Hunter', 'Hicks', 'Crawford', 'Boyd', 'Mason', 'Warren', 'Dixon', 'Burns', 'Gordon', 'Shaw', 'Holmes', 'Rice', 'Hunt', 'Black', 'Palmer', 'Wagner', 'Fox', 'McCoy', 'Hart', 'Blake', 'Quinn', 'Vance', 'Marsh'],
  },
  world: {
    female: ['Lena', 'Clara', 'Iris', 'Mila', 'Ivy', 'June', 'Rosa', 'Nina', 'Ada', 'Lucia', 'Kira', 'Wren', 'Ola', 'Pia', 'Dara', 'Sophie', 'Elena', 'Maya', 'Chloe', 'Anya', 'Freya', 'Nadia', 'Amara', 'Greta', 'Ingrid', 'Camille', 'Giulia', 'Sofia', 'Valentina', 'Ji-woo', 'Min-seo', 'Linh', 'Priya', 'Zara', 'Leila', 'Astrid', 'Mariana', 'Chiara', 'Yasmin', 'Ines'],
    male: ['Theo', 'Felix', 'Eli', 'Marco', 'Lukas', 'Oscar', 'Jonas', 'Mateo', 'Hugo', 'Aaron', 'Victor', 'Ivan', 'Samuel', 'Kofi', 'Tariq', 'Sven', 'Diego', 'Yusuf', 'Ethan', 'Leon', 'Arthur', 'Matteo', 'Luca', 'Emil', 'Rafael', 'Min-jun', 'Ji-ho', 'Minh', 'Arjun', 'Omar', 'Nikolai', 'Bastien', 'Joaquin', 'Anders', 'Kwame'],
    last: ['Lindqvist', 'Moreau', 'Rossi', 'Novak', 'Okafor', 'Silva', 'Weber', 'Park', 'Nguyen', 'Kim', 'Lee', 'Garcia', 'Martinez', 'Lopez', 'Hernandez', 'Muller', 'Schmidt', 'Dubois', 'Bianchi', 'Kowalski', 'Andersen', 'Petrov', 'Costa', 'Mensah', 'Patel', 'Singh', 'Haddad', 'Fischer', 'Jansen', 'Tran', 'Choi', 'Romano'],
  },
};
// how often each origin turns up: mostly US and Japanese customers
const ORIGIN_WEIGHT = { jp: 0.4, us: 0.4, world: 0.2 };
export const FEMALE_NAMES = Object.values(NAMES).flatMap(n => n.female);
export const MALE_NAMES = Object.values(NAMES).flatMap(n => n.male);
export const FIRST_NAMES = [...FEMALE_NAMES, ...MALE_NAMES];
export const LAST_NAMES = Object.values(NAMES).flatMap(n => n.last);

// a full name; the surname usually (85%) comes from the same origin as the first name
export function randomName(gender, rnd = Math.random) {
  const pickOf = a => a[Math.floor(rnd() * a.length)];
  let x = rnd() * 1, origin = 'world';
  for (const [k, w] of Object.entries(ORIGIN_WEIGHT)) { if (x < w) { origin = k; break; } x -= w; }
  const first = pickOf(NAMES[origin][gender === 'male' ? 'male' : 'female']);
  const lastOrigin = rnd() < 0.85 ? origin : pickOf(Object.keys(NAMES));
  return `${first} ${pickOf(NAMES[lastOrigin].last)}`;
}

export const OCCASIONS = [
  { id: 'gala', event: true, text: 'a gala dinner', formal: 0.9, deco: 0.6, lux: 0.85, modest: 0.6 },
  { id: 'wedding', event: true, text: "my friend's wedding", formal: 0.8, deco: 0.6, lux: 0.7, modest: 0.7 },
  { id: 'interview', event: true, text: 'a job interview', formal: 0.8, deco: 0.15, lux: 0.5, modest: 0.85, mono: true },
  { id: 'date', event: true, text: 'a first date', formal: 0.5, deco: 0.45, lux: 0.5, modest: 0.45 },
  { id: 'beach', text: 'a beach trip', formal: 0.1, deco: 0.35, lux: 0.2, modest: 0.2, tags: ['breathable', 'summer'] },
  { id: 'concert', event: true, text: 'a rock concert', formal: 0.1, deco: 0.5, lux: 0.35, modest: 0.35, tags: ['edgy'] },
  { id: 'hike', text: 'a mountain hike', formal: 0, deco: 0.1, lux: 0.25, modest: 0.85, tags: ['sturdy', 'warm'] },
  { id: 'festival', event: true, text: 'the summer festival', formal: 0.2, deco: 0.75, lux: 0.35, modest: 0.5, colorful: true },
  { id: 'office', text: 'everyday office wear', formal: 0.65, deco: 0.15, lux: 0.4, modest: 0.85, mono: true },
  { id: 'lounging', text: 'lounging around at home', formal: 0, deco: 0.1, lux: 0.2, modest: 0.5, tags: ['soft'] },
  { id: 'winter', text: 'the coming winter', formal: 0.3, deco: 0.25, lux: 0.45, modest: 0.9, tags: ['warm'] },
  { id: 'stage', event: true, text: 'a stage performance', formal: 0.4, deco: 0.9, lux: 0.6, modest: 0.3, colorful: true },
  { id: 'club', event: true, text: 'a night out dancing', formal: 0.3, deco: 0.55, lux: 0.5, modest: 0.15 },
  { id: 'garden', event: true, text: 'a garden tea party', formal: 0.5, deco: 0.6, lux: 0.5, modest: 0.7, tags: ['cute'] },
  { id: 'funeral', event: true, text: 'a memorial service', formal: 0.85, deco: 0.05, lux: 0.5, modest: 0.95, mono: true, color: 'black' },
];

export const URGENCY = [
  { id: 'none', text: 'No rush at all — tomorrow is fine.', hours: 30, mult: 0.9, w: 3 },
  { id: 'today', text: 'I need it by the end of the day.', hours: 9, mult: 1.0, w: 4 },
  { id: 'soon', text: 'Could you have it ready in about six hours?', hours: 6, mult: 1.2, w: 3 },
  { id: 'rush', text: "It's urgent — I need it within four hours!", hours: 4, mult: 1.5, w: 1.5 },
];

// why the customer came in; each shapes the request's targets, urgency, pay and wording
export const SCENARIOS = [
  { id: 'event', w: 5 },     // going to something and needs an outfit for it
  { id: 'missing', w: 2 },   // lost / ruined a piece of clothing and needs a replacement fast
  { id: 'bored', w: 2 },     // tired of their wardrobe, wants something unique
  { id: 'newjob', w: 2 },    // starting a new job
  { id: 'soiled', w: 0.8 },  // had an accident and needs new underwear
];

// new jobs: the look the workplace calls for (same fields as an occasion)
export const JOBS = [
  { text: 'a receptionist at a law firm', formal: 0.8, deco: 0.15, lux: 0.55, modest: 0.85, mono: true },
  { text: 'a bank teller', formal: 0.75, deco: 0.1, lux: 0.5, modest: 0.85, mono: true },
  { text: 'a junior accountant', formal: 0.7, deco: 0.1, lux: 0.45, modest: 0.85, mono: true },
  { text: 'a hotel concierge', formal: 0.85, deco: 0.25, lux: 0.7, modest: 0.85, mono: true },
  { text: 'a sales associate at a boutique', formal: 0.55, deco: 0.5, lux: 0.6, modest: 0.6 },
  { text: 'a barista', formal: 0.15, deco: 0.25, lux: 0.25, modest: 0.65, tags: ['casual'] },
  { text: 'a waiter at a fancy restaurant', formal: 0.8, deco: 0.15, lux: 0.55, modest: 0.85, mono: true, color: 'black' },
  { text: 'a kindergarten teacher', formal: 0.3, deco: 0.4, lux: 0.25, modest: 0.85, colorful: true, tags: ['cute'] },
  { text: 'a gallery curator', formal: 0.6, deco: 0.55, lux: 0.7, modest: 0.7 },
  { text: 'a fitness instructor', formal: 0, deco: 0.3, lux: 0.3, modest: 0.35, tags: ['sporty', 'breathable'] },
  { text: 'a landscape gardener', formal: 0, deco: 0.05, lux: 0.2, modest: 0.8, tags: ['sturdy'] },
  { text: 'a radio DJ', formal: 0.2, deco: 0.6, lux: 0.4, modest: 0.5, tags: ['edgy'] },
  { text: 'a news anchor', formal: 0.85, deco: 0.25, lux: 0.7, modest: 0.8 },
  { text: 'a bartender at a jazz club', formal: 0.55, deco: 0.35, lux: 0.5, modest: 0.6, color: 'black' },
  { text: 'a tour guide', formal: 0.2, deco: 0.2, lux: 0.3, modest: 0.75, tags: ['breathable'] },
  { text: 'a stage magician’s assistant', formal: 0.4, deco: 0.85, lux: 0.6, modest: 0.3, colorful: true },
  { text: 'a software engineer at a startup', formal: 0.2, deco: 0.15, lux: 0.35, modest: 0.7, tags: ['soft'] },
  { text: 'an idol trainee', formal: 0.3, deco: 0.85, lux: 0.5, modest: 0.4, colorful: true, tags: ['cute'] },
];

// what went wrong with the piece that's missing ({n} is the garment, e.g. "trousers")
export const MISHAPS = {
  top: ['The airline lost my suitcase with every {n} I own in it', 'My dog chewed my only good {n} to shreds', 'I spilled red wine all down my {n}', 'My {n} got caught in a bike chain and tore right open'],
  bottom: ['I split my {n} wide open bending down', 'The wind took my {n} off the washing line and dropped it in the river', 'My {n} snagged on a fence and ripped clean in half', 'The zip on my {n} burst and the whole thing fell apart'],
  dress: ['My {n} got caught in a taxi door and tore', 'The dry cleaner lost my {n}', 'I sat on a freshly painted bench in my only {n}', 'My cat had kittens on my {n}'],
  outer: ['Someone walked off with my {n} at a party', 'I left my {n} on the train', 'My {n} got singed at a bonfire', 'A seagull… ruined my {n}. Don’t ask'],
};
