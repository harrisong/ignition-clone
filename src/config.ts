export type VehicleId = 'buggy' | 'police' | 'bus';
export type TrackId = 'canyon' | 'alpine' | 'harbor';

export interface Vehicle {
  id: VehicleId;
  name: string;
  subtitle: string;
  color: number;
  speed: number;
  acceleration: number;
  handling: number;
  mass: number;
  stats: number[];
}

export const VEHICLES: Vehicle[] = [
  { id: 'buggy', name: 'DUST DEVIL', subtitle: 'LIGHT. LOOSE. A LITTLE UNHINGED.', color: 0xe8f052, speed: 47, acceleration: 26, handling: 2.45, mass: 1, stats: [4, 5, 3] },
  { id: 'police', name: 'THE ENFORCER', subtitle: 'THE LAW HAS A LEAD FOOT.', color: 0xf0f1e9, speed: 52, acceleration: 22, handling: 2.05, mass: 1.25, stats: [5, 3, 4] },
  { id: 'bus', name: 'SCHOOL’S OUT', subtitle: 'NO STOPS. NO SEATBELTS.', color: 0xf7ad32, speed: 43, acceleration: 18, handling: 1.8, mass: 2, stats: [3, 2, 5] },
];

export interface TrackDefinition {
  id: TrackId;
  name: string;
  tag: string;
  description: string;
  difficulty: string;
  terrain: number;
  rock: number;
  road: number;
  accent: number;
  points: [number, number][];
}

export const TRACKS: TrackDefinition[] = [
  {
    id: 'canyon', name: 'COPPER CANYON', tag: 'DUST, DRIFTS & DANGEROUS IDEAS',
    description: 'Sun-baked tarmac. Sweeping bends. Leave a little dust behind.', difficulty: 'ROOKIE FRIENDLY',
    terrain: 0xc89c65, rock: 0xa7603e, road: 0x485455, accent: 0xe7ee58,
    points: [[-106, 54], [-128, 0], [-100, -58], [-37, -74], [17, -48], [76, -74], [126, -34], [122, 30], [74, 62], [25, 40], [-23, 76], [-75, 82]],
  },
  {
    id: 'alpine', name: 'ALPINE RUSH', tag: 'HIGH ALTITUDE. HIGHER STAKES.',
    description: 'Pine-lined hairpins and cool mountain air. Keep your line tight.', difficulty: 'TECHNICAL',
    terrain: 0x849b73, rock: 0x687d77, road: 0x454e50, accent: 0xe8ece0,
    points: [[-104, 62], [-131, 10], [-101, -59], [-44, -75], [-12, -30], [23, -75], [99, -65], [130, -11], [84, 6], [112, 64], [39, 79], [-22, 43], [-65, 85]],
  },
  {
    id: 'harbor', name: 'DOCKSIDE DASH', tag: 'LATE BRAKES. LATE NIGHTS.',
    description: 'Container yards, neon lights, and absolutely no speed limits.', difficulty: 'FAST & FLOWING',
    terrain: 0x678586, rock: 0x3e626b, road: 0x37494e, accent: 0x64e0da,
    points: [[-108, 55], [-124, -4], [-110, -65], [-35, -72], [36, -73], [114, -61], [129, -3], [111, 67], [43, 74], [8, 29], [-40, 33], [-65, 77]],
  },
];

export const LAPS = 3;
export const ROAD_WIDTH = 21;
export const OPPONENT_NAMES = ['DUSTY', 'ROOKIE', 'BANDIT', 'SPARK', 'ROADKILL'];
export const OPPONENT_COLORS = [0xf16b4e, 0x68c4cd, 0xc18ee8, 0xf5bd48, 0x679fd1];
