import {
  AudioWaveform,
  Cpu,
  Download,
  FolderKanban,
  GitBranch,
  Layers,
  Mic2,
  PlusSquare,
  ScanSearch,
  Settings,
  SlidersVertical,
  Sparkles,
  Activity,
  Drum,
} from 'lucide-react';
import { NavSection } from '../types/studio';
import { SplintLogo } from './SplintLogo';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  hasActiveProject: boolean;
  trackCount: number;
  workerConnected: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const NAV_GROUPS: {
  title: string;
  items: { id: NavSection; label: string; icon: typeof FolderKanban }[];
}[] = [
  {
    title: 'Sessions',
    items: [
      { id: 'home', label: 'Home / Projects', icon: FolderKanban },
      { id: 'new-session', label: 'New Session', icon: PlusSquare },
    ],
  },
  {
    title: 'Deconstruction',
    items: [
      { id: 'analysis', label: 'Audio Analysis', icon: ScanSearch },
      { id: 'separation', label: 'Stem Separation', icon: Layers },
      { id: 'recursive', label: 'Recursive Tree', icon: GitBranch },
      { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
    ],
  },
  {
    title: 'Studios & Console',
    items: [
      { id: 'multitrack', label: 'Multitrack Studio', icon: AudioWaveform },
      { id: 'spectral', label: 'Spectral Editor', icon: Activity },
      { id: 'vocal', label: 'Vocal Studio', icon: Mic2 },
      { id: 'drum', label: 'Drum Studio', icon: Drum },
      { id: 'mixer', label: 'Mixer', icon: SlidersVertical },
    ],
  },
  {
    title: 'Output & Engine',
    items: [
      { id: 'export', label: 'Export Centre', icon: Download },
      { id: 'models', label: 'Model Manager', icon: Cpu },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({
  activeSection,
  onSelect,
  hasActiveProject,
  trackCount,
  workerConnected,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  return (
    <aside
      className={`flex shrink-0 flex-col border-r border-hairline bg-charcoal transition-[width] duration-150 ${
        collapsed ? 'w-[60px]' : 'w-[228px]'
      }`}
    >
      <div className="flex h-14 items-center gap-2.5 border-b border-hairline px-3.5">
        <button
          onClick={onToggleCollapse}
          className="flex shrink-0 items-center justify-center rounded-md hover:opacity-90"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <SplintLogo size={26} />
        </button>
        {!collapsed && (
          <button
            onClick={() => onSelect('home')}
            className="truncate text-left font-display text-[15px] font-semibold tracking-tight text-ink-primary whitespace-nowrap"
          >
            Splint
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-5" aria-label="Primary studio navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <p className="mb-1.5 px-2.5 text-[11px] font-medium tracking-wide text-ink-muted">
                {group.title}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelect(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`group flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-accent-blue/35 bg-accent-blue/15 text-[#e0f2fe]'
                        : 'border-transparent text-ink-secondary hover:bg-graphite hover:text-ink-primary'
                    }`}
                  >
                    <Icon
                      size={15}
                      className={`shrink-0 ${
                        active ? 'text-accent-cyan' : 'text-ink-muted group-hover:text-ink-secondary'
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                    {!collapsed && item.id === 'multitrack' && hasActiveProject && trackCount > 0 && (
                      <span className="ml-auto font-mono text-[11px] text-ink-muted tabular-nums">
                        {trackCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="border-t border-hairline px-3.5 py-3 text-[11px] text-ink-muted">
          <div className="flex items-center justify-between">
            <span>Neural Worker</span>
            <span className={workerConnected ? 'text-emerald-400 font-medium' : 'text-ink-secondary'}>
              {workerConnected ? 'Connected' : 'Local DSP'}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-ink-muted/80">
            Local-first audio storage
          </p>
        </div>
      )}
    </aside>
  );
}
