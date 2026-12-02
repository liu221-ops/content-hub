export function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? 'bg-[#6ae0ad]' : score >= 60 ? 'bg-[#8fa7ff]' : 'bg-gray-400';
  const text = score >= 80 ? 'text-[#7ce3b4]' : score >= 60 ? 'text-[#9eb3ff]' : 'text-[#9da9b7]';
  return (
    <div className="flex w-14 shrink-0 flex-col items-start gap-1.5" aria-label={`选题分数 ${score} 分`}>
      <span className={`num text-[26px] font-semibold leading-none ${text}`}>{score}</span>
      <div className="h-1 w-12 overflow-hidden rounded-full bg-white/10"><div className={`h-full ${color}`} style={{ width: `${score}%` }} /></div>
    </div>
  );
}
