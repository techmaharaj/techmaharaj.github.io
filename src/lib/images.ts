import { getImage } from 'astro:assets';
import { headshot } from './data';

/** The headshot, downloaded from Drive at build time and resized. */
export async function headshotImage(width: number, format: 'webp' | 'jpg' = 'webp') {
  return getImage({ src: headshot(1600), inferSize: true, width, format });
}
