/**
 * RightContextPanel - 会话右栏「上下文」面板（v1）
 *
 * 交互：宽 280–480，左缘拖拽调宽并持久化；关闭按钮回到无右栏。
 * 内容：全局读数 + 会话信息（标题/状态/模型/目录）+ 本会话记忆 + 记忆（全局）
 *       + 本会话相关技能 + 历史会话 + 会话文件树（复用 SessionFilesSection）。
 * 全部读数走 MCP（memory_layers_stats / skill_graph / dashboard_summary），缺值显「—」不造数。
 */

import * as React from 'react'
import { X } from 'lucide-react'
import { useAtomValue } from 'jotai'
import { sessionMetaMapAtom } from '@/atoms/sessions'
import { useNavigation } from '@/contexts/NavigationContext'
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
  session_slice?: {
    session_id?: string
    count?: number
    working?: number
    episodic?: number
    added_today?: number
    items?: { id?: string; content?: string }[]
  } | null
}

interface GraphNode { id?: string; name?: string; category?: string }
interface GraphData { count?: number; skills?: GraphNode[]; edges?: unknown[]; stats?: { node_count?: number; edge_count?: number } }

interface Props {
  sessionId: string
  workspaceId?: string
  skillSlugs?: string[]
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

export function RightContextPanel({ sessionId, workspaceId, skillSlugs, title, status, model, workingDirectory, onClose }: Props) {
  const { navigateToSession } = useNavigation()
  const metaMap = useAtomValue(sessionMetaMapAtom)
  const currentMeta = metaMap.get(sessionId)
  const memory = useMcpTool<MemoryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', { preview: 0, session_id: sessionId })
  const graph = useMcpTool<GraphData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skill_graph', {})
  // 全局读数：会话未归档段数 + 陪伴天数（dashboard_summary.sessions_active / companion_days）
  const dash = useMcpTool<{ sessions_active?: number; companion_days?: number }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'dashboard_summary', {})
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
  const sl = mem?.session_slice ?? null
  const gr = React.useMemo(() => extractMcpJson(graph.data) as GraphData | null, [graph.data])
  const grNodes = gr?.stats?.node_count ?? gr?.count ?? gr?.skills?.length ?? 0
  const grEdges = gr?.stats?.edge_count ?? gr?.edges?.length ?? 0
  const dashData = React.useMemo(() => extractMcpJson(dash.data) as { sessions_active?: number; companion_days?: number } | null, [dash.data])
  const activeSessions = dashData?.sessions_active
  const companionDays = dashData?.companion_days
  const topCats = React.useMemo(() => {
    const cnt = new Map<string, number>()
    for (const n of gr?.skills ?? []) {
      const c = n.category || 'general'
      cnt.set(c, (cnt.get(c) ?? 0) + 1)
    }
    return [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  }, [gr])
  const sessionSlugs = React.useMemo(() => (skillSlugs ?? []).filter(Boolean), [skillSlugs])
  const related = React.useMemo(() => {
    if (!sessionSlugs.length) return []
    const byId = new Map((gr?.skills ?? []).map((n) => [n.id ?? '', n]))
    return sessionSlugs.map((id) => byId.get(id)).filter((n): n is GraphNode => !!n)
  }, [gr, sessionSlugs])
  const relatedEdges = React.useMemo(() => {
    if (!sessionSlugs.length || !gr?.edges) return 0
    const set = new Set(sessionSlugs)
    return gr.edges.filter((e) => {
      if (!e || typeof e !== 'object') return false
      const ed = e as { from?: string; to?: string }
      return !!ed.from && !!ed.to && set.has(ed.from) && set.has(ed.to)
    }).length
  }, [gr, sessionSlugs])

  // 历史会话：同项目（无项目则同工作区）的其余会话，按最近消息倒序取前 6 条
  const history = React.useMemo(() => {
    const pid = currentMeta?.projectId
    const wid = workspaceId ?? currentMeta?.workspaceId
    return [...metaMap.values()]
      .filter((m) => m.id !== sessionId && !m.hidden && !m.isArchived)
      .filter((m) => (pid ? m.projectId === pid : wid ? m.workspaceId === wid : true))
      .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0))
      .slice(0, 6)
  }, [metaMap, sessionId, currentMeta?.projectId, currentMeta?.workspaceId, workspaceId])
  const fmtTime = (ms?: number) => {
    if (!ms) return ''
    const d = new Date(ms)
    const sameDay = new Date().toDateString() === d.toDateString()
    return sameDay ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getMonth() + 1}/${d.getDate()}`
  }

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

      {/* 全局读数（v4.3 C8）：会话未归档段数 / 图谱节点·边 / 陪伴天数 */}
      <div className="border-b border-border px-3 py-2">
        <div className="mb-1 text-[11px] font-medium text-muted-foreground">全局读数</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="text-[11px] text-foreground">会话 <b className="font-semibold">{activeSessions ?? '—'}</b>{activeSessions != null ? ' 段（未归档）' : ''}</span>
          <span className="text-[11px] text-foreground">节点 <b className="font-semibold">{grNodes || '—'}</b></span>
          <span className="text-[11px] text-foreground">边 <b className="font-semibold">{grEdges || '—'}</b></span>
          <span className="text-[11px] text-foreground">陪伴 <b className="font-semibold">{companionDays ?? '—'}</b>{companionDays != null ? ' 天' : ''}</span>
        </div>
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
          来源 dashboard_summary.sessions_active / skill_graph.stats / dashboard_summary.companion_days；全量会话数另见设置页「全部会话」口径。
        </p>
      </div>

      <div className="border-b border-border px-3 py-2">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">本会话记忆</span>
          {sl && <span className="text-[10.5px] text-muted-foreground">{sl.count ?? 0} 条{sl.added_today ? ` · 今日 +${sl.added_today}` : ''}</span>}
        </div>
        {memory.loading ? (
          <span className="text-[11px] text-muted-foreground">读取中…</span>
        ) : !sl || (sl.count ?? 0) === 0 ? (
          <span className="text-[11px] text-muted-foreground">本会话还没写入记忆（记忆工具或会话摘要写入后会出现在这里）</span>
        ) : (
          <div className="flex flex-col gap-0.5">
            {(sl.items ?? []).slice(0, 2).map((it) => (
              <span key={it.id} className="truncate text-[11px] text-foreground" title={it.content}>{it.content}</span>
            ))}
          </div>
        )}
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">只认打了 session:&lt;id&gt; 标签的记忆；历史未打标的一律不计入。</p>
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

      <div className="border-b border-border px-3 py-2">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">本会话相关技能</span>
          {sessionSlugs.length > 0 && <span className="text-[10.5px] text-muted-foreground">组内边 {relatedEdges}</span>}
        </div>
        {sessionSlugs.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">未记录（本会话还没手动选过技能）</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {related.length ? related.map((n) => (
              <span key={n.id} className="rounded-full border border-border px-2 leading-tight text-[11px] text-foreground">
                {n.name || n.id}
              </span>
            )) : sessionSlugs.map((id) => (
              <span key={id} className="rounded-full border border-border px-2 leading-tight text-[11px] text-muted-foreground">{id}</span>
            ))}
          </div>
        )}
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">来自会话内手动选择的技能并集（skillSlugs，随发送落库）。</p>
      </div>

      <div className="border-b border-border px-3 py-2">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">技能图谱（全局）</span>
          {gr && <span className="text-[10.5px] text-muted-foreground">节点 {grNodes} · 边 {grEdges}</span>}
        </div>
        {graph.loading ? (
          <span className="text-[11px] text-muted-foreground">读取中…</span>
        ) : topCats.length ? (
          <div className="flex flex-wrap gap-x-3 gap-y-[2px]">
            {topCats.map(([c, n]) => (
              <span key={c} className="text-[11px] text-foreground">{c} <b className="font-semibold">{n}</b></span>
            ))}
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">图谱为空（先跑 collaboration_bootstrap）</span>
        )}
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">全局网络结构，不是本会话用量。</p>
      </div>

      <div className="border-b border-border px-3 py-2">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">历史会话</span>
          <span className="text-[10.5px] text-muted-foreground">{history.length ? `${history.length} 段` : '同项目'}</span>
        </div>
        {history.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">暂无其它会话</span>
        ) : (
          <div className="flex flex-col">
            {history.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => navigateToSession(m.id)}
                className="flex items-baseline gap-2 rounded-md px-1 py-0.5 text-left hover:bg-muted"
                title={m.name || m.preview || m.id}
              >
                <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">{m.name || m.preview || m.id}</span>
                <span className="shrink-0 text-[10.5px] text-muted-foreground">{fmtTime(m.lastMessageAt)}</span>
              </button>
            ))}
          </div>
        )}
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">同项目的其它会话，按最近消息倒序；点条目直接切过去。</p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-3 py-2">
        <span className="mb-1 text-[11px] font-medium text-muted-foreground">会话文件</span>
        <div className="min-h-0 flex-1 overflow-auto">
          <SessionFilesSection sessionId={sessionId} hideHeader className="h-full" />
        </div>
      </div>

      <div className="border-t border-border px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
        记忆与图谱均为全局口径；暂无按会话切片的存储。
      </div>
    </aside>
  )
}
