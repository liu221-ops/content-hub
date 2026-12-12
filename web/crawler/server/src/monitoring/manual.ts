import { withPage } from '../collectors/chrome';
import { fetchItemDetail } from '../collectors/douyin/adapter';
import { parseVideoInput, resolveVideoShortLink } from '../collectors/douyin/links';
import { enterMonitoring, getItem, upsertItem } from '../db/repo';
import { enqueueDownload } from '../media/queue';
import { applyDetail } from './detail';

export interface ManualVideoResult {
  itemId: number;
  isNew: boolean;
  queued: boolean;
}

export async function addManualVideo(input: string): Promise<ManualVideoResult> {
  let parsed = parseVideoInput(input);
  if (parsed.shortLink) parsed = await resolveVideoShortLink(parsed.shortLink);
  if (!parsed.videoId || !parsed.url) throw new Error('unrecognized_video_link');

  const detail = await withPage('douyin', (page) => fetchItemDetail(page, parsed.videoId!));
  if (detail.blocked) throw new Error('blocked');

  const { item, isNew } = upsertItem({
    platform: 'douyin',
    platformId: parsed.videoId,
    accountId: null,
    url: parsed.url,
  });
  enterMonitoring(item.id);
  applyDetail(item.id, detail);

  const cached = getItem(item.id)?.cache_state === 'cached';
  return { itemId: item.id, isNew, queued: cached ? false : enqueueDownload(item.id) };
}
