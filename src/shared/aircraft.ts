/** Spielname → ICAO-Typ und Wirbelschleppenklasse. Varianten sind eine Annahme (z. B. 737 = B738). */
const TYPES: Record<string, [string, string]> = {
  "ATR72": ["AT72", "M"], "Airbus A220": ["BCS3", "M"], "Airbus A320": ["A320", "M"], "Airbus A330 Cargo": ["A332", "H"],
  "Airbus A350": ["A359", "H"], "Airbus A380": ["A388", "J"], "Boeing 707": ["B703", "H"], "Boeing 737": ["B738", "M"], "Boeing 767": ["B763", "H"],
  "Boeing 777": ["B77W", "H"], "Boeing 787": ["B789", "H"], "Bombardier CRJ700": ["CRJ7", "M"], "Bombardier Learjet 45": ["LJ45", "M"],
  "C17": ["C17", "H"], "Cessna 182": ["C182", "L"], "Concorde": ["CONC", "H"], "F/A-18 Super Hornet": ["F18S", "M"],
  "Hawk T1": ["HAWK", "M"], "Lockheed Tristar": ["L101", "H"],
};
export const icaoType = (name: string) => TYPES[name]?.[0] ?? name;
export const wake = (name: string) => TYPES[name]?.[1] ?? "–";
