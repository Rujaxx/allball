const BracketPlacement = Object.freeze({
  /** Pools will be placed in an order that is balanced with the pool ordering selected. (i.e. Pool size of 4 - A1 vs A4, A2 vs A3) */
  Standard: "standard",
  /** Pools will be placed in a balanced order with higher seeds playing a lower seed with each seed in the same pool being placed in a different bracket quadrant (i.e. Pool size of 2 - A1 vs B2, B1 vs A2) */
  Balanced: "balanced",
});
module.exports = BracketPlacement;
