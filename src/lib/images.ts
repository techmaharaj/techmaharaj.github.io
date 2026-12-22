import { getImage } from 'astro:assets';
// Synced from Google Drive by the refresh Action (site.json headshotDriveId), so the build needs no network.
import headshotSrc from '../data/generated/headshot.jpg';

export { headshotSrc };

/** The headshot, resized at build time. */
export async function headshotImage(width: number, format: 'webp' | 'jpg' = 'webp') {
  return getImage({ src: headshotSrc, width, format });
}

/** Responsive headshot: several widths, lighter compression, for <img srcset>. */
export async function headshotResponsive(widths: number[], quality = 62) {
  return getImage({ src: headshotSrc, widths, width: Math.max(...widths), format: 'webp', quality });
}
