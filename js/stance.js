// Project the putting line onto the screen. Normalising keeps a given hand
// speed worth the same impact speed at every camera elevation and azimuth.
export function swingAxes(aim, yaw, pitch) {
  const angle = aim + yaw;
  const x = Math.sin(angle);
  const y = -Math.cos(angle) * Math.sin(pitch);
  const length = Math.hypot(x, y);
  return {x: x / length, y: y / length};
}

export function strokeDelta(axes, dx, dy) {
  return {back: -dx * axes.x - dy * axes.y, side: dx * axes.y - dy * axes.x};
}

const directions = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'];
export function gestureLabels(axes) {
  const forward = (Math.round(Math.atan2(axes.y, axes.x) * 4 / Math.PI) + 8) % 8;
  return {back: directions[(forward + 4) % 8], through: directions[forward]};
}
