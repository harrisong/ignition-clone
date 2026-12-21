import courseLines from './course-lines.json';

export type VehicleId = 'buggy' | 'police' | 'bus' | 'evac' | 'redneck' | 'bug' | 'smoke' | 'banana' | 'monster' | 'vegas' | 'ignition';
export type TrackId = 'canyon' | 'alpine' | 'harbor' | 'falls' | 'island' | 'ruins' | 'cape' | 'hongkong';

export interface Vehicle {
  id: VehicleId; name: string; subtitle: string; color: number;
  speed: number; turboSpeed: number; recharge: number; acceleration: number;
  handling: number; grip: number; mass: number; stats: number[];
}

// Period speedometer readings (km/h) and recharge times: bobulous.org.uk/ignition/cars.html.
// Convert at the catalog boundary; the simulation works in metres per second.
function ride(id: VehicleId, name: string, subtitle: string, color: number, speed: number, turbo: number,
  recharge: number, acceleration: number, handling: number, grip: number, mass: number): Vehicle {
  return { id, name, subtitle, color, speed: speed / 3.6, turboSpeed: turbo / 3.6, recharge,
    acceleration, handling, grip, mass, stats: [Math.round((speed - 145) / 9), Math.round((handling - 1) * 3)] };
}

export const VEHICLES = [
  ride('buggy', 'COOP', 'POCKET ROCKET', 0xca312b, 190, 280, 5, 29, 2.08, 7, 0.86),
  ride('police', 'ENFORCER', 'HIGHWAY PATROL', 0xf3f0dc, 175, 305, 7, 24, 2.18, 9, 1.35),
  ride('bus', 'SCHOOL BUS', 'THE ROADBLOCK', 0xf1a21f, 170, 280, 6, 21, 2.48, 11, 2.4),
  ride('evac', 'EVAC', 'JUNGLE MEDIC', 0x285c30, 165, 245, 5, 24, 2.55, 12, 1.05),
  ride('redneck', 'REDNECK', 'POWERSLIDE SPECIAL', 0xab2618, 175, 300, 6, 26, 2.32, 8, 1.25),
  ride('bug', 'BUG', 'AIR-COOLED ALL-ROUNDER', 0x2177c2, 170, 300, 5, 25, 2.48, 9, 0.95),
  ride('smoke', 'SMOKE', 'DIESEL ROAD HOG', 0xa63b26, 165, 255, 5, 20, 1.88, 12, 2.55),
  ride('banana', 'BANANA', 'REAR-ENGINE SPORTS CAR', 0xf8c51a, 180, 305, 7, 30, 2.3, 8, 1.08),
  ride('monster', 'MONSTER', 'HIGH-RIDING 4×4', 0xeaa426, 180, 315, 7, 25, 2.52, 12, 2.2),
  ride('vegas', 'VEGAS', 'STRIPED MUSCLE', 0x232327, 180, 330, 7, 30, 2.05, 6.8, 1.28),
  ride('ignition', 'IGNITION', 'STOCK CAR CHAMPION', 0xebaa17, 185, 410, 7, 33, 2.6, 11.5, 1.4),
];

export interface TrackDefinition {
  id: TrackId; name: string; tag: string; location: string; difficulty: string;
  terrain: number; rock: number; road: number; accent: number;
  points: [number, number, number?][]; // x, z, road elevation
}

export interface Junction { from: number; to: number; via: [number, number, number?][]; width: number; }

export type Surface = 'tarmac' | 'dirt' | 'wood' | 'snow' | 'cinder';
// Surface boundaries are fractions of the main lap; entry zero always describes the grid.
export const SURFACES: Record<TrackId, [number, Surface][]> = {
  falls: [[0,'tarmac'],[0.18,'dirt'],[0.53,'wood'],[0.59,'dirt'],[0.86,'tarmac']],
  canyon: [[0,'tarmac'],[0.15,'dirt'],[0.53,'wood'],[0.59,'dirt'],[0.84,'tarmac']],
  island: [[0,'dirt'],[0.16,'wood'],[0.34,'tarmac'],[0.46,'wood'],[0.80,'dirt']],
  ruins: [[0,'dirt'],[0.29,'wood'],[0.35,'dirt'],[0.64,'wood'],[0.72,'dirt']],
  alpine: [[0,'snow'],[0.5,'dirt'],[0.61,'snow'],[0.76,'tarmac'],[0.87,'snow']],
  cape: [[0,'dirt'],[0.28,'snow'],[0.41,'cinder'],[0.67,'dirt'],[0.80,'tarmac']],
  harbor: [[0,'tarmac'],[0.80,'dirt'],[0.9,'tarmac']],
  hongkong: [[0,'tarmac']],
};

export function surfaceAt(id: TrackId, progress: number): Surface {
  const sectors = SURFACES[id];
  for (let i=sectors.length-1; i>=0; i--) if (progress>=sectors[i][0]) return sectors[i][1];
  return sectors[0][1];
}

export type CrossingKind = 'train' | 'cart' | 'hovercraft' | 'boulder' | 'avalanche' | 'plane' | 'tram';
export const CROSSINGS: Record<TrackId, { node: number; kind: CrossingKind; period: number; length: number; width: number }> = {
  falls: { node:23, kind:'train', period:11, length:23, width:4.8 },
  canyon: { node:32, kind:'cart', period:7, length:7, width:4 },
  ruins: { node:44, kind:'boulder', period:6, length:6, width:6 },
  alpine: { node:61, kind:'avalanche', period:8, length:9, width:6 },
  island: { node:5, kind:'hovercraft', period:12, length:12, width:6 },
  cape: { node:60, kind:'boulder', period:7, length:5, width:5 },
  harbor: { node:89, kind:'plane', period:13, length:15, width:9 },
  hongkong: { node:4, kind:'tram', period:12, length:12, width:3.4 },
};

