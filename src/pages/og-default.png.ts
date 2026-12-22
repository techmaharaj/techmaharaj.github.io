// The default share card (1200x630), drawn at build time.
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { site } from '../lib/data';

export async function GET() {
  const serif = "Newsreader, Georgia, 'DejaVu Serif', serif";
  const sans = "'Schibsted Grotesk', Arial, 'DejaVu Sans', sans-serif";
  const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#f7f2e9"/>
  <rect x="820" y="0" width="380" height="630" fill="#e8820e"/>
  <rect x="4" y="4" width="1192" height="622" fill="none" stroke="#18150f" stroke-width="8"/>
  <line x1="820" y1="0" x2="820" y2="630" stroke="#18150f" stroke-width="4"/>
  <circle cx="86" cy="104" r="12" fill="#e8820e"/>
  <text x="110" y="116" font-family="${serif}" font-size="36" font-weight="600" fill="#18150f">${site.name}</text>
  <text x="72" y="320" font-family="${serif}" font-size="104" fill="#18150f">Atulpriya</text>
  <text x="72" y="430" font-family="${serif}" font-size="104" fill="#18150f">Sharma</text>
  <text x="74" y="520" font-family="${sans}" font-size="28" font-weight="700" letter-spacing="4" fill="#e8820e">DEVELOPER RELATIONS · CONTENT GTM</text>
</svg>`;
  const layers: sharp.OverlayOptions[] = [];
  try {
    const file = await fs.readFile(path.join(process.cwd(), 'src/data/generated/headshot.jpg'));
    {
      const face = await sharp(file).resize(300, 375, { fit: 'cover', position: 'top' }).toBuffer();
      const framed = await sharp({ create: { width: 308, height: 383, channels: 3, background: '#18150f' } })
        .composite([{ input: face, left: 4, top: 4 }])
        .png()
        .toBuffer();
      layers.push({ input: framed, left: 856, top: 124 });
    }
  } catch {
    /* card without the photo is fine */
  }
  const png = await sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
