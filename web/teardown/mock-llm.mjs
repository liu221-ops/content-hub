// 本地假 LLM 接口，仅用于验证 agent 的 LLM / ASR 链路，不含任何真实密钥
import http from 'node:http';

const ASR_TEXT = {
  segments: [
    { start: 0.2, end: 3.5, text: '这可不是哪家AI产品的发布会' },
    { start: 3.6, end: 12.0, text: '先给你看三个东西：一张修好的图、一段被抹掉人的视频、还有一份发布会级别的PPT' },
    { start: 12.1, end: 22.0, text: '都是我刚刚在这台电脑上做出来的，没开任何设计软件' },
    { start: 22.1, end: 38.0, text: '过去做这类东西，流程是这样的：找素材、来回导、改格式，光素材就够折腾半天' },
    { start: 38.1, end: 52.0, text: '现在我把五类素材直接丢进去：产品图、现场照、参考风格、文案、还有一段录音' },
    { start: 52.1, end: 70.0, text: '它自己排版、自己配图、自己加章节动效，出来就是二十三页' },
    { start: 70.1, end: 85.0, text: '而且图里的维度关系是它自己画的，不是我一张张摆的' },
    { start: 85.1, end: 100.0, text: '当然它也不是万能的，复杂排版还是得我调，但百分之八十的活它干了' },
    { start: 100.1, end: 165.0, text: '过去要几个步骤，现在一步。这就是我想给你看的差别' },
  ],
  text: '（同上，纯文本形态）',
};

const REPLY = {
  gist: '用三个成品展示 AI 一次生成修图、消除和发布会级 PPT，并对比过去的多步流程。',
  hookType: '反常识断言',
  blockCraft: [
    { blockId: 'B1', writingAction: '第一句先否定观众预期，不介绍产品，直接说"这不是发布会"', condition: '成片效果足够强，能兑现前半句承诺', shotNote: '成品全屏播放', quote: '这可不是哪家AI产品的发布会' },
    { blockId: 'B2', writingAction: '先甩三个成品，再回头讲过去怎么做的，用步骤数制造落差', condition: '有三个可对比的成品', shotNote: '三个成品并排', quote: '先给你看三个东西' },
    { blockId: 'B3', writingAction: '主动承认边界，降低广告感', condition: '确有做不到的部分', shotNote: '真人出镜', quote: '当然它也不是万能的' },
    { blockId: 'B4', writingAction: '用"过去几步 / 现在一步"收口，把结论压成一句可转述的话', condition: '前文已给出步骤对比', shotNote: '字幕大字', quote: '过去要几个步骤，现在一步' },
  ],
  risks: ['成品是否全部由 AI 生成未在片中证明', '23 页 PPT 的真实耗时未交代'],
};

const server = http.createServer((req, res) => {
  const url = req.url || '';

  // 模型列表（GET /models）
  if (req.method === 'GET' && url.includes('/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      data: [
        { id: 'qwen-plus', owned_by: 'mock' },
        { id: 'deepseek-chat', owned_by: 'mock' },
        { id: 'FunAudioLLM/SenseVoiceSmall', owned_by: 'mock' },
        { id: 'BAAI/bge-m3', owned_by: 'mock' },
      ],
    }));
    return;
  }

  if (req.method !== 'POST') { res.writeHead(404).end(); return; }
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    if (url.includes('/audio/transcriptions')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(ASR_TEXT));
      return;
    }
    const isProbe = body.includes('只回复两个字');
    const content = isProbe ? '可用' : JSON.stringify(REPLY);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
});
server.listen(8788, '127.0.0.1', () => console.log('mock-llm on 8788'));