// Forks reference control points in driving order, so both roads share a lap position.
export const JUNCTIONS: Record<TrackId, Junction[]> = {
  falls: [{ from:20,to:29,via:[[-211,-218,8],[-251,-191,12],[-254,-117,15]],width:15 },
    { from:91,to:98,via:[[180,-76,4],[170,-47,2]],width:12 }],
  canyon: [{ from:16,to:27,via:[[166,-169,10],[130,-199,12],[79,-205,16]],width:14 },
    { from:79,to:90,via:[[-144,91,29],[-139,176,20],[-124,192,16]],width:13 }],
  island: [{ from:81,to:93,via:[[-68,15,13],[-96,17,16],[-138,43,7]],width:13 }],
  ruins: [{ from:17,to:26,via:[[-26,177,17],[-69,147,10]],width:9 },
    { from:35,to:45,via:[[-200,6,46],[-188,-40,53]],width:12 }],
  alpine: [{ from:4,to:12,via:[[-8,-153,38],[-12,-179,29],[-50,-190,16]],width:13 },
    { from:35,to:46,via:[[51,-91,24],[18,-66,22]],width:14 }],
  cape: [{ from:52,to:65,via:[[24,-133,33],[78,-92,59],[113,-63,45]],width:12 }],
  harbor: [{ from:86,to:98,via:[[-30,82,1],[-57,140,2],[-60,179,2]],width:18 }],
  hongkong: [{ from:15,to:19,via:[[45,139,27],[12,149,22]],width:13 }],
};
// Resampled laps from the original game's public time-trial recordings (see README).
const lines=courseLines as Record<keyof typeof courseLines,[number,number,number][]>;
export const TRACKS: TrackDefinition[] = [
  { id: 'falls', name: 'MOOSEJAW FALLS', location: 'CANADA', tag: 'RIVER VALLEY & FARM ROADS', difficulty: 'MIXED SURFACE', terrain: 0x73924e, rock: 0x715d49, road: 0x866643, accent: 0xd8b75a,
    points: lines.falls },
  { id: 'canyon', name: 'GOLD RUSH', location: 'USA', tag: 'FROM THE MINE TO MAIN STREET', difficulty: 'FAST & FLOWING', terrain: 0xc89c65, rock: 0xa7603e, road: 0x77604f, accent: 0xe7ee58,
    points: lines.canyon },
  { id: 'island', name: 'SNAKE ISLAND', location: 'CARIBBEAN', tag: 'CORKSCREW & CAUSEWAY', difficulty: 'BRIDGE CIRCUIT', terrain: 0x408f9d, rock: 0x396a75, road: 0x736651, accent: 0xf3dc93,
    points: lines.island },
  { id: 'ruins', name: 'LOST RUINS', location: 'BRAZIL', tag: 'TEMPLE ROADS & RAVINES', difficulty: 'TECHNICAL', terrain: 0x547b45, rock: 0x8b8863, road: 0x866d4f, accent: 0xb8ba89,
    points: lines.ruins },
  { id: 'alpine', name: 'YODEL PEAKS', location: 'AUSTRIA', tag: 'ALPINE PASSES & SNOW CHUTES', difficulty: 'TECHNICAL', terrain: 0xc2d2cc, rock: 0x758784, road: 0x9caaa8, accent: 0xe8ece0,
    points: lines.alpine },
  { id: 'cape', name: 'CAPE THOR', location: 'ICELAND', tag: 'VOLCANIC ROCK & FISHING VILLAGES', difficulty: 'TECHNICAL', terrain: 0x73816a, rock: 0x484445, road: 0x595455, accent: 0xd9773f,
    points: lines.cape },
  { id: 'harbor', name: 'TOKYO BULLET', location: 'JAPAN', tag: 'NEON EXPRESSWAYS & WATERFRONT', difficulty: 'HIGH SPEED', terrain: 0x4c5963, rock: 0x36424a, road: 0x414958, accent: 0x64e0da,
    points: lines.harbor },
  { id:'hongkong', name:'VICTORIA HARBOUR', location:'HONG KONG', tag:'TRAMLINES, HIGH-RISES & PEAK ROADS', difficulty:'HILLSIDE STREET CIRCUIT',
    terrain:0x596552, rock:0x646464, road:0x444951, accent:0xec5354,
    points:[[-135,-128,4],[-57,-140,5],[65,-139,5],[130,-126,5],[158,-84,5],[172,-28,6],[212,5,10],[228,48,15],[209,78,20],[152,72,25],[112,86,32],[121,121,38],[176,137,44],[169,165,49],[104,180,46],[62,149,36],[64,116,30],[42,100,26],[5,108,21],[-20,155,18],[-65,164,16],[-109,131,12],[-155,120,9],[-180,90,7],[-147,61,5],[-92,57,4],[-77,27,4],[-101,9,4],[-173,17,4],[-206,-9,5],[-209,-63,8],[-184,-99,6]] },
];

export const LAPS = 3;
export const ROAD_WIDTH = 21;
export const OPPONENT_NAMES = ['DUSTY', 'ROOKIE', 'BANDIT', 'SPARK', 'ROADKILL'];
