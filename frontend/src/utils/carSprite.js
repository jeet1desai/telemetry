// ==============================
//  Canvas Generator for Crisp Top-Down Team-Colored Formula 1 Car Map Sprites
// ==============================

const DEFAULT_COLOR = '#ccff00';
const spriteCache = new Map();

function normalizeColorKey(color) {
  const clean = String(color || DEFAULT_COLOR)
    .trim()
    .toLowerCase();
  return clean || DEFAULT_COLOR;
}

/** Build a 2x-supersampled (128x256) top-down Formula 1 car canvas facing North (0 deg). */
function buildCarCanvas(color = DEFAULT_COLOR) {
  const W = 64;
  const H = 128;
  const SCALE = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  const cx = W / 2;

  // Ambient shadow beneath floor
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.ellipse(cx, 66, 17, 49, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Carbon suspension wishbones
  ctx.strokeStyle = '#1e2430';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(14, 30);
  ctx.lineTo(cx, 33);
  ctx.lineTo(50, 30);
  ctx.moveTo(14, 93);
  ctx.lineTo(cx, 91);
  ctx.lineTo(50, 93);
  ctx.stroke();

  // Front & rear Pirelli slick tires
  const drawTire = (x, y, w, h) => {
    ctx.fillStyle = '#11151d';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  };
  drawTire(8, 21, 10, 20);
  drawTire(46, 21, 10, 20);
  drawTire(7, 81, 11, 22);
  drawTire(46, 81, 11, 22);

  // Front wing assembly (carbon flap + team-accented endplates)
  ctx.fillStyle = '#151a24';
  ctx.beginPath();
  ctx.moveTo(11, 16);
  ctx.quadraticCurveTo(cx, 10, 53, 16);
  ctx.lineTo(52, 23);
  ctx.quadraticCurveTo(cx, 19, 12, 23);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(10, 14, 3, 10);
  ctx.fillRect(51, 14, 3, 10);

  // Rear wing assembly + tail rain light
  ctx.fillStyle = '#151a24';
  ctx.beginPath();
  ctx.roundRect(15, 103, 34, 11, 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(14, 102, 3, 13);
  ctx.fillRect(47, 102, 3, 13);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(cx - 2, 113, 4, 3);

  // Sculpted chassis, nose cone, sidepods & engine cover
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, 9);
  ctx.lineTo(cx + 2.5, 9);
  ctx.lineTo(cx + 4.5, 36);
  ctx.lineTo(cx + 12.5, 48);
  ctx.quadraticCurveTo(cx + 13.5, 72, cx + 6, 98);
  ctx.lineTo(cx + 3.5, 107);
  ctx.lineTo(cx - 3.5, 107);
  ctx.lineTo(cx - 6, 98);
  ctx.quadraticCurveTo(cx - 13.5, 72, cx - 12.5, 48);
  ctx.lineTo(cx - 4.5, 36);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(cx - 14, 20, cx + 14, 100);
  bodyGrad.addColorStop(0, color);
  bodyGrad.addColorStop(0.5, color);
  bodyGrad.addColorStop(1, '#0b0e14');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Center dorsal spine sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.roundRect(cx - 1.6, 15, 3.2, 78, 1.5);
  ctx.fill();

  // Cockpit tub
  ctx.fillStyle = '#090c12';
  ctx.beginPath();
  ctx.ellipse(cx, 59, 4.8, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Driver helmet + dark visor strip
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, 60, 4.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, 58.6, 2.7, Math.PI * 1.1, Math.PI * 1.9);
  ctx.fill();

  // Carbon Halo wishbone hoop
  ctx.strokeStyle = '#1f2532';
  ctx.lineWidth = 2.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, 45);
  ctx.lineTo(cx, 53);
  ctx.moveTo(cx - 6, 65);
  ctx.quadraticCurveTo(cx - 6, 52, cx, 52);
  ctx.quadraticCurveTo(cx + 6, 52, cx + 6, 65);
  ctx.stroke();

  return canvas;
}

/** Return a cached offscreen F1 car sprite canvas for a team color. */
export function getCarSpriteCanvas(color = DEFAULT_COLOR) {
  const key = normalizeColorKey(color);
  let cached = spriteCache.get(key);
  if (!cached) {
    cached = buildCarCanvas(key);
    spriteCache.set(key, cached);
  }
  return cached;
}
