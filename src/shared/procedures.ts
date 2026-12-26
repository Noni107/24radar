/**
 * SIDs/STARs, von Hand aus den Charts in github.com/Treelon/ptfs-charts (CC BY-SA 4.0) abgelesen.
 * Nur Punktfolgen, die in den Navdaten existieren (ROYAL, AIRCO, ASP, YP400 fehlen dort). Charts von 2020/21.
 * SID: Punkte je Buchstabe (bzw. je Bahn bei COC). STAR: mögliche Einflugwege.
 */
export interface Sid { airport: string; name: string; exit: string; variants: Record<string, string>; byRunway?: boolean }
export interface Star { airport: string; name: string; paths: string[] }

export const SIDS: Sid[] = [
  { airport: "IJAF", name: "CYRIL", exit: "CYRIL", variants: { A: "TRE CYRIL", B: "MORRD DIZ IZO TRE CYRIL" } },
  { airport: "IZOL", name: "CYRIL", exit: "CYRIL", variants: { A: "TRE CYRIL", B: "DIZ DOGGO CYRIL" } },
  { airport: "IZOL", name: "BILLO", exit: "BILLO", variants: { A: "DIZ BILLO", B: "TRE IZO BILLO", C: "TRE DOGGO BILLO" } },
  { airport: "ISCM", name: "CAMEL", exit: "CAMEL", variants: { A: "DOGGO CAMEL", B: "TRE DOGGO CAMEL" } },
  { airport: "ILAR", name: "REAPR", exit: "REAPR", variants: { A: "AQWRT CAN FORIA REAPR", B: "KIN RENTS GRASS CAN FORIA REAPR", C: "KIN JACKI AQWRT CAN FORIA REAPR" } },
  { airport: "ILAR", name: "RENTS", exit: "RENTS", variants: { A: "KIN RENTS", B: "AQWRT CAN GRASS RENTS", C: "AQWRT CAN LCK RENTS" } },
  { airport: "IPAP", name: "RENTS", exit: "RENTS", variants: { A: "KIN RENTS", B: "HUT BOBUX JACKI KIN RENTS" } },
  { airport: "IPPH", name: "COC", exit: "COC", byRunway: true, variants: { "29": "TINDR COC", "11": "BTM NOONU COC", "15": "ORG DINER COC" } },
  { airport: "IPPH", name: "ROM", exit: "ROM", variants: { A: "TINDR ROM", B: "COC PER ROM", C: "ORG ROM", D: "BTM NOONU PER ROM", E: "BTM NOONU ROM" } },
  { airport: "IPPH", name: "TALIS", exit: "TALIS", variants: { A: "STRAX TALIS", B: "COC BTM TALIS", C: "BTM NOONU TALIS", D: "ORG TALIS" } },
];

export const STARS: Star[] = [
  { airport: "IBTH", name: "VOX", paths: ["DINER VOX", "ROM VOX", "GAVIN VOX", "SETHR GAVIN VOX"] },
  { airport: "IBTH", name: "RES", paths: ["PROBE RES", "GAVIN RES"] },
];

/** Ausgeschriebene Namen, wie Piloten sie auch eintragen. */
export const ALIASES: Record<string, string> = { VONARX: "VOX", RESURGE: "RES", ROMENS: "ROM" };
