import { getImage } from 'astro:assets';
// Synced from Google Drive by the refresh Action (site.json headshotDriveId), so the build needs no network.
import headshotSrc from '../data/generated/headshot.jpg';

export { headshotSrc };

/** The headshot, resized at build time. */
export async function headshotImage(width: number, format: 'webp' | 'jpg' = 'webp') {
  return getImage({ src: headshotSrc, width, format });
}
