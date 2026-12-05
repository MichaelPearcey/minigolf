import * as THREE from '../vendor/three.module.js';

const TAU = Math.PI * 2;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mix = THREE.MathUtils.lerp;
const paint = hex => new THREE.Color(hex);
const blend = (a, b, t) => paint(a).lerp(paint(b), t);
const surface = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 });
const foliage = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: .62, side: THREE.DoubleSide
});
const cloth = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: .9, side: THREE.DoubleSide
});
const mist = new THREE.MeshLambertMaterial({ vertexColors: true });

function randomSeries(seed) {
  let s = (Number(seed) || 0) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Bake transforms and colours per asset. A palm with hundreds of leaves
// takes two draw calls, and every material is shared between asset instances.
class Sculpture {
  constructor() { this.parts = new Map(); }

  add(geometry, color, material = surface, matrix) {
    if (matrix) geometry.applyMatrix4(matrix);
    const attr = geometry.attributes;
    if (!attr.normal) geometry.computeVertexNormals();
    const part = this.parts.get(material) || { pos: [], nor: [], col: [], idx: [] };
    this.parts.set(material, part);
    const base = part.pos.length / 3;
    const tint = paint(color);
    for (let i = 0; i < attr.position.count; i++) {
      part.pos.push(attr.position.getX(i), attr.position.getY(i), attr.position.getZ(i));
      part.nor.push(attr.normal.getX(i), attr.normal.getY(i), attr.normal.getZ(i));
      const c = attr.color;
      part.col.push(tint.r * (c ? c.getX(i) : 1),
        tint.g * (c ? c.getY(i) : 1), tint.b * (c ? c.getZ(i) : 1));
    }
    if (geometry.index) {
      for (const ix of geometry.index.array) part.idx.push(base + ix);
    } else {
      for (let i = 0; i < attr.position.count; i++) part.idx.push(base + i);
    }
    geometry.dispose();
  }

  finish(name, shade = true) {
    const group = new THREE.Group();
    group.name = name;
    for (const [material, part] of this.parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(part.nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(part.col, 3));
      geo.setIndex(part.idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, material);
      m.castShadow = m.receiveShadow = shade;
      group.add(m);
    }
    return group;
  }
}

function transform(position, scale, rotation = new THREE.Quaternion()) {
  return new THREE.Matrix4().compose(position, rotation, scale);
}

function ellipsoid(b, center, radii, color, material = surface, rotation, segments = 16) {
  b.add(new THREE.SphereGeometry(1, segments, Math.max(8, segments / 2)),
    color, material, transform(center, radii, rotation));
}

function rod(b, start, end, r1, r2, color, material = surface, sides = 9) {
  const axis = end.clone().sub(start);
  const rotation = new THREE.Quaternion().setFromUnitVectors(v(0, 1), axis.clone().normalize());
  const center = start.clone().lerp(end, .5);
  b.add(new THREE.CylinderGeometry(r2, r1, axis.length(), sides),
    color, material, transform(center, v(1, 1, 1), rotation));
}

// Winding is across first, then along. A surface can have independent
// vertex tints, for example a pale leaf ridge and a shaded underside.
function patch(steps, widths, point, tint) {
  const pos = [], col = [], indices = [];
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= widths; j++) {
      const t = i / steps, s = j / widths, p = point(t, s);
      pos.push(p.x, p.y, p.z);
      if (tint) {
        const c = tint(t, s);
        col.push(c.r, c.g, c.b);
      }
      if (i < steps && j < widths) {
        const a = i * (widths + 1) + j;
        indices.push(a, a + 1, a + widths + 1, a + 1, a + widths + 2, a + widths + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (tint) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function palm(height = 4.8, seed = 1) {
  const b = new Sculpture(), rnd = randomSeries(seed);
  const theta = TAU * rnd(), lean = height * (.13 + rnd() * .17);
  const drift = v(Math.cos(theta), 0, Math.sin(theta));
  const center = t => drift.clone().multiplyScalar(lean * (1 - Math.cos(t * Math.PI * .8)) * .55)
    .add(v(0, height * .82 * t, 0));
  const radius = t => height * (.024 + .018 * (1 - t) + .018 * Math.exp(-14 * t));
  const bandCount = Math.round(12 + height);
  const rings = [];
  for (let n = 0; n < bandCount; n++) {
    for (const [fraction, bulge, tint] of [[0, .98, .23], [.12, 1.055, .42],
      [.25, 1.01, .91], [.87, 1, .66]]) {
      rings.push({ t: (n + fraction) / bandCount, bulge, tint });
    }
  }
  rings.push({ t: 1, bulge: 1, tint: .7 });
  const stalk = patch(rings.length - 1, 18, (t, s) => {
    const ring = rings[Math.round(t * (rings.length - 1))], a = s * TAU;
    const r = radius(ring.t) * ring.bulge;
    return center(ring.t).add(v(r * Math.cos(a), 0, -r * Math.sin(a)));
  }, (t, s) => {
    const ring = rings[Math.round(t * (rings.length - 1))];
    return blend('#a47349', '#e9c394', ring.tint * (.93 + .07 * Math.cos(s * TAU)));
  });
  // The trunk profile runs bottom-to-top, so use decreasing azimuth
  // for outward normals with the patch's across-then-along winding.
  b.add(stalk, '#ffffff', surface);
  const crown = center(1);
  ellipsoid(b, crown.clone().add(v(0, -.03 * height)), v(.043, .095, .043).multiplyScalar(height), '#969f45');

  const angles = [8, 5];
  angles.forEach((count, layer) => {
    for (let n = 0; n < count; n++) {
      const a = theta + n * TAU / count + .42 * layer + (rnd() - .5) * .2;
      const out = v(Math.cos(a), 0, Math.sin(a)), side = v(-Math.sin(a), 0, Math.cos(a));
      const length = height * (layer ? .37 + rnd() * .12 : .47 + rnd() * .11);
      const loft = height * (layer ? .25 + rnd() * .05 : .10 + rnd() * .05);
      const drop = height * (layer ? .09 + rnd() * .03 : .22 + rnd() * .08);
      const at = t => crown.clone().addScaledVector(out, length * t)
        .add(v(0, loft * Math.sin(t * Math.PI * .82) - drop * t * t, 0))
        .addScaledVector(side, height * .025 * Math.sin(t * Math.PI));
      const main = blend(layer ? '#31963e' : '#117746', layer ? '#a3cf3d' : '#5db53b', rnd());
      // A narrow continuous rib under the leaflets preserves the silhouette at a distance.
      b.add(patch(9, 2, (t, s) => at(t).addScaledVector(side,
        (s - .5) * length * (.026 + .09 * Math.sin(Math.PI * t)) * (1 - t * .98))
        .add(v(0, .008 * height * Math.sin(s * Math.PI) * (1 - t), 0))),
      main, foliage);
      for (let k = 0; k < 6; k++) {
        rod(b, at(k / 6), at((k + 1) / 6), height * .006 * (1 - k / 7),
          height * .006 * (1 - (k + 1) / 7), '#a5ba56', foliage, 5);
      }
      const pairs = 13;
      for (let i = 0; i < pairs; i++) {
        const t = .065 + i / pairs * .89;
        const broad = Math.pow(Math.sin(t * Math.PI), .57);
        for (const sign of [-1, 1]) {
          const start = at(t + (sign < 0 ? .012 : 0));
          const spread = length * (.06 + .188 * broad) * (.95 + .1 * rnd());
          const finger = patch(4, 2, (f, w) => {
            const wid = (w - .5) * length * .094 * Math.pow(Math.sin((.04 + .955 * f) * Math.PI), .64);
            return start.clone().addScaledVector(side, sign * spread * f)
              .addScaledVector(out, (.09 + .14 * t) * length * Math.pow(f, 1.36) + wid)
              .add(v(0, spread * (.19 * Math.sin(f * Math.PI) - .44 * f * f)
                + spread * .085 * (1 - Math.abs(2 * w - 1)) * Math.sin(f * Math.PI), 0));
          });
          b.add(finger, main.clone().multiplyScalar(.82 + .24 * rnd()), foliage);
        }
      }
    }
  });
  for (let i = 0; i < 4; i++) {
    const a = theta + i * 2.12;
    ellipsoid(b, crown.clone().add(v(Math.cos(a) * .049, -.046, Math.sin(a) * .049).multiplyScalar(height)),
      v(.031, .042, .032).multiplyScalar(height), blend('#a57a37', '#77913c', rnd()));
  }
  return b.finish('Coconut palm');
}

function flower(b, center, radius, angle, coral) {
  const facing = v(.36 * Math.cos(angle), .8, .5 * Math.sin(angle)).normalize();
  const right = v(0, 1, 0).cross(facing).normalize(), up = facing.clone().cross(right);
  for (let k = 0; k < 5; k++) {
    const a = k * TAU / 5 + angle;
    const outward = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
    const side = right.clone().multiplyScalar(-Math.sin(a)).addScaledVector(up, Math.cos(a));
    b.add(patch(6, 6, (t, s) => {
      const w = s * 2 - 1, width = radius * .52 * Math.pow(Math.sin((.005 + .988 * t) * Math.PI), .58);
      return center.clone().addScaledVector(outward, radius * t)
        .addScaledVector(side, width * w + radius * .12 * t * t)
        .addScaledVector(facing, radius * (.33 * t + .15 * w * w * Math.sin(Math.PI * t)));
    }, t => blend(coral ? '#f74448' : '#d63c60', coral ? '#ff9070' : '#ff94ab', t)),
    '#ffffff', foliage);
  }
  const tip = center.clone().addScaledVector(facing, radius * .63);
  rod(b, center, tip, radius * .06, radius * .042, '#ffc749');
  ellipsoid(b, tip, v(.11, .11, .11).multiplyScalar(radius), '#ffe965', foliage);
}

export function planting(size = 1, seed = 2) {
  const b = new Sculpture(), rnd = randomSeries(seed);
  const offset = TAU * rnd();
  for (let k = 0; k < 18; k++) {
    const a = offset + k * 2.4 + rnd() * .3, out = v(Math.cos(a), 0, Math.sin(a));
    const side = v(-out.z, 0, out.x);
    const tall = k > 10;
    const length = size * (tall ? .22 + .30 * rnd() : .42 + .26 * rnd());
    const height = size * (tall ? .62 + .31 * rnd() : .29 + .36 * rnd());
    const root = out.clone().multiplyScalar(size * rnd() * .15);
    const width = size * (.065 + rnd() * .082);
    const light = blend(tall ? '#55af45' : '#1a9451', '#a2c950', rnd() * .62);
    const profile = t => root.clone().addScaledVector(out, length * t)
      .add(v(0, height * (.9 * Math.sin(t * Math.PI * .74) + .12 * t), 0));
    b.add(patch(9, 4, (t, s) => {
      const w = s * 2 - 1;
      const breadth = Math.pow(Math.sin((.006 + .988 * t) * Math.PI), .83) * width;
      return profile(t).addScaledVector(side, w * breadth)
        .add(v(0, -Math.abs(w) * breadth * .34 + width * .05 * Math.sin(t * 18) * w, 0));
    }, (t, s) => light.clone().lerp(paint('#d4df75'), s === .5 ? .24 : .04 * t)),
    '#ffffff', foliage);
  }
  for (let i = 0; i < 3; i++) {
    const a = offset + i * 2.18, root = v(0, size * .14, 0);
    const top = v(Math.cos(a) * size * (.23 + .12 * rnd()), size * (.51 + .17 * rnd()), Math.sin(a) * size * .34);
    rod(b, root, top, size * .013, size * .009, '#659944', foliage);
    flower(b, top, size * (.138 + rnd() * .047), a, i % 2 === 0);
  }
  return b.finish('Flowering tropical bed');
}

export function rocks(size = 1, seed = 3) {
  const b = new Sculpture(), rnd = randomSeries(seed);
  for (let i = 0; i < 5; i++) {
    const phase = TAU * rnd(), a = i * 2.4 + phase * .2;
    const r = size * (i ? .19 + .17 * rnd() : .53);
    const p = v(Math.cos(a), 0, Math.sin(a)).multiplyScalar(i ? size * (.37 + rnd() * .26) : 0);
    p.y = r * .25;
    const geo = new THREE.SphereGeometry(1, 22, 14);
    const position = geo.attributes.position;
    for (let j = 0; j < position.count; j++) {
      const x = position.getX(j), y = position.getY(j), z = position.getZ(j);
      const m = 1 + .074 * Math.sin(x * 4 + y * 2 + phase) + .058 * Math.cos(y * 3 - z * 3);
      position.setXYZ(j, x * m * 1.1, (y * m - .09 * x * x) * .91, z * m * .81);
    }
    geo.computeVertexNormals();
    b.add(geo, blend('#b49c83', '#e6cfaa', rnd()), surface,
      transform(p, v(r, r, r), new THREE.Quaternion().setFromAxisAngle(v(0, 1), phase)));
  }
  return b.finish('Shore stones');
}

function lounge(b, x, z, angle, tint) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const p = (u, y, w) => v(x + ca * u + sa * w, y, z - sa * u + ca * w);
  const curve = [[-.84, .66], [-.60, .41], [-.32, .28], [.27, .27], [.72, .33]];
  for (const s of [-.34, .34]) {
    rod(b, p(s, .025, -.50), p(s, .33, .36), .033, .033, '#b58354');
    rod(b, p(s, .025, .55), p(s, .38, -.48), .033, .033, '#e5bc88');
    for (let i = 0; i < curve.length - 1; i++) {
      const [z0,y0] = curve[i], [z1,y1] = curve[i+1];
      rod(b, p(s, y0, z0), p(s, y1, z1), .031, .031, '#ebc89a');
    }
  }
  for (const [w, y] of [curve[0], curve.at(-1)]) {
    rod(b, p(-.34, y, w), p(.34, y, w), .03, .03, '#ebc89a');
  }
  for (let stripe = 0; stripe < 7; stripe++) {
    b.add(patch(4, 3, (t, s) => {
      const [w, y] = curve[Math.round(t * 4)];
      const u = -.321 + (stripe + s) * .642 / 7;
      return p(u, y - .026 * (1 - (u / .321) ** 2), w);
    }), stripe % 2 ? '#fff3d6' : tint, cloth);
  }
}

export function beachSet(seed = 4) {
  const b = new Sculpture(), rnd = randomSeries(seed);
  const tilt = rnd() * .3;
  const cx = -.06, cz = -.37, peak = 2.21, r = 1.27;
  rod(b, v(cx, 0, cz), v(cx, peak, cz), .034, .026, '#e8c79e');
  const panels = 12;
  for (let k = 0; k < panels; k++) {
    const tone = k % 2 === 0 ? '#fa6953' : '#fff0ce';
    const point = (t, s) => {
      const a = (k + s) * TAU / panels + tilt;
      const wave = Math.sin(s * Math.PI);
      const length = r * t * (1 + .025 * wave * t);
      return v(cx + Math.cos(a) * length,
        peak - .40 * t ** 1.65 + .065 * wave * Math.sin(Math.PI * t) - .040 * wave * t ** 5,
        cz + Math.sin(a) * length);
    };
    b.add(patch(7, 8, point), tone, cloth);
    b.add(patch(2, 8, (t, s) => {
      const p = point(1, s);
      p.y -= t * (.075 + .065 * Math.sin(Math.PI * s));
      return p;
    }), tone, cloth);
    const rib = point(1, 0);
    rib.y -= .023;
    rod(b, v(cx, peak - .34, cz), rib, .013, .01, '#e6c59f');
  }
  ellipsoid(b, v(cx, peak + .02, cz), v(.061, .049, .061), '#e5aa5b');
  lounge(b, -.70, .18, -.17, '#f58b73');
  lounge(b, .66, .18, .11, '#f58b73');
  // Small turned table between the loungers.
  const tx = .035, tz = .46;
  rod(b, v(tx, 0, tz), v(tx, .235, tz), .10, .027, '#bf965f');
  rod(b, v(tx, .235, tz), v(tx, .28, tz), .19, .19, '#f5ce8c', surface, 22);
  return b.finish('Striped parasol and deck chairs');
}

export function cloud(size = 1, seed = 5) {
  const b = new Sculpture(), rnd = randomSeries(seed);
  const lobes = [[-.78,.22,.43],[-.43,.36,.52],[-.08,.48,.61],[.3,.33,.50],[.67,.24,.43],[.94,.2,.30]];
  for (const [x,y,r] of lobes) {
    ellipsoid(b, v(x, y, rnd() * .24 - .12).multiplyScalar(size),
      v(r * 1.17, r * (.77 + .12 * rnd()), r * .75).multiplyScalar(size),
      '#fffaf0', mist, undefined, 20);
  }
  return b.finish('Trade-wind cloud', false);
}
