import test from 'node:test';
import assert from 'node:assert/strict';
import { G, MAX_BODIES, SOFTENING, createBody, step, metrics, predictTrajectory, validateSnapshot } from '../src/physics.js';
import { PRESETS, createPreset } from '../src/presets.js';

const near = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be near ${expected}`);
const clone = value => JSON.parse(JSON.stringify(value));

test('softened two-body orbit stays bounded and energy stays stable over 10,000 frames', () => {
  const starMass = 5_000;
  const planetMass = 1;
  const radius = 140;
  const speed = Math.sqrt(G * (starMass + planetMass) * radius ** 2 / (radius ** 2 + SOFTENING ** 2) ** 1.5);
  const bodies = [
    createBody({ x: -radius * planetMass / (starMass + planetMass), mass: starMass, vy: -speed * planetMass / (starMass + planetMass), type: 'star' }),
    createBody({ x: radius * starMass / (starMass + planetMass), mass: planetMass, vy: speed * starMass / (starMass + planetMass) }),
  ];
  const initial = metrics(bodies);
  for (let i = 0; i < 10_000; i++) step(bodies, 1, { trailLength: 0 });
  const distance = Math.hypot(bodies[1].x - bodies[0].x, bodies[1].y - bodies[0].y);
  near(distance, radius, 0.02);
  assert.ok(Math.abs((metrics(bodies).energy - initial.energy) / initial.energy) < 0.00001);
});

test('pairwise attraction conserves total linear momentum', () => {
  const bodies = createPreset('binary');
  const before = metrics(bodies);
  for (let i = 0; i < 1_000; i++) step(bodies, 1, { collisions: false, trailLength: 0 });
  const after = metrics(bodies);
  near(after.mass, before.mass);
  near(after.momentum.x, before.momentum.x, 1e-7);
  near(after.momentum.y, before.momentum.y, 1e-7);
});

test('inelastic collisions conserve mass and momentum, and retain black hole type', () => {
  const bodies = [
    createBody({ x: 0, y: 0, mass: 20, vx: 4, vy: -3, type: 'blackhole' }),
    createBody({ x: 1, y: 0, mass: 30, vx: -2, vy: 1, type: 'star' }),
  ];
  const before = metrics(bodies);
  const result = step(bodies, 1, { gravity: 0 });
  assert.equal(result.collisions, 1);
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].type, 'blackhole');
  near(bodies[0].mass, 50);
  near(metrics(bodies).momentum.x, before.momentum.x);
  near(metrics(bodies).momentum.y, before.momentum.y);
});

test('overlapping chains collapse without losing bodies or double counting mass', () => {
  const bodies = Array.from({ length: 6 }, (_, i) => createBody({ x: i * 2, mass: 10 }));
  const { collisions } = step(bodies, 1, { gravity: 0 });
  assert.equal(collisions, 5);
  assert.equal(bodies.length, 1);
  near(bodies[0].mass, 60);
});

test('collisions can be disabled and softened overlaps never produce NaNs', () => {
  const bodies = [createBody({ mass: 20 }), createBody({ mass: 30 })];
  const { collisions } = step(bodies, 8, { collisions: false });
  assert.equal(collisions, 0);
  assert.equal(bodies.length, 2);
  for (const body of bodies) for (const key of ['x', 'y', 'vx', 'vy']) assert.ok(Number.isFinite(body[key]));
});

test('zero gravity produces straight-line motion and bounded trails', () => {
  const bodies = [createBody({ x: 10, y: 20, vx: 2, vy: -1 })];
  for (let i = 0; i < 10; i++) step(bodies, 1, { gravity: 0, trailLength: 4 });
  near(bodies[0].x, 30);
  near(bodies[0].y, 10);
  assert.equal(bodies[0].trail.length, 4);
  step(bodies, 1, { gravity: 0, trailLength: 0 });
  assert.equal(bodies[0].trail.length, 0);
});

test('trajectory preview is approximate, finite, and does not mutate inputs', () => {
  const bodies = createPreset('solar');
  const body = createBody({ x: 200, vy: 3 });
  const before = JSON.stringify({ body, bodies });
  const points = predictTrajectory(body, bodies);
  assert.ok(points.length > 1);
  for (const point of points) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
  assert.equal(JSON.stringify({ body, bodies }), before);
});

test('all presets are deterministic, fresh, finite, and within the body limit', () => {
  for (const preset of PRESETS) {
    const bodies = createPreset(preset.id);
    assert.deepEqual(bodies, createPreset(preset.id));
    assert.ok(bodies.length <= MAX_BODIES);
    for (let i = 0; i < 240; i++) step(bodies, 1, { trailLength: 10 });
    for (const body of bodies) {
      for (const key of ['x', 'y', 'vx', 'vy', 'mass']) assert.ok(Number.isFinite(body[key]), `${preset.id} ${key}`);
    }
  }
  assert.throws(() => createPreset('unknown'));
});

test('snapshot import strips unknown fields and trail history', () => {
  const bodies = createPreset('solar');
  bodies[0].trail.push({ x: 1, y: 2 });
  bodies[0].onload = 'not executable';
  const raw = { version: 1, preset: 'solar', bodies, settings: { gravity: 2, speed: 0.5, trailLength: 240, collisions: false, extra: true }, extra: true };
  const before = JSON.stringify(raw);
  const clean = validateSnapshot(raw);
  assert.equal(clean.bodies[0].trail.length, 0);
  assert.equal(clean.bodies[0].onload, undefined);
  assert.equal(clean.extra, undefined);
  assert.equal(clean.settings.extra, undefined);
  assert.equal(clean.preset, 'solar');
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(validateSnapshot(JSON.parse(JSON.stringify(clean))), clean);
});

test('snapshot validation rejects malformed or malicious input', () => {
  const valid = { version: 1, bodies: createPreset('solar'), settings: {} };
  const variants = [
    { ...valid, version: 2 },
    { ...valid, bodies: null },
    { ...valid, bodies: Array.from({ length: MAX_BODIES + 1 }, () => valid.bodies[0]) },
    { ...valid, settings: { gravity: Infinity } },
    { ...valid, settings: { speed: 100 } },
    { ...valid, settings: { collisions: 'true' } },
    { ...valid, settings: { trailLength: 1.5 } },
    { ...valid, bodies: [{ ...valid.bodies[0], mass: -1 }] },
    { ...valid, bodies: [{ ...valid.bodies[0], x: NaN }] },
    { ...valid, bodies: [{ ...valid.bodies[0], vx: 1e10 }] },
    { ...valid, bodies: [{ ...valid.bodies[0], color: 'url(javascript:bad)' }] },
    { ...valid, bodies: [{ ...valid.bodies[0], type: 'constructor' }] },
    { ...valid, bodies: [{ ...valid.bodies[0], id: '<script>' }] },
    { ...valid, bodies: [{ ...valid.bodies[0], name: 'x'.repeat(81) }] },
    { ...valid, bodies: [valid.bodies[0], valid.bodies[0]] },
  ];
  for (const raw of variants) assert.throws(() => validateSnapshot(raw));
});

test('empty scenes and paused steps are supported', () => {
  const empty = validateSnapshot({ version: 1, bodies: [] });
  assert.deepEqual(step(empty.bodies, 1), { collisions: 0 });
  assert.deepEqual(metrics([]), { mass: 0, momentum: { x: 0, y: 0 }, kinetic: 0, potential: 0, energy: 0 });
  const bodies = createPreset('solar');
  const before = clone(bodies);
  step(bodies, 0);
  assert.deepEqual(bodies, before);
});

test('imported IDs cannot collide with a newly launched body', () => {
  const initial = createBody();
  const number = Number(initial.id.split('-')[1]);
  const incoming = { ...initial, id: `body-${number + 1}` };
  validateSnapshot({ version: 1, bodies: [incoming] });
  const launched = createBody();
  assert.notEqual(launched.id, incoming.id);
});

test('a scene made by repeatedly merging maximum-size UI black holes round-trips', () => {
  const bodies = [];
  for (let i = 0; i < 51; i++) {
    bodies.push(createBody({ type: 'blackhole', mass: 20_000, x: i % 2 }));
    step(bodies, 1, { gravity: 0, trailLength: 0 });
  }
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].mass, 1_020_000);
  const snapshot = { version: 1, bodies, settings: { gravity: 0, collisions: true, trailLength: 0, speed: 1 } };
  const restored = validateSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.equal(restored.bodies[0].mass, 1_020_000);
  assert.deepEqual(restored.bodies[0], bodies[0]);
  assert.throws(() => createBody({ mass: 1_000_000_000_001 }));
});
