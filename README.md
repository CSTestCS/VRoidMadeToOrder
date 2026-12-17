# VRoid Made To Order

A tailoring-shop game for Windows. Your customers are VRoid avatars, and you design, cut, sew, dye and decorate the clothes they ask for.

Built with Electron, three.js and @pixiv/three-vrm. The shop was modelled in Blender (`blender/build_shop.py`). Surfaces use CC0 Poly Haven PBR scans, with an HDRI image-based light, shadowed key lights, a baked AO lightmap, GTAO and bloom.

## Playing

1. **Shop**: flip the sign in the window to OPEN. Customers walk in and ask for a garment, each request with its own style targets (modest ↔ revealing, simple ↔ decorated, monotone ↔ colourful, budget ↔ luxury), colour, feel and urgency. Accepting the commission gets you a down payment.
2. **Design** (back room): the customer strips to model only the item being made. Pick a base template; it shows as a hologram on them.
   - Cut the mask on the hologram or on the UV layout with the brush, lasso, or presets: necklines, crop line, sleeve and leg length, slits.
   - Reshape it with shape-key sliders. Typed values can go beyond the slider range.
   - Finished designs are saved to your template list.
3. **Cut**: each disconnected visible UV island becomes a pattern piece.
   - Lay pieces out on your fabric rolls (limited width and length). R or right-click rotates a piece.
   - Draw a line through a piece to split it into two.
   - Pieces can come from several fabrics. Cut off and discard used or useless fabric.
4. **Sew** with one of your threads. Stitching and seam lines are added on every shared UV edge and on every split.
   - **Rip seams** gives you the pieces back.
   - Decorate with embroidery (uses thread), trims (ribbon or fabric strips), pockets and buttons.
5. **Dye station**: mix herbs and minerals in the pot and save the dye. Dip pieces, or the whole sewn garment.
6. **Deliver**: the customer puts their own clothes back on, and the new item replaces the right categories (a dress replaces both top and bottom).
   - The albedo, normal, roughness, sheen and mask textures are exported as PNGs to `Documents/VRoidMadeToOrder/Exports`.
   - The customer rates the result against the request and pays a follow-up payment based on the rating.

The main menu also lets you:
- **Customers**: import more `.vrm` files and set each part's clothing category, so the game knows what to remove and replace. You can also turn models on or off as customers.
- **Clothing templates**: import `.vrm` files wearing other clothes as new base templates, and import VRoid shape-key JSON.
- **Animations**: add Mixamo FBX walk and idle clips. They are retargeted onto the VRM and mixed into the random pool alongside the built-in procedural walks and idles.

## Building

```bash
npm install
npm run dev          # browser dev server (http://localhost:5173)
npm start            # run in Electron
npm run dist:win     # Windows portable .exe in release/
```

The built-in customer and template models aren't in the repository because their licences restrict redistribution. Put them in `public/assets/vrm/` before building:

- `MikaOffice1.vrm`, `ManagerYensenSuit.vrm`: built-in customers
- `ModelClothes.vrm`: the source of the built-in clothing templates

To rebuild the shop model and AO bake (Blender 4.5):

```bash
blender -b --python blender/build_shop.py -- public/assets/models/shop.glb 2048 96
```

## Credits

- Textures and HDRI: [Poly Haven](https://polyhaven.com) (CC0).
- VRM loading: [@pixiv/three-vrm](https://github.com/pixiv/three-vrm) (MIT).
