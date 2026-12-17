# VRoid Made To Order

A tailoring-shop game for Windows. Your customers are VRoid avatars, and you design, cut, sew, dye and decorate the clothes they ask for.

Built with Electron, three.js and @pixiv/three-vrm. The shop was modelled in Blender (`blender/build_shop.py`). Surfaces use CC0 Poly Haven PBR scans, with an HDRI image-based light, shadowed key lights, a baked AO lightmap, GTAO and bloom.

## Playing

Almost everything is done by handling things in the 3D world. Hovering an object shows what it is and what it does.

1. **Shop**
   - Click the sign in the window to flip it to OPEN.
   - Accepted customers walk around the counter to the back room, and the camera follows them.
   - The catalog and the ledger are books on the counter. Click one to leaf through it. Whatever you order arrives in the back room.
   - A customer slides an order ticket across the counter with their request: style targets (modest ↔ revealing, simple ↔ decorated, monotone ↔ colourful, budget ↔ luxury), colour, feel and urgency. Stamp it ACCEPTED (you get a down payment) or DECLINED.
   - Customers come in for different reasons:
     - an event coming up;
     - a lost or ruined piece of clothing they need replaced fast (they walk in without it, and pay extra);
     - boredom with their wardrobe, wanting something unique and decorated;
     - a new job, with the look that workplace calls for;
     - an accident, needing new underwear quickly and discreetly.
2. **Back room**: four stations. Walk between them with the dock at the bottom or the keys 1–4. The order ticket stays pinned in the corner, and Esc puts down the tool you're holding.
   - The 🧍 T-pose button switches the customer between standing idle and holding a T-pose.
   - The 🚪 Shop button (or the menu) steps out to the shop without giving up the commission; the "Back to the workroom" button in the shop returns.
   - Save, or save and quit, at any time: an open commission (customer, order and the garment in whatever state it is in) is saved with the shop and picked up again on Continue. Closing the window saves too.
   - Deadlines run from four hours for rush orders to the next day for relaxed ones.
   - **Fitting dais**: the customer strips to their underwear and models only the item being made.
     - Take a pattern from the pinboard. It appears as a hologram on them.
     - Drag the glowing handles to reshape it with its shape keys.
     - Pick tools from the belt: chalk paints cuts, add back paints fabric back on, scissors cut along a loop you draw, point cut cuts the polygon you click out point by point (Enter or the first point closes it, Backspace removes a point), the hem line cuts below or above the height you point at, and snip shortens a sleeve or trouser leg where you click.
     - 🪞 mirrors every tool across the body (hold Alt to flip it for one action), and ➖/➕ switches any cutting tool to adding back.
     - Drag necklines from the stencil tray onto the body. The height you drop at sets the depth, and the wheel sets the width.
     - The tape measure drawer has exact shape-key numbers, including extreme typed values, plus the UV pattern paper (its brush and loop tools follow the mirror too).
     - The belt's Brush slider sets the chalk size on the body and on the pattern paper; Preview sets how solid the hologram looks.
     - After sewing, the same spot is used for decorations: embroidery hoop, edge stitching, trims, pockets and buttons.
   - **Cutting table**: the first time you come here, the design is traced into pattern pieces and pinned to your board as a new pattern.
     - Click a bolt on the shelf to unroll it on the table.
     - Drag the paper pieces from the end of the table onto the cloth. Right-click turns a piece, and the wheel slides the roll.
     - Pick up the shears: click a piece to cut it out, drag straight across a piece to split it — cuts snap to horizontal or vertical — (on the cloth or still in the pile, so a piece too big for the bolt can be halved), or drag across the whole roll to cut off used cloth. The pattern weights lay everything out automatically.
   - **Sewing machine**: click a spool on the rack to put it on the machine, then press and hold the machine to sew. Hold the seam ripper to unpick everything.
   - **Dye pot**: a hollow copper pot on a burner.
     - Click jars to drop dyestuffs, mordants, acids, alkalis, brighteners and saddeners in (24 jars a page, paged with the belt), then stir by dragging circles over the pot until the dye has steeped.
     - Some dyes shift colour with pH (red cabbage goes pink with vinegar, green with soda ash). Mordants fix and change the shade.
     - The jug adds a litre of water (lighter colour, five more dips), and the burner dial sets the heat (deeper colour). Stirring longer simmers the dye darker.
     - A 4 L pot dyes 20 times. Bottle it under a name in the crate on the cart, or pour a saved bottle back in. Hold the pot to tip it out.
     - Drag cut pieces, or the sewn garment, from the bench into the pot to dye them.
   - **Service bell**: ring it when the garment is done.
