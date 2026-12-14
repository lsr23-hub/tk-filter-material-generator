/**
 * Shared vector Canvas primitives for Christmas-themed overlays.
 * All helpers are pure and deterministic so live preview and offline ProRes export match 1:1.
 */

export function drawSnowCap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  maxDrop: number,
  cornerRadius: number,
  scale = 1
): void {
  if (width <= 8 || maxDrop <= 2) return;

  const r = Math.max(2, Math.min(cornerRadius, width * 0.42, maxDrop * 1.6));
  const topY = y - 1.5 * scale;
  const leftDrop = maxDrop * 0.78;
  const midDrop = maxDrop * 0.96;
  const rightDrop = maxDrop * 0.72;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, topY);
  ctx.lineTo(x + width - r, topY);
  ctx.quadraticCurveTo(x + width, topY, x + width, topY + r);
  ctx.lineTo(x + width, y + rightDrop);
  ctx.bezierCurveTo(
    x + width * 0.85,
    y + rightDrop + maxDrop * 0.28,
    x + width * 0.72,
    y + maxDrop * 0.36,
    x + width * 0.56,
    y + midDrop
  );
  ctx.bezierCurveTo(
    x + width * 0.42,
    y + midDrop + maxDrop * 0.24,
    x + width * 0.26,
    y + maxDrop * 0.32,
    x + width * 0.12,
    y + leftDrop
  );
  ctx.quadraticCurveTo(x, y + leftDrop + maxDrop * 0.14, x, y + r);
  ctx.quadraticCurveTo(x, topY, x + r, topY);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, topY, 0, y + midDrop + maxDrop * 0.25);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.7, '#F8FAFC');
  grad.addColorStop(1, '#DBEAFE');

  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 6 * scale;
  ctx.shadowOffsetY = 2 * scale;
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = Math.max(1, 1.4 * scale);
  ctx.stroke();
  ctx.restore();
}

export function drawSnowflake(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color = '#FFFFFF',
  alpha = 1,
  rotationRad = 0
): void {
  if (radius <= 1 || alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, radius * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -radius);
    const branchY = -radius * 0.62;
    const branchLen = radius * 0.28;
    ctx.moveTo(0, branchY);
    ctx.lineTo(-branchLen * 0.72, branchY - branchLen * 0.68);
    ctx.moveTo(0, branchY);
    ctx.lineTo(branchLen * 0.72, branchY - branchLen * 0.68);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color = '#FDE047',
  alpha = 1
): void {
  if (radius <= 1 || alpha <= 0.01) return;

  const inner = radius * 0.24;
  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(inner * 0.35, -inner * 0.35, radius, 0);
  ctx.quadraticCurveTo(inner * 0.35, inner * 0.35, 0, radius);
  ctx.quadraticCurveTo(-inner * 0.35, inner * 0.35, -radius, 0);
  ctx.quadraticCurveTo(-inner * 0.35, -inner * 0.35, 0, -radius);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function drawHollyCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1,
  rotationRad = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);

  const drawLeaf = (angle: number) => {
    ctx.save();
    ctx.rotate(angle);
    const len = 34 * scale;
    const wid = 16 * scale;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.32, -wid * 0.9, len * 0.56, -wid * 0.5);
    ctx.quadraticCurveTo(len * 0.78, -wid * 0.85, len, 0);
    ctx.quadraticCurveTo(len * 0.78, wid * 0.85, len * 0.56, wid * 0.5);
    ctx.quadraticCurveTo(len * 0.32, wid * 0.9, 0, 0);
    ctx.closePath();

    const leafGrad = ctx.createLinearGradient(0, -wid, len, wid);
    leafGrad.addColorStop(0, '#166534');
    leafGrad.addColorStop(1, '#15803D');
    ctx.fillStyle = leafGrad;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
    ctx.shadowBlur = 5 * scale;
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#86EFAC';
    ctx.lineWidth = Math.max(1, 1.3 * scale);
    ctx.beginPath();
    ctx.moveTo(4 * scale, 0);
    ctx.lineTo(len * 0.78, 0);
    ctx.stroke();
    ctx.restore();
  };

  drawLeaf(-0.52);
  drawLeaf(2.38);

  const berries: Array<{ x: number; y: number; r: number }> = [
    { x: -5.5 * scale, y: 2.5 * scale, r: 6.2 * scale },
    { x: 5.5 * scale, y: 2.5 * scale, r: 6.2 * scale },
    { x: 0, y: -5.5 * scale, r: 6.6 * scale }
  ];

  for (const b of berries) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    const berryGrad = ctx.createRadialGradient(
      b.x - b.r * 0.3,
      b.y - b.r * 0.3,
      b.r * 0.1,
      b.x,
      b.y,
      b.r
    );
    berryGrad.addColorStop(0, '#FCA5A5');
    berryGrad.addColorStop(0.35, '#DC2626');
    berryGrad.addColorStop(1, '#991B1B');
    ctx.fillStyle = berryGrad;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
    ctx.shadowBlur = 4 * scale;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export function drawSantaHat(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  size: number,
  rotationRad = -0.28
): void {
  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(rotationRad);

  const brimW = size;
  const brimH = size * 0.26;
  const hatH = size * 0.86;

  // Red hat cone curving slightly right
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-brimW * 0.44, 0);
  ctx.quadraticCurveTo(-brimW * 0.15, -hatH * 0.85, brimW * 0.34, -hatH);
  ctx.quadraticCurveTo(brimW * 0.42, -hatH * 0.42, brimW * 0.44, 0);
  ctx.closePath();

  const redGrad = ctx.createLinearGradient(-brimW * 0.4, -hatH, brimW * 0.4, 0);
  redGrad.addColorStop(0, '#EF4444');
  redGrad.addColorStop(0.65, '#DC2626');
  redGrad.addColorStop(1, '#991B1B');
  ctx.fillStyle = redGrad;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = size * 0.12;
  ctx.shadowOffsetY = size * 0.04;
  ctx.fill();
  ctx.restore();

  // Fluffy white pom-pom
  ctx.save();
  ctx.beginPath();
  ctx.arc(brimW * 0.36, -hatH, size * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = size * 0.08;
  ctx.fill();
  ctx.restore();

  // Fluffy white brim pill
  ctx.save();
  const bx = -brimW * 0.5;
  const by = -brimH * 0.5;
  const br = brimH * 0.5;
  ctx.beginPath();
  ctx.moveTo(bx + br, by);
  ctx.lineTo(bx + brimW - br, by);
  ctx.quadraticCurveTo(bx + brimW, by, bx + brimW, by + br);
  ctx.quadraticCurveTo(bx + brimW, by + brimH, bx + brimW - br, by + brimH);
  ctx.lineTo(bx + br, by + brimH);
  ctx.quadraticCurveTo(bx, by + brimH, bx, by + br);
  ctx.quadraticCurveTo(bx, by, bx + br, by);
  ctx.closePath();

  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = size * 0.1;
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function drawCandyCaneStripes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  stripeWidth: number,
  primaryColor = '#DC2626',
  secondaryColor = '#FFF9F2'
): void {
  ctx.save();
  ctx.fillStyle = secondaryColor;
  ctx.fillRect(x, y, width, height);

  const period = stripeWidth * 2;
  const diagSpan = width + height + period * 2;
  ctx.fillStyle = primaryColor;
  ctx.beginPath();
  for (let offset = -height - period; offset < diagSpan; offset += period) {
    ctx.moveTo(x + offset, y + height);
    ctx.lineTo(x + offset + stripeWidth, y + height);
    ctx.lineTo(x + offset + stripeWidth + height, y);
    ctx.lineTo(x + offset + height, y);
    ctx.closePath();
  }
  ctx.fill();

  // Subtle cylindrical gloss along the left-center of the vertical bar
  const sheen = ctx.createLinearGradient(x, 0, x + width, 0);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
  sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.36)');
  sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
}

