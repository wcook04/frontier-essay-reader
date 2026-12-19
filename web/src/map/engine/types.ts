// Adapted from the shared Library reader (wcook04/lean-exposition, site/src/map/engine, Apache-2.0), via quantum-proof-reader. Changed: only the card rectangle is kept; this map lays its trees out itself (map/tree.ts).

/** A card's rectangle, top-left corner and size, in world coordinates. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
