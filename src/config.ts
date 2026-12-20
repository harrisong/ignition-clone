export type VehicleId = 'buggy' | 'police' | 'bus' | 'evac' | 'redneck' | 'bug' | 'smoke' | 'banana' | 'monster' | 'vegas' | 'ignition';
export type TrackId = 'canyon' | 'alpine' | 'harbor' | 'falls' | 'island' | 'ruins' | 'cape';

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

// Main racing lines; optional branches from the period guide maps are omitted.
export const TRACKS: TrackDefinition[] = [
  { id: 'falls', name: 'MOOSEJAW FALLS', location: 'CANADA', tag: 'RIVER VALLEY & FARM ROADS', difficulty: 'MIXED SURFACE', terrain: 0x73924e, rock: 0x715d49, road: 0x866643, accent: 0xd8b75a,
    points: [[105,-32,6],[57,-56,11],[24,-88,13],[20,-165,6],[18,-193],[0,-209],[-45,-190],[-155,-190],[-208,-175],[-220,-126],[-218,-60],[-197,-21],[-128,20],[-63,47],[-5,73],[8,112],[-15,155],[-75,213],[-111,217],[-132,193],[-137,92,9],[-122,20,20],[-106,-64,8],[-90,-98],[-63,-102],[-46,-77],[-31,7],[-8,28],[24,17],[57,-56],[92,-146],[108,-165],[125,-151],[134,-113],[172,-130],[203,-118],[244,-85],[241,-36],[214,-13],[169,-11]] },
  { id: 'canyon', name: 'GOLD RUSH', location: 'USA', tag: 'FROM THE MINE TO MAIN STREET', difficulty: 'FAST & FLOWING', terrain: 0xc89c65, rock: 0xa7603e, road: 0x77604f, accent: 0xe7ee58,
    points: [[115,181],[167,172],[182,135],[180,50],[173,-44],[162,-135],[136,-181],[95,-200],[15,-200],[-9,-188],[-14,-145],[-13,-99],[10,-76],[80,-80],[113,-54],[118,-8],[97,28],[73,38],[39,27],[3,-4,8],[-63,-28,18],[-123,-38,12],[-152,-61,8],[-165,-103],[-138,-135],[-105,-133],[-74,-102],[-67,-29],[-93,22],[-128,70],[-146,123],[-147,179],[-126,198],[-82,165],[-15,165]] },
  { id: 'island', name: 'SNAKE ISLAND', location: 'CARIBBEAN', tag: 'CORKSCREW & CAUSEWAY', difficulty: 'BRIDGE CIRCUIT', terrain: 0x408f9d, rock: 0x396a75, road: 0x736651, accent: 0xf3dc93,
    points: [[-118,151],[-86,123],[-50,118],[-20,133],[15,115],[42,128],[60,109],[60,11,20],[58,-44,18],[43,-92,8],[56,-134],[61,-183],[83,-198],[139,-193],[150,-154],[179,-135],[192,-115],[164,-82],[157,-41,9],[179,-33,14],[187,-58,18],[170,-73,20],[139,-65,17],[60,-18,1],[-13,26],[-52,36],[-94,16],[-143,-7],[-168,-2],[-171,57],[-168,133],[-157,175]] },
  { id: 'ruins', name: 'LOST RUINS', location: 'BRAZIL', tag: 'TEMPLE ROADS & RAVINES', difficulty: 'TECHNICAL', terrain: 0x547b45, rock: 0x8b8863, road: 0x866d4f, accent: 0xb8ba89,
    points: [[122,14],[103,93],[98,166],[81,199],[8,202],[-12,188],[-10,143],[-29,122],[-87,132],[-164,148],[-189,137],[-184,102],[-154,42],[-177,-13],[-173,-43],[-130,-78],[-79,-111],[-25,-96],[8,-125],[3,-151],[-22,-159],[-37,-139],[-24,-119],[22,-86,10],[39,-79,14],[56,-116,17],[128,-119,19],[177,-123,15],[185,-139,11],[166,-153,6],[94,-155],[81,-171],[85,-208],[110,-212],[123,-195],[123,-118],[123,-46,22]] },
  { id: 'alpine', name: 'YODEL PEAKS', location: 'AUSTRIA', tag: 'ALPINE PASSES & SNOW CHUTES', difficulty: 'TECHNICAL', terrain: 0xc2d2cc, rock: 0x758784, road: 0x9caaa8, accent: 0xe8ece0,
    points: [[-80,-96,7],[-37,-137,16],[3,-145,18],[-6,-169,17],[-39,-179,13],[-41,-201,10],[-12,-211,8],[48,-186],[125,-152],[152,-126],[155,-77],[135,-40],[111,-27],[89,-46],[64,-89],[39,-91],[7,-57],[-18,-2],[-1,44],[35,61],[58,76],[37,119],[-33,198],[-76,217],[-103,203],[-116,145],[-124,117],[-152,109],[-151,63],[-129,22],[-136,-15],[-143,-47],[-131,-63],[-96,-67]] },
  { id: 'cape', name: 'CAPE THOR', location: 'ICELAND', tag: 'VOLCANIC ROCK & FISHING VILLAGES', difficulty: 'TECHNICAL', terrain: 0x73816a, rock: 0x484445, road: 0x595455, accent: 0xd9773f,
    points: [[-165,117],[-220,74],[-234,5],[-201,-42],[-148,-35],[-121,-73],[-147,-125],[-121,-165],[-55,-143],[-15,-173],[44,-153],[59,-96,9],[29,-58,17],[48,-24,18],[108,-36,8],[143,-102],[204,-103],[230,-59],[211,-4],[167,18],[191,68],[162,116],[82,130],[14,106],[-44,145],[-109,152]] },
  { id: 'harbor', name: 'TOKYO BULLET', location: 'JAPAN', tag: 'NEON EXPRESSWAYS & WATERFRONT', difficulty: 'HIGH SPEED', terrain: 0x4c5963, rock: 0x36424a, road: 0x414958, accent: 0x64e0da,
    points: [[-173,119],[-231,106],[-252,74],[-247,-65],[-215,-96],[-100,-93],[-58,-121],[56,-128],[84,-103],[53,-71],[-43,-66],[-63,-34],[-38,-10],[141,-12],[186,-42],[205,-116],[237,-129],[266,-97],[257,29],[223,71],[109,76],[67,111],[-14,123],[-53,86],[-97,82],[-123,111]] },
];

export const LAPS = 3;
export const ROAD_WIDTH = 21;
export const OPPONENT_NAMES = ['DUSTY', 'ROOKIE', 'BANDIT', 'SPARK', 'ROADKILL'];