export function drawChristmasOrnament(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  scale = 1
): void {
  if (radius <= 2) return;

  ctx.save();

  // Golden crown cap + small hanging loop on top
  const capW = radius * 0.62;
  const capH = radius * 0.32;
  const capX = cx - capW / 2;
  const capY = cy - radius - capH * 0.72;

  ctx.save();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.beginPath();
  ctx.arc(cx, capY - capH * 0.35, radius * 0.18, 0, Math.PI * 2);
  ctx.stroke();

  const capGrad = ctx.createLinearGradient(capX, capY, capX + capW, capY);
  capGrad.addColorStop(0, '#CA8A04');
  capGrad.addColorStop(0.5, '#FDE047');
  capGrad.addColorStop(1, '#A16207');
  ctx.fillStyle = capGrad;
  ctx.fillRect(capX, capY, capW, capH);
  ctx.restore();

  // Glossy crimson ornament sphere
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 10 * scale;
  ctx.shadowOffsetY = 3 * scale;
  const sphereGrad = ctx.createRadialGradient(
    cx - radius * 0.32,
    cy - radius * 0.32,
    radius * 0.1,
    cx,
    cy,
    radius
  );
  sphereGrad.addColorStop(0, '#FCA5A5');
  sphereGrad.addColorStop(0.28, '#EF4444');
  sphereGrad.addColorStop(0.78, '#B91C1C');
  sphereGrad.addColorStop(1, '#7F1D1D');
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Clip inside sphere for golden equatorial ribbon & star
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = 'rgba(253, 224, 71, 0.88)';
  ctx.fillRect(cx - radius, cy - radius * 0.16, radius * 2, radius * 0.32);

  drawFourPointSparkle(ctx, cx, cy, radius * 0.38, '#FFFBEB', 0.95);

  // Specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.beginPath();
  ctx.ellipse(
    cx - radius * 0.34,
    cy - radius * 0.34,
    radius * 0.24,
    radius * 0.14,
    -0.65,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
