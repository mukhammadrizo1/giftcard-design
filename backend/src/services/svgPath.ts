// Minimal SVG path-to-PDF operator converter for social icons (supports M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z).

const TOKEN_RE = /[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function fmt(n: number): string {
  // Trim trailing zeros cleanly for compact PDF output
  const s = n.toFixed(2);
  return s.endsWith('.00') ? s.slice(0, -3) : s.replace(/(\.\d*?[1-9])0+$/, '$1');
}

/**
 * Convert an SVG elliptical arc (endpoint parameterization) to cubic Bezier PDF `c` commands.
 */
function arcToPdfCubics(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  xAxisRotationDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number
): string[] {
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [`${fmt(x2)} ${fmt(y2)} l`];

  const phi = (xAxisRotationDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  // Ensure radii are large enough
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
  const den = rx2 * y1p2 + ry2 * x1p2;
  const factor = (largeArcFlag === sweepFlag ? -1 : 1) * (den === 0 ? 0 : Math.sqrt(num / den));

  const cxp = (factor * rx * y1p) / ry;
  const cyp = (factor * -ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
    const cos = Math.max(-1, Math.min(1, len === 0 ? 1 : dot / len));
    return (ux * vy - uy * vx < 0 ? -1 : 1) * Math.acos(cos);
  };

  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry
  );
  if (sweepFlag === 0 && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweepFlag !== 0 && dTheta < 0) dTheta += 2 * Math.PI;

  const segments = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / segments;
  const t = (4 / 3) * Math.tan(delta / 4);

  const ops: string[] = [];
  for (let s = 0; s < segments; s++) {
    const a1 = theta1 + s * delta;
    const a2 = a1 + delta;
    const cos1 = Math.cos(a1);
    const sin1 = Math.sin(a1);
    const cos2 = Math.cos(a2);
    const sin2 = Math.sin(a2);

    const p1x = cos1 - t * sin1;
    const p1y = sin1 + t * cos1;
    const p2x = cos2 + t * sin2;
    const p2y = sin2 - t * cos2;

    const mapPt = (px: number, py: number): [number, number] => [
      cosPhi * rx * px - sinPhi * ry * py + cx,
      sinPhi * rx * px + cosPhi * ry * py + cy
    ];

    const [cp1x, cp1y] = mapPt(p1x, p1y);
    const [cp2x, cp2y] = mapPt(p2x, p2y);
    const [ex, ey] = mapPt(cos2, sin2);
    ops.push(`${fmt(cp1x)} ${fmt(cp1y)} ${fmt(cp2x)} ${fmt(cp2y)} ${fmt(ex)} ${fmt(ey)} c`);
  }

  return ops;
}

export function svgPathToPdfOps(pathData: string): string {
  const tokens = pathData.match(TOKEN_RE);
  if (!tokens) return '';

  const ops: string[] = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCx2 = 0;
  let lastCy2 = 0;
  let lastQx = 0;
  let lastQy = 0;
  let prevCmd = '';

  const num = () => parseFloat(tokens[i++]);
  const isCmd = (tok: string | undefined) => tok !== undefined && /^[A-Za-z]$/.test(tok);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
    }

    switch (cmd) {
      case 'M': {
        cx = num();
        cy = num();
        sx = cx;
        sy = cy;
        ops.push(`${fmt(cx)} ${fmt(cy)} m`);
        prevCmd = cmd;
        cmd = 'L';
        break;
      }
      case 'm': {
        cx += num();
        cy += num();
        sx = cx;
        sy = cy;
        ops.push(`${fmt(cx)} ${fmt(cy)} m`);
        prevCmd = cmd;
        cmd = 'l';
        break;
      }
      case 'L': {
        cx = num();
        cy = num();
        ops.push(`${fmt(cx)} ${fmt(cy)} l`);
        prevCmd = cmd;
        break;
      }
      case 'l': {
        cx += num();
        cy += num();
        ops.push(`${fmt(cx)} ${fmt(cy)} l`);
        prevCmd = cmd;
        break;
      }
      case 'H': {
        cx = num();
        ops.push(`${fmt(cx)} ${fmt(cy)} l`);
        prevCmd = cmd;
        break;
      }
      case 'h': {
        cx += num();
        ops.push(`${fmt(cx)} ${fmt(cy)} l`);
        prevCmd = cmd;
        break;
      }
      case 'V': {
        cy = num();
        ops.push(`${fmt(cx)} ${fmt(cy)} l`);
        prevCmd = cmd;
        break;
      }
      case 'v': {
        cy += num();
        ops.push(`${fmt(cx)} ${fmt(cy)} l`);
        prevCmd = cmd;
        break;
      }
      case 'C': {
        const x1 = num();
        const y1 = num();
        const x2 = num();
        const y2 = num();
        const x = num();
        const y = num();
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastCx2 = x2;
        lastCy2 = y2;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 'c': {
        const x1 = cx + num();
        const y1 = cy + num();
        const x2 = cx + num();
        const y2 = cy + num();
        const x = cx + num();
        const y = cy + num();
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastCx2 = x2;
        lastCy2 = y2;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 'S': {
        const hasPrev = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
        const x1 = hasPrev ? 2 * cx - lastCx2 : cx;
        const y1 = hasPrev ? 2 * cy - lastCy2 : cy;
        const x2 = num();
        const y2 = num();
        const x = num();
        const y = num();
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastCx2 = x2;
        lastCy2 = y2;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 's': {
        const hasPrev = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
        const x1 = hasPrev ? 2 * cx - lastCx2 : cx;
        const y1 = hasPrev ? 2 * cy - lastCy2 : cy;
        const x2 = cx + num();
        const y2 = cy + num();
        const x = cx + num();
        const y = cy + num();
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastCx2 = x2;
        lastCy2 = y2;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 'Q': {
        const qx = num();
        const qy = num();
        const x = num();
        const y = num();
        const x1 = cx + (2 / 3) * (qx - cx);
        const y1 = cy + (2 / 3) * (qy - cy);
        const x2 = x + (2 / 3) * (qx - x);
        const y2 = y + (2 / 3) * (qy - y);
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastQx = qx;
        lastQy = qy;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 'q': {
        const qx = cx + num();
        const qy = cy + num();
        const x = cx + num();
        const y = cy + num();
        const x1 = cx + (2 / 3) * (qx - cx);
        const y1 = cy + (2 / 3) * (qy - cy);
        const x2 = x + (2 / 3) * (qx - x);
        const y2 = y + (2 / 3) * (qy - y);
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastQx = qx;
        lastQy = qy;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 'T': {
        const hasPrev = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't';
        const qx = hasPrev ? 2 * cx - lastQx : cx;
        const qy = hasPrev ? 2 * cy - lastQy : cy;
        const x = num();
        const y = num();
        const x1 = cx + (2 / 3) * (qx - cx);
        const y1 = cy + (2 / 3) * (qy - cy);
        const x2 = x + (2 / 3) * (qx - x);
        const y2 = y + (2 / 3) * (qy - y);
        ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
        lastQx = qx;
        lastQy = qy;
        cx = x;
        cy = y;
        prevCmd = cmd;
        break;
      }
      case 'A': {
        const rx = num();
        const ry = num();
        const rot = num();
        const largeArc = num();
        const sweep = num();
        const ex = num();
        const ey = num();
        ops.push(...arcToPdfCubics(cx, cy, rx, ry, rot, largeArc, sweep, ex, ey));
        cx = ex;
        cy = ey;
        prevCmd = cmd;
        break;
      }
      case 'a': {
        const rx = num();
        const ry = num();
        const rot = num();
        const largeArc = num();
        const sweep = num();
        const ex = cx + num();
        const ey = cy + num();
        ops.push(...arcToPdfCubics(cx, cy, rx, ry, rot, largeArc, sweep, ex, ey));
        cx = ex;
        cy = ey;
        prevCmd = cmd;
        break;
      }
      case 'Z':
      case 'z': {
        ops.push('h');
        cx = sx;
        cy = sy;
        prevCmd = cmd;
        break;
      }
      default:
        throw new Error(`Unsupported SVG path command: ${cmd}`);
    }
  }

  return ops.join('\n');
}
