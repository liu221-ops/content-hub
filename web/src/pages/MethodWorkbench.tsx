import { MethodLibrary } from './MethodLibrary';
import { Generator } from './Generator';
import type { Material, Profile, TopicCluster } from '../data/entities';

/* 方法工作台：方法库（看结构）+ 按方法生成（照结构写稿），同一条工作流的前后两步 */

export type MethodTab = 'cards' | 'generate';

type Props = {
  tab: MethodTab;
  onTabChange: (tab: MethodTab) => void;
  initialTopic?: string;
  clusters?: TopicCluster[];
  materials?: Material[];
  profile?: Profile;
};

export function MethodWorkbench({ tab, onTabChange, initialTopic, clusters, materials, profile }: Props) {
  return (
    <div className="mx-auto max-w-[1240px] space-y-4">
      <h1 className="section-heading">方法工作台</h1>

      <div className="flex h-8 w-fit rounded-md border border-line bg-white p-0.5">
        {([['cards', '方法库'], ['generate', '按方法生成']] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onTabChange(key)}
            className={`h-full rounded px-3 text-[12.5px] ${tab === key ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'cards' && <MethodLibrary embedded />}
      {tab === 'generate' && <Generator initialTopic={initialTopic} embedded clusters={clusters} materials={materials} profile={profile} />}
    </div>
  );
}
