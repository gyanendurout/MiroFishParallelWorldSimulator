import type { EntityFamily } from "../graph-model";

export type NodePaint = Readonly<{
  x: number;
  y: number;
  radius: number;
  family: EntityFamily;
  fill: string;
  ring: string | null;
  alpha: number;
  label: string | null;
  halo: string;
  ink: string;
  fontPx: number;
}>;

const HEX_SIDES = 6;
const RING_WIDTH = 2;
const LABEL_GAP = 4;
const HALO_WIDTH = 3;

function glyphPath(ctx: CanvasRenderingContext2D, family: EntityFamily, x: number, y: number, r: number) {
  ctx.beginPath();
  switch (family) {
    case "organization":
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case "product":
      ctx.moveTo(x, y - r * 1.25);
      ctx.lineTo(x + r * 1.25, y);
      ctx.lineTo(x, y + r * 1.25);
      ctx.lineTo(x - r * 1.25, y);
      ctx.closePath();
      break;
    case "event":
      ctx.moveTo(x, y - r * 1.2);
      ctx.lineTo(x + r * 1.1, y + r * 0.9);
      ctx.lineTo(x - r * 1.1, y + r * 0.9);
      ctx.closePath();
      break;
    case "community":
      for (let i = 0; i < HEX_SIDES; i += 1) {
        const angle = (Math.PI / 3) * i;
        ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
      }
      ctx.closePath();
      break;
    default:
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

/** Draws one entity: family glyph, optional 2 px subject ring, optional haloed label (UI §5.3, §3.9). */
export function drawNode(ctx: CanvasRenderingContext2D, paint: NodePaint): void {
  const { x, y, radius, family, fill, ring, alpha, label } = paint;
  ctx.save();
  ctx.globalAlpha = alpha;
  glyphPath(ctx, family, x, y, radius);
  if (family === "concept") {
    ctx.lineWidth = RING_WIDTH;
    ctx.strokeStyle = fill;
    ctx.stroke();
  } else {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (ring) {
    ctx.beginPath();
    ctx.arc(x, y, radius + RING_WIDTH + 1, 0, Math.PI * 2);
    ctx.lineWidth = RING_WIDTH;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
  if (label) {
    ctx.font = `${paint.fontPx}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const labelY = y + radius + LABEL_GAP;
    ctx.lineWidth = HALO_WIDTH;
    ctx.strokeStyle = paint.halo;
    ctx.strokeText(label, x, labelY);
    ctx.fillStyle = paint.ink;
    ctx.fillText(label, x, labelY);
  }
  ctx.restore();
}