3. **Delivery**: the customer re-dresses, and the new item replaces the right categories.
   - Textures and the mask are exported as PNGs to `Documents/VRoidMadeToOrder/Exports`.
   - The customer rates the result against the request and pays the follow-up payment.

Customers sometimes ask for underwear (a bra, briefs, boxers…), cut down from a top or bottom pattern and judged on how much of that zone it covers.

**Customers** are randomised: skin, hair and eye colours, outfit colours, height, walk and idle. They use the bundled skin texture, tinted to the model's own skin tone, unless the model's "Keep this model's own skin texture" box is ticked. Walks and idles come from the bundled motion-capture set, with happy, sad and impatient variants for the mood of the moment. Customers follow you with their eyes and turn their head toward you. They wear underwear from a set of painted overlays, recoloured to suit each customer.
- Names come mostly from the US and Japan (several hundred first and last names), with the surname usually matching the first name's origin.
- Male customers get male names and only brief and trunk cuts.
- Female customers get female names and wear a bra 80% of the time.
- Body type is detected from the model, or set per model in the main menu under Customers.

The main menu also lets you:
- **Customers**: import more `.vrm` files and set each part's clothing category, so the game knows what to remove and replace. Parts can be grouped into the same item (for example a blazer and its collar) so they always share a colour. You can also turn models on or off as customers.
- **Clothing templates**: import `.vrm` files wearing other clothes as new base templates, and import VRoid shape-key JSON.
- **Settings**: brightness, bloom strength, and order hints, which mark on the ticket's bars how close the garment currently is to each wish.
- **Animations**: add Mixamo FBX walk and idle clips. They are retargeted onto the VRM and mixed into the random pool alongside the bundled clips.

## Building

```bash
npm install
npm run dev          # browser dev server (http://localhost:5173)
npm start            # run in Electron
npm run dist:win     # Windows portable .exe in release/
```

A prebuilt portable exe is in `dist/`, zipped and stored with Git LFS (run `git lfs pull` after cloning, then unzip). To update it, zip the new build from `release/` into `dist/` and commit. The web build goes to `webdist/`.

The built-in customer and template models aren't in the source tree (only inside the prebuilt exe) because their licences restrict redistribution. Put them in `public/assets/vrm/` before building:

- `MikaOffice1.vrm`, `ManagerYensenSuit.vrm`: built-in customers
- `ModelClothes.vrm`: the source of the built-in clothing templates
- the underwear overlay PNGs (2048² VRoid body-UV images) in `public/assets/underwear/`
- the skin texture `body_skin.png` (2048² greyscale VRoid body UV) in `public/assets/skin/`
- the walk and idle FBX clips listed in `src/game/anims.js` in `public/assets/anims/` (without them customers fall back to procedural walks and idles)

To rebuild the shop model and AO bake (Blender 4.5):

```bash
blender -b --python blender/build_shop.py -- public/assets/models/shop.glb 2048 96
```

## Credits

- Textures and HDRI: [Poly Haven](https://polyhaven.com) (CC0).
- VRM loading: [@pixiv/three-vrm](https://github.com/pixiv/three-vrm) (MIT).
