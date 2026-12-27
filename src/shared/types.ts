export type GameServer = "main" | "event";

/** Felder exakt wie in der 24data-Doku (AircraftData). */
export interface Aircraft {
  callsign: string;
  heading: number;
  playerName: string;
  altitude: number;
  aircraftType: string;
  position: { x: number; y: number };
  speed: number;
  wind: string;
  isOnGround?: boolean; // fehlt bei Helikoptern
  groundSpeed: number;
  isEmergencyOccuring: boolean;
}

export interface FlightPlan {
  robloxName: string;
  callsign: string;
  realcallsign: string;
  aircraft: string;
  flightrules: string;
  departing: string;
  arriving: string;
  route: string;
  flightlevel: string;
}

export interface Position {
  holder: string | null;
  heldSince: number | null;
  claimable: boolean;
  airport: string;
  position: string;
  queue: string[];
}

export interface Atis {
  airport: string;
  letter: string;
  content: string;
  lines: string[];
  editor: string | null;
}

export const STRIP_BAYS = ["PENDING", "CLEARED", "TAXI", "DEPARTURE", "AIRBORNE", "ARRIVAL", "DONE"] as const;
export type StripBay = (typeof STRIP_BAYS)[number];

/** Vom Controller gepflegte Daten – NICHT aus der API, nur lokal gespeichert. */
export interface Strip {
  // Geteilte Lotsen-Angaben; leer oder fehlend = nicht gesetzt.
  req?: string; reqAt?: string; stand?: string; climb?: string; clrd?: string; status?: string; owner?: string; handoff?: string; spd?: string; ctl?: string;
  callsign: string;
  bay: StripBay;
  order: number;
  squawk: string;
  clearedFl: string;
  runway: string;
  procedure: string;
  note: string;
}

