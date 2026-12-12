import { describe, expect, it } from 'vitest';
import { parseAccountInput, parseVideoInput } from './links';

describe('parseVideoInput', () => {
  it('reads a video id from a video url', () => {
    expect(parseVideoInput('https://www.douyin.com/video/7343202565305224511')).toEqual({
      videoId: '7343202565305224511',
      url: 'https://www.douyin.com/video/7343202565305224511',
      shortLink: null,
    });
  });

  it('reads a video id from share text and modal links', () => {
    expect(parseVideoInput('看看这个 https://www.douyin.com/video/123456 复制打开抖音').videoId).toBe('123456');
    expect(parseVideoInput('https://www.douyin.com/user/MS4wLjAB?modal_id=987654').videoId).toBe('987654');
    expect(parseVideoInput('https://www.iesdouyin.com/share/video/555666/').videoId).toBe('555666');
  });

  it('keeps short links for redirect resolution', () => {
    expect(parseVideoInput('https://v.douyin.com/iYabc123/')).toEqual({
      videoId: null,
      url: null,
      shortLink: 'https://v.douyin.com/iYabc123/',
    });
  });

  it('returns nothing usable for other input', () => {
    expect(parseVideoInput('随便一段话')).toEqual({ videoId: null, url: null, shortLink: null });
    expect(parseVideoInput('https://www.douyin.com/user/MS4wLjAB').videoId).toBeNull();
  });

  it('still parses account links', () => {
    expect(parseAccountInput('https://www.douyin.com/user/MS4wLjABAAAA').secUid).toBe('MS4wLjABAAAA');
  });
});
