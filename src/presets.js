import { G, SOFTENING, createBody } from './physics.js';

export const PRESETS = Object.freeze([
  { id: 'solar', name: 'Solar drift', eyebrow: '01 / THE CLASSIC', description: 'A little star. Five wandering worlds. Find your own orbit.' },
  { id: 'binary', name: 'Binary dance', eyebrow: '02 / TWO TO TANGO', description: 'Twin stars circle a shared center. Nothing stays simple for long.' },
  { id: 'vortex', name: 'Event horizon', eyebrow: '03 / BEAUTIFUL CHAOS', description: 'A dark heart and a luminous swarm. Watch gravity write its own story.' },
  { id: 'empty', name: 'Blank universe', eyebrow: '04 / YOUR RULES', description: 'An empty stretch of space. Make something wonderfully unstable.' },
]);

// A tiny seeded PRNG keeps every preset reproducible without Math.random().
function rng(seed) {
  return () => {
    seed |= 0;
    seed = seed + 0x6D2B79F5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function orbit({ id, name, radius, angle, centerMass, mass, color, eccentricity = 1 }) {
  // Circular speed for the softened force law used by the engine.
  const velocity = Math.sqrt(G * centerMass * radius * radius / ((radius * radius + SOFTENING * SOFTENING) ** 1.5)) * eccentricity;
  return createBody({
    id, name, mass, color,
    x: Math.cos(angle) * radius, y: Math.sin(angle) * radius,
    vx: -Math.sin(angle) * velocity, vy: Math.cos(angle) * velocity,
  });
}

function centerMomentum(bodies) {
  const mass = bodies.reduce((sum, body) => sum + body.mass, 0);
  const vx = bodies.reduce((sum, body) => sum + body.mass * body.vx, 0) / mass;
  const vy = bodies.reduce((sum, body) => sum + body.mass * body.vy, 0) / mass;
  for (const body of bodies) { body.vx -= vx; body.vy -= vy; }
  return bodies;
}

export function createPreset(id = 'solar') {
  if (id === 'empty') return [];
  if (id === 'solar') {
    const starMass = 5_000;
    const bodies = [createBody({ id: 'sol', name: 'Sol', type: 'star', mass: starMass, color: '#ffd38a' })];
    const worlds = [
      { name: 'Ember', radius: 82, angle: 2.8, mass: 5, color: '#ff9a7a' },
      { name: 'Mint', radius: 131, angle: 5.8, mass: 12, color: '#7ce8d0' },
      { name: 'Azure', radius: 183, angle: 1.1, mass: 20, color: '#78acff' },
      { name: 'Iris', radius: 242, angle: 3.4, mass: 14, color: '#b3a0ff' },
      { name: 'Rose', radius: 300, angle: 5.6, mass: 7, color: '#ff98bd' },
    ];
    worlds.forEach((world, i) => bodies.push(orbit({ ...world, id: `solar-${i}`, centerMass: starMass })));
    return centerMomentum(bodies);
  }
  if (id === 'binary') {
    const separation = 142;
    const starMass = 2_600;
    const velocity = Math.sqrt(G * starMass * separation / (2 * (separation * separation + SOFTENING * SOFTENING))) * (1 - 0.0002);
    const bodies = [
      createBody({ id: 'binary-a', name: 'Aster', x: -separation / 2, vy: -velocity, type: 'star', mass: starMass, color: '#ffd38a' }),
      createBody({ id: 'binary-b', name: 'Nova', x: separation / 2, vy: velocity, type: 'star', mass: starMass, color: '#9bbcff' }),
    ];
    [
      { radius: 196, angle: 1.2, color: '#7ce8d0', mass: 5 },
      { radius: 244, angle: 4.5, color: '#ff98bd', mass: 7 },
      { radius: 307, angle: 5.9, color: '#b3a0ff', mass: 8 },
    ].forEach((world, i) => bodies.push(orbit({ ...world, id: `binary-world-${i}`, name: `Wanderer ${i + 1}`, centerMass: 2 * starMass })));
    return centerMomentum(bodies);
  }
  if (id === 'vortex') {
    const random = rng(73);
    const mass = 10_000;
    const bodies = [createBody({ id: 'singularity', name: 'The singularity', type: 'blackhole', mass, color: '#c2a4ff' })];
    const colors = ['#7ce8d0', '#78acff', '#b3a0ff', '#ff98bd', '#ffd38a'];
    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * Math.PI * 2 + random() * 0.16;
      const radius = 72 + random() * 226;
      bodies.push(orbit({
        id: `dust-${i}`, name: `Stardust ${i + 1}`, radius, angle,
        centerMass: mass, mass: 0.2 + random() * 0.7, color: colors[i % colors.length],
        eccentricity: 0.81 + random() * 0.18,
      }));
    }
    return centerMomentum(bodies);
  }
  throw new TypeError(`Unknown preset: ${id}`);
}
