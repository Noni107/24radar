export const DEFAULT_SETTINGS = {
  background: "#000000", aircraftColor: "#4dff6a", selectedColor: "#ffffff", mapColor: "#5d6b73", landColor: "#10161a", boundaryColor: "#2c4350", runwayColor: "#b8c4c9",
  routeColor: "#3fb8ff", warningColor: "#ffd21f", criticalColor: "#ff3b30",
  tagSize: 11, symbolSize: 8, vectorSec: 60, historyDots: 10, ringNm: 5, ringCount: 4, zoomStep: 1.2, updateSec: 1,
  showFixes: true, showFixNames: false, showNavaids: true, showAirports: true, showRunways: true, showSectors: true, showRings: false, showCoast: true, showBoundaries: true, showGroundMap: true, allCenterlines: false, finalNm: 4, glideDeg: 3, defaultClimb: "", awdevPlans: true, showTags: true, showGround: true,
  conflicts: true, sound: true, conflictNm: 3, conflictFt: 1000, conflictLookSec: 60, conflictFloorFt: 500,
  keySearch: "/", keyMeasure: "m", keyRings: "r", keyFixes: "w", keyTags: "t", keyList: "f", keyStrips: "s", keyCenter: "c", keyAssume: "a", keySplit: "x", keyStation: "o", keySequence: "q",
  sectorFile: "",
};
export type Settings = typeof DEFAULT_SETTINGS;
