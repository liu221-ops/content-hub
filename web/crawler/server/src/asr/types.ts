import type { AsrProviderId, Transcript, TranscriptSegment } from '@shared/types';

export type { Transcript, TranscriptSegment };

export interface AsrProviderStatus {
  id: AsrProviderId;
  label: string;
  available: boolean;
  reason: string;
}

export function joinSegments(segments: TranscriptSegment[]): string {
  return segments
    .map((segment) => segment.text.trim())
    .filter(Boolean)
    .join(' ');
}
