import type { Question } from '@app/core';
import { describe, expect, it } from 'vitest';
import { stemMedia } from './stem-media';

const clip = (label: string, where: 'question' | 'explanation' = 'explanation') =>
  ({ file: `${label}.mp3`, label, credit: '', where, mediaType: 'audio' }) as NonNullable<Question['images']>[number];
const q = (stem: string, images: ReturnType<typeof clip>[]) => ({ stem_html: stem, images }) as Question;

describe('stemMedia', () => {
  it('moves only the clip the stem names, by label', () => {
    const [a, b, c] = [clip('Heart sound A'), clip('Media 1'), clip('Mitral stenosis')];
    expect([...stemMedia(q('<p>Findings are given below.</p><p><u>Media 1</u></p>', [a, b, c]))]).toEqual([[b, 1]]);
  });
  it('picks the audio, never a teaching video, when labels do not say (UWorld Step 1 Q2096)', () => {
    const video = (label: string) => ({ ...clip(label), mediaType: 'video' as const });
    const clips = [video('Exhibit 2'), video('Exhibit 4'), video('Exhibit 5'), video('Exhibit 6'), clip('Exhibit 8')];
    expect([...stemMedia(q('<p>Auscultation findings are given below.</p><p><u>Media 1</u></p>', clips))]).toEqual([
      [clips[4], 1],
    ]);
  });
  it('moves a lone video, but not one among several', () => {
    const video = (label: string) => ({ ...clip(label), mediaType: 'video' as const });
    const one = video('Exhibit 1');
    expect([...stemMedia(q('<u>Media 1</u>', [one]))]).toEqual([[one, 1]]);
    expect(stemMedia(q('<u>Media 1</u>', [one, video('Exhibit 2')])).size).toBe(0);
  });
  it('moves nothing when the stem names no media', () => {
    expect(stemMedia(q('<p>No exhibits.</p>', [clip('Media 1')])).size).toBe(0);
  });
});
