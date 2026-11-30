/**
 * RightContextPanel - 会话右栏「上下文」面板（v1）
 *
 * 交互：宽 280–480，左缘拖拽调宽并持久化；关闭按钮回到无右栏。
 * 内容：会话信息（标题/状态/模型/目录）+ 会话文件树（复用 SessionFilesSection）。
 * 未接入：记忆/图谱上下文（页内如实标注），不造读数。
 */

import * as React from 'react'
import { X } from 'lucide-react'
import { SessionFilesSection } from './SessionFilesSection'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '@/components/zenskill/zenskill-registry'
import * as storage from '@/lib/local-storage'

const MIN_W = 280
const MAX_W = 480
const DEFAULT_W = 320

interface MemoryData {
  stats?: { working?: { count?: number }; episodic?: { count?: number }; semantic?: Record<string, unknown> }
  added_today?: { working?: number | null; episodic?: number | null; semantic?: number | null }
}

interface Props {
  sessionId: string
  workspaceId?: string
  title?: string
  status?: string
  model?: string
  workingDirectory?: string
  onClose: () => void
}

const Row: React.FC<{ label: string; value?: string }> = ({ label, value }) => (
  <div className="flex items-start justify-between gap-3 py-1">
    <span className="shrink-0 text-[11px] text-muted-foreground">{label}</span>
    <span className="min-w-0 break-all text-right text-[11px] text-foreground">{value || '—'}</span>
  </div>
)

export function RightContextPanel({ sessionId, workspaceId, title, status, model, workingDirectory, onClose }: Props) {
  const memory = useMcpTool<MemoryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', { preview: 0 })
  const [width, setWidth] = React.useState(() => {
    const w = storage.get<number>(storage.KEYS.rightContextWidth, DEFAULT_W)
    return w >= MIN_W && w <= MAX_W ? w : DEFAULT_W
  })
  const dragRef = React.useRef<{ startX: number; startW: number } | null>(null)
  const mem = React.useMemo(() => extractMcpJson(memory.data) as MemoryData | null, [memory.data])
  const memLines = mem?.stats ? [
    ['L1 工作', mem.stats.working?.count ?? 0],
    ['L2 情景', mem.stats.episodic?.count ?? 0],
    ['L3 语义', Object.values(mem.stats.semantic ?? {}).reduce<number>((a, v) => a + (typeof v === 'number' ? v : 0), 0)],
  ] as const : []
  const added = (mem?.added_today?.working ?? 0) + (mem?.added_today?.episodic ?? 0)

  React.useEffect(() => {
    storage.set<number>(storage.KEYS.rightContextWidth, width)
  }, [width])

  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current
      if (!d) return
      const next = Math.min(MAX_W, Math.max(MIN_W, d.startW + (d.startX - e.clientX)))
      setWidth(next)
    }
    const onUp = () => { dragRef.current = null }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  return (
    <aside
      className="relative flex h-full shrink-0 flex-col border-l border-border bg-card"
      style={{ width }}
      aria-label="会话上下文"
    >
      <div
        className="absolute left-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-accent/20"
        onMouseDown={(e) => { dragRef.current = { startX: e.clientX, startW: width } }}
      />
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-[12px] font-medium text-foreground">上下文</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="关闭上下文面板"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="border-b border-border px-3 py-2">
        <Row label="会话" value={title} />
        <Row label="状态" value={status} />
        <Row label="模型" value={model} />
        <Row label="目录" value={workingDirectory} />
      </div>

      <div className="border-b border-border px-3 py-2">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">记忆（全局）</span>
          {mem && <span className="text-[10.5px] text-muted-foreground">今日 +{added}</span>}
        </div>
        {memory.loading ? (
          <span className="text-[11px] text-muted-foreground">读取中…</span>
        ) : memLines.length ? (
          <div className="flex gap-3">
            {memLines.map(([l, v]) => (
              <span key={l} className="text-[11px] text-foreground">{l} <b className="font-semibold">{v}</b></span>
            ))}
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">无读数（memory_layers_stats 未返回）</span>
        )}
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">全局记忆层计数，不是本会话切片。</p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-3 py-2">
        <span className="mb-1 text-[11px] font-medium text-muted-foreground">会话文件</span>
        <div className="min-h-0 flex-1 overflow-auto">
          <SessionFilesSection sessionId={sessionId} hideHeader className="h-full" />
        </div>
      </div>

      <div className="border-t border-border px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
        记忆为全局层计数（尚无按会话切片）；图谱上下文未接入。
      </div>
    </aside>
  )
}
