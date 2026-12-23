// The chat bridge letterboxes each portrait into a 96 × 96 PNG. Find eyes as
// separate connected marks so a frame, hat or textured edge stays on the body.
type Mark = {
  left: number;
  top: number;
  width: number;
  height: number;
  count: number;
  contrast: number;
};

function findPair(pixels: Uint8ClampedArray) {
  const light = new Uint8Array(96 * 96);
  for (let i = 0; i < light.length; i++) {
    const p = i * 4;
    light[i] = (pixels[p]! + 2 * pixels[p + 1]! + pixels[p + 2]!) / 4;
  }
  const seen = new Uint8Array(light.length);
  const queue = new Int32Array(light.length);
  let best: [Mark, Mark] | undefined;
  let score = -Infinity;
  // Try both dark and light ink at several cutoffs. A local contrast check
  // below rejects patches that are just shading on the face.
  for (const cutoff of [32, 64, 96, 128, 160, 192, 224]) {
    for (const dark of [true, false]) {
      const marks: Mark[] = [];
      for (let i = 0; i < light.length; i++) {
        const matches = dark ? light[i]! < cutoff : light[i]! >= cutoff;
        seen[i] = matches && pixels[i * 4 + 3]! >= 180 ? 0 : 1;
      }
      for (let seed = 96 * 14; seed < 96 * 77; seed++) {
        if (seen[seed]) continue;
        let left = 96,
          right = 0,
          top = 96,
          bottom = 0,
          sum = 0;
        queue[0] = seed;
        seen[seed] = 1;
        let count = 1;
        for (let n = 0; n < count; n++) {
          const pos = queue[n]!;
          const x = pos % 96;
          const y = Math.floor(pos / 96);
          left = Math.min(x, left);
          right = Math.max(x, right);
          top = Math.min(y, top);
          bottom = Math.max(y, bottom);
          sum += light[pos]!;
          for (const step of [-96, -1, 1, 96]) {
            if ((step === -1 && x === 0) || (step === 1 && x === 95)) continue;
            const next = pos + step;
            if (seen[next] !== 0) continue;
            seen[next] = 1;
            queue[count++] = next;
          }
        }
        const width = right - left + 1;
        const height = bottom - top + 1;
        if (
          left < 10 ||
          right > 85 ||
          top < 17 ||
          bottom > 74 ||
          width < 3 ||
          width > 17 ||
          height < 2 ||
          height > 20 ||
          count < 9 ||
          count < width * height * 0.28
        )
          continue;
        let surround = 0;
        for (let y = top; y <= bottom; y++)
          surround += light[y * 96 + left - 2]! + light[y * 96 + right + 2]!;
        const contrast = (surround / (2 * height) - sum / count) * (dark ? 1 : -1);
        if (contrast >= 32) marks.push({ left, top, width, height, count, contrast });
      }
      for (const a of marks)
        for (const b of marks) {
          const gap = b.left - a.left - a.width;
          const spacing = gap + (a.width + b.width) / 2;
          const cx = (a.left + a.width + b.left) / 2;
          const dy = Math.abs(a.top - b.top + (a.height - b.height) / 2);
          const sizeDiff = Math.abs(a.width - b.width) + Math.abs(a.height - b.height);
          if (
            gap < 3 ||
            spacing < 10 ||
            spacing > 38 ||
            dy > 5 ||
            sizeDiff > 7 ||
            Math.abs(cx - 48) > 15 ||
            Math.max(a.count, b.count) > 2 * Math.min(a.count, b.count)
          )
            continue;
          const rank =
            Math.min(a.contrast, b.contrast) +
            Math.min(50, a.count, b.count) -
            sizeDiff * 6 -
            dy * 5 -
            Math.abs(cx - 48) -
            Math.abs(a.top + a.height / 2 - 44);
          if (rank > score) {
            score = rank;
            best = [a, b];
          }
        }
    }
  }
  return best;
}

export function separateEyes(
  image: HTMLImageElement,
  body: HTMLCanvasElement,
  eyes: HTMLCanvasElement,
) {
  const ctx = body.getContext("2d");
  const overlay = eyes.getContext("2d");
  if (!ctx || !overlay) return null;
  ctx.clearRect(0, 0, 96, 96);
  ctx.drawImage(image, 0, 0, 96, 96);
  const face = ctx.getImageData(0, 0, 96, 96);
  const pixels = face.data;
  const pair = findPair(pixels);
  if (!pair) return null;
  const layer = overlay.createImageData(96, 96);
  let travel = 7;
  for (const { left, top, width, height, contrast } of pair) {
    // Limit horizontal movement at spectacle frames and the face outline.
    for (const side of [-1, 1]) {
      const edge = left + (side === 1 ? width - 1 : 0);
      const start = (96 * (top + Math.floor(height / 2)) + edge) * 4;
      for (let step = 1; step <= travel; step++) {
        const sample = start + side * step * 4;
        const near = start + side * 2 * 4;
        if (
          pixels[sample + 3]! < 180 ||
          (step > 2 && Math.abs(pixels[sample + 1]! - pixels[near + 1]!) > contrast / 2)
        ) {
          travel = Math.max(1, step - 1);
          break;
        }
      }
    }
    for (let y = top - 1; y <= top + height; y++) {
      const from = (y * 96 + left - 2) * 4;
      const to = from + (width + 3) * 4;
      // An eye can sit right on the silhouette. Sample the opaque side only.
      const a = pixels[from + 3]! < 180 ? to : from;
      const b = pixels[to + 3]! < 180 ? from : to;
      if (pixels[a + 3]! < 180) continue;
      for (let i = from + 4; i < to; i += 4) {
        const t = (i - from) / (to - from);
        if (pixels[i + 3]! < 180) continue;
        let difference = 0;
        for (let c = 0; c < 3; c++) {
          const fill = pixels[a + c]! * (1 - t) + pixels[b + c]! * t;
          difference = Math.max(difference, Math.abs(pixels[i + c]! - fill));
          layer.data[i + c] = pixels[i + c]!;
          pixels[i + c] = fill;
        }
        if (difference > 12) layer.data[i + 3] = pixels[i + 3]!;
      }
    }
  }
  ctx.putImageData(face, 0, 0);
  overlay.putImageData(layer, 0, 0);
  return travel;
}
