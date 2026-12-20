/**
 * ZenSkillOverview — ZenSkill 侧边栏默认页面
 *
 * 用户点击侧边栏 "ZenSkill" 时立即看到数据概览。
 * 复用 Phase 1 提取的 CompanionCard / EnergyBar / HabitHeatmap 组件。
 */
import React, { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Zap, TrendingUp, Share2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { CompanionCard, type CompanionSummary } from '../panels/CompanionCard'
import { EnergyBar } from '../panels/EnergyBar'
import { PageToChatBridge } from '../PageToChatBridge'
import { HabitHeatmap } from '../panels/HabitHeatmap'
import { RadarChart } from '../panels/RadarChart'
import { filterScores } from '../panels/GrowthCard'
import { InsightsPanel } from '../panels/InsightsPanel'
import { ErrorBoundary } from '../panels/ErrorBoundary'
import { ZS } from '../panels/tokens'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'
import { PageHeader } from '../ui/PageHeader'
import { navigate, type Route } from '@/lib/navigate'
import { EmptyState } from '../ui/EmptyState'
import { LevelUpCeremony } from './LevelUpCeremony'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { ZS_CAPABILITY_MATRIX, ZS_CAPABILITY_SUMMARY, ZS_CAPABILITY_SOURCE, type ZsCapabilityStatus } from '../capabilityMatrix'

// 能力矩阵（v4.3 C8 第 2 part）：14 项状态来自 dev_status_map_v1.yaml，由生成器出常量，此处只做中文标签映射
const CAP_STATUS_LABEL: Record<ZsCapabilityStatus, string> = { existing: '现有', planned: '规划', todo: '待开发' }
const CAP_STATUS_CLASS: Record<ZsCapabilityStatus, string> = {
  existing: 'bg-muted text-muted-foreground',
  planned: 'bg-accent/10 text-accent',
  todo: 'border border-border bg-muted/60 text-muted-foreground',
}

interface ShareCardPayload {
  image_base64?: string
  mime?: string
  html_path?: string
  png_path?: string
}

interface DashboardData {
  active_skills?: number
  installed_skills?: number
  today_sessions?: number
  /** 全部会话段数（来源 dashboard_summary.sessions_total，原义不变） */
  sessions_total?: number
  /** 未归档会话段数（来源 dashboard_summary.sessions_active） */
  sessions_active?: number
  /** 陪伴天数（来源 dashboard_summary.companion_days） */
  companion_days?: number
}

interface MemLayerStats {
  stats?: {
    working?: { count?: number }
    episodic?: { count?: number }
    semantic?: { count?: number; total_facts?: number; triples?: number }
  }
}

interface NextAction {
  id?: string
  title?: string
  priority?: string
  status?: string
  due_date?: string
  /** 归属项目（action_list 的 project_id；无则表示未挂项目） */
  project_id?: string
  /** 从哪段会话捞出来的（可选字段；没有就不显示，不编造） */
  source_session_id?: string
}

interface ReviewData {
  message?: string
  actions?: { completed?: number }
  inbox?: { pending?: number }
}

interface HabitsData {
  habits?: { completed?: Record<string, boolean> }[]
}

interface GrowthSkill {
  skill_id: string
  level?: string
  usage_count?: number
  success_rate?: number
  scores?: Record<string, number>
}

interface GrowthData {
  skills?: GrowthSkill[]
}

interface ZenSkillOverviewProps {
  workspaceId?: string
  initialTab?: string
  onNavigateToChat?: (msg: string) => void
}

export function ZenSkillOverview({ workspaceId, onNavigateToChat }: ZenSkillOverviewProps) {
  const { t } = useTranslation()

  // 核心数据：立即加载
  const companion = useMcpTool<CompanionSummary>(workspaceId, ZENSKILL_SOURCE_SLUG, 'companion_summary', {})
  const review = useMcpTool<ReviewData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'daily_review', {})
  const dashboard = useMcpTool<DashboardData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'dashboard_summary', {})
  const memLayers = useMcpTool<MemLayerStats>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', {})
  const nextActions = useMcpTool<{ items?: NextAction[]; actions?: NextAction[] }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'action_list', { status: 'pending', limit: 20 })
  const energy = useMcpTool<{ status?: { level?: string; pct?: number } }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'energy_level', {})

  // 全部并行加载：MCP WS 服务端并发处理，分批门控反而拉长首屏完成时间
  const habits = useMcpTool<HabitsData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'habit_analyze', { days: 7 })
  const growth = useMcpTool<GrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'growth_dashboard', {})
  const achievements = useMcpTool<{
    badges?: { id: string; icon?: string; title?: string; name?: string; progress?: number; detail?: string }[]
    locked?: { id: string; icon?: string; title?: string; name?: string; progress?: number }[]
    completion_rate?: number
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'achievement_list', {})
  const insights = useMcpTool<{
    items?: { type?: string; title?: string; content?: string; level?: string }[]
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'proactive_insight', {})
  const skillBrowse = useMcpTool<{
    total?: number
    categories?: { name: string; count: number; skills?: { skill_id: string; name: string }[] }[]
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skill_browse', { limit: 5 })
  const sectionStats = useMcpTool<{
    injected_count?: number
    tier_counts?: Record<string, number>
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skills_section_stats', {})
  const doctorOverview = useMcpTool<{
    overview?: { total?: number; by_state?: Record<string, number>; avg_quality?: number }
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skills_doctor', { section: 'overview' })

  const isLoading = companion.loading || review.loading || habits.loading || dashboard.loading || energy.loading
  const hasError = companion.error || review.error || habits.error || dashboard.error || energy.error
  const anyData = companion.data || review.data || habits.data || dashboard.data

  const firstHabitCompleted = habits.data?.habits?.[0]?.completed

  // MVP-1 PageToChatBridge prompt — energy / todo snapshot as a planning
  // request; companion_summary is the richest source, energy/daily_review
  // are the fallbacks. All reads defensive (contracts pending).
  const buildBridgePrompt = useCallback((data: {
    companion?: CompanionSummary | null
    energy?: { status?: { level?: string; pct?: number } } | null
    review?: { inbox?: { pending?: number }; actions?: { completed?: number } } | null
  }) => {
    const energy = data.companion?.energy ?? data.energy?.status
    const level = typeof energy?.level === 'string' ? energy.level : t('common.unknown')
    const pct = typeof energy?.pct === 'number' ? Math.round(energy.pct * 100) : null
    const pendingActions = data.companion?.pending_actions ?? 0
    const inboxPending = data.companion?.inbox_pending ?? data.review?.inbox?.pending ?? 0
    const doneToday = data.review?.actions?.completed ?? 0

    return `我正在查看 ZenSkill 总览页。当前能量状态：${level}` +
      (pct !== null ? `（${pct}%）` : '') +
      `，待处理行动 ${pendingActions} 个，收件箱待整理 ${inboxPending} 条，今日已完成 ${doneToday} 项。` +
      ` 帮我规划接下来的安排。`
  }, [])

  // Day 1 share button — share_card is a write tool (generates + saves files
  // server-side), so it is called directly on click instead of through
  // useMcpTool (which fetches on mount and refetches on every zenskill:changed
  // broadcast, regenerating the card each time). The payload carries the
  // rendered image as base64 (PNG, falling back to SVG) — open it as a Blob
  // URL preview.
  const [sharing, setSharing] = useState(false)
  const [ceremonyOpen, setCeremonyOpen] = useState(false)
  const [matrixOpen, setMatrixOpen] = useState(false)
  const handleShare = useCallback(async () => {
    if (!workspaceId || sharing) return
    setSharing(true)
    let url: string | null = null
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'share_card', { format: 'html' })
      const data = extractMcpJson(result) as ShareCardPayload | null
      const base64 = data?.image_base64
      const mime = data?.mime || 'image/svg+xml'
      if (!base64) {
        toast.error(t('zenskill.toast.toolFailed'))
        return
      }
      const bin = atob(base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      url = URL.createObjectURL(new Blob([bytes], { type: mime }))
      window.open(url, '_blank')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('zenskill.toast.toolFailed'))
    } finally {
      // Reclaim the Blob URL once the preview window has had time to load it
      if (url) setTimeout(() => URL.revokeObjectURL(url as string), 60_000)
      setSharing(false)
    }
  }, [workspaceId, sharing, t])

  return (
    <div className="flex flex-col h-full">
      {/* Page header（对齐 v4.3：42px 标题条 + 30px 副标题条，尺寸统一由基元管） */}
      <PageHeader
        icon={Zap}
        title={t('zenskill.overview.title', '今日')}
        subtitle={t('zenskill.overview.subtitle', '今天有什么在等你，态势与执行一屏看完')}
        actions={
          <div className="flex items-center gap-3">
            {isLoading && !anyData && (
              <div className="h-1.5 w-16 rounded bg-muted/60 overflow-hidden">
                <div className="h-full w-1/2 bg-accent/50 animate-pulse" />
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={!workspaceId || sharing}
              title={t('zenskill.overview.share')}
              aria-label={t('zenskill.overview.share')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-accent disabled:opacity-40"
            >
              <Share2 className={`h-3.5 w-3.5 ${sharing ? 'animate-pulse text-accent' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setCeremonyOpen(true)}
              title={t('zenskill.ceremony.viewCeremony', '查看境界仪式')}
              aria-label={t('zenskill.ceremony.viewCeremony', '查看境界仪式')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-accent"
            >
              <Sparkles className="h-3.5 w-3.5 text-energy-low" />
            </button>
            <PageToChatBridge
              pageName="ZenSkill Overview"
              workspaceId={workspaceId}
              contextData={{ companion: companion.data, energy: energy.data, review: review.data }}
              buildPrompt={buildBridgePrompt}
            />
          </div>
        }
      />

      {/* 态势带（v4.3 C8：长期姿态 + 下一步 3 件；读数全部来自工具，缺值显「—」） */}
      {(() => {
        // useMcpTool 已经把 MCP 返回的 content[0].text 解析成对象再 setData（见
        // hooks/zenskill/useMcpTool.ts 的 setData(parsed)），这里不能再 extract 一次，
        // 否则 payload 没有 success 字段 ⇒ 全部判空 ⇒ 五个 chip 恒显「—」（真机实测到的 bug）。
        const asJson = <T,>(v: unknown): T | null =>
          v && typeof v === 'object' && 'success' in (v as Record<string, unknown>)
            ? (extractMcpJson(v) as T | null)
            : ((v as T | null) ?? null)
        const dash = asJson<DashboardData>(dashboard.data)
        const mem = asJson<MemLayerStats>(memLayers.data)
        const act = asJson<{ items?: NextAction[]; actions?: NextAction[] }>(nextActions.data)
        const growthData = asJson<GrowthData>(growth.data)
        const coreLevel = (growthData?.skills ?? []).find((s) => s.skill_id === 'zenskill-core')?.level ?? ''
        const semantic = (mem?.stats?.semantic?.count as number | undefined)
          ?? (mem?.stats?.semantic?.total_facts as number | undefined)
          ?? (mem?.stats?.semantic?.triples as number | undefined)
          ?? 0
        const memTotal = (mem?.stats?.working?.count ?? 0) + (mem?.stats?.episodic?.count ?? 0) + (typeof semantic === 'number' ? semantic : 0)
        // 缺源就显「—」并在 title 里写明缺哪个字段，绝不用别的数字顶替。
        // 会话：引擎当前版本还没有 sessions_active/sessions_total，
        //       有则显示未归档段数，没有就如实退到 dashboard_summary.today_sessions（并标注「今日」）。
        const chips: Array<{ k: string; v: string; accent?: boolean; hint?: string }> = [
          {
            k: '陪伴',
            v: dash?.companion_days != null ? `${dash.companion_days} 天` : '—',
            hint: dash?.companion_days != null ? undefined : '引擎未返回 companion_days（dashboard_summary 字段待发版）',
          },
          {
            k: '会话',
            v:
              dash?.sessions_active != null
                ? `${dash.sessions_active} 段（未归档）`
                : dash?.today_sessions != null
                  ? `${dash.today_sessions} 段（今日）`
                  : '—',
            hint:
              dash?.sessions_active != null
                ? undefined
                : '当前引擎只返回 today_sessions（今日段数）；未归档总数为 dashboard_summary.sessions_active，待发版',
          },
          { k: '技能', v: dash?.installed_skills != null ? `${dash.installed_skills}` : '—' },
          { k: '记忆', v: mem ? `${memTotal}` : '—' },
          { k: '境界', v: coreLevel || '—', accent: !!coreLevel },
        ]
        const top3 = (act?.items ?? act?.actions ?? [])
          .slice()
          .sort((a, b) => String(a.priority ?? 'P9').localeCompare(String(b.priority ?? 'P9')))
          .slice(0, 3)
        return (
          <div className="shrink-0 border-b border-border/30 px-5 py-2.5">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {chips.map((c) => (
                <span
                  key={c.k}
                  title={c.hint}
                  className={
                    'inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11px] ' +
                    (c.accent ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground')
                  }
                >
                  <span className="opacity-70">{c.k}</span>
                  <span className="font-medium">{c.v}</span>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setMatrixOpen(true)}
                title="点开看 14 项能力矩阵（只读）"
                className="inline-flex items-center rounded-full bg-accent/10 px-2 py-[2px] text-[11px] text-accent hover:bg-accent/15"
              >
                能力矩阵 {ZS_CAPABILITY_SUMMARY.total} 项：现有 {ZS_CAPABILITY_SUMMARY.existing} · 规划 {ZS_CAPABILITY_SUMMARY.planned} · 待开发 {ZS_CAPABILITY_SUMMARY.todo}
              </button>
              <span className="ml-1 text-[10.5px] text-muted-foreground/60">
                读数来自 dashboard_summary / memory_layers_stats / growth_dashboard
              </span>
            </div>
            <div className="mb-1 flex items-center justify-between">
              <div className="text-[11px] font-medium text-foreground">下一步 · {top3.length} 件</div>
              <button
                type="button"
                onClick={() => navigate('zenskill/gtd?tab=actions' as Route)}
                className="text-[10.5px] text-muted-foreground/70 hover:text-accent"
                title="去「行动」页看全部待办"
              >
                去行动页 →
              </button>
            </div>
            {top3.length ? (
              <div className="space-y-0.5">
                {top3.map((a) => (
                  <div key={a.id ?? a.title} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-8 shrink-0 rounded bg-muted px-1 text-center text-[10.5px] text-muted-foreground">
                      {a.priority || 'P?'}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground">{a.title}</span>
                    {a.project_id ? (
                      <span className="shrink-0 rounded bg-muted/70 px-1 text-[10px] text-muted-foreground" title={`项目 ${a.project_id}`}>
                        {String(a.project_id).slice(0, 8)}
                      </span>
                    ) : null}
                    {a.source_session_id ? (
                      <span className="shrink-0 rounded bg-accent/10 px-1 text-[10px] text-accent" title={`来自会话 ${a.source_session_id}`}>
                        会话
                      </span>
                    ) : null}
                    <span className="shrink-0 text-[10.5px] text-muted-foreground/70">{a.due_date || ''}</span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title={t('zenskill.overview.nextEmpty', '没有待办 · 去「行动」捕获一件事')}
                hint={t('zenskill.overview.nextEmptyHint', '收件箱里一句话捕获，再澄清成行动。')}
              />
            )}
          </div>
        )
      })()}

      {/* Error */}
      {hasError && !anyData && (
        <div className={`${ZS.errorBanner} mx-5 mt-3`}>
          {companion.error || review.error || habits.error || dashboard.error || energy.error}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="space-y-4">
          {/* Loading skeleton */}
          {isLoading && !anyData && (
            <div className="space-y-3">
              <div className={`${ZS.skeleton} w-48`} />
              <div className={`${ZS.skeleton} w-32`} />
              <div className={`${ZS.skeleton} w-64`} />
            </div>
          )}

          {/* Companion card */}
          {companion.data && (
            <CompanionCard
              companion={companion.data}
              dailyReviewMsg={review.data?.message}
              onNavigateToChat={onNavigateToChat}
            />
          )}

          {/* Stats grid */}
          {dashboard.data && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className={ZS.card}>
                <div className="text-muted-foreground">{t('zenskill.overview.skills', 'Skills')}</div>
                <div className="text-lg font-semibold">
                  {dashboard.data.installed_skills ?? dashboard.data.active_skills ?? 0}
                </div>
              </div>
              <div className={ZS.card}>
                <div className="text-muted-foreground">{t('zenskill.overview.sessions', 'Sessions')}</div>
                <div className="text-lg font-semibold">
                  {dashboard.data.today_sessions ?? 0}
                </div>
              </div>
              <div className={ZS.card}>
                <div className="text-muted-foreground flex items-center gap-1">
                  {t('zenskill.overview.energy', 'Energy')}
                </div>
                <div className="text-lg font-semibold">
                  {energy.data?.status?.level
                    ? t(
                        `zenskill.gtd.review.energyLevel.${energy.data.status.level}`,
                        energy.data.status.level,
                      )
                    : '—'}
                </div>
              </div>
            </div>
          )}

          {/* Skill categories breakdown (九域分域 chips) */}
          {skillBrowse.data?.categories && skillBrowse.data.categories.length > 0 && (
            <div className={ZS.card}>
              <div className="text-muted-foreground text-xs mb-2">
                {t('zenskill.overview.skillCategories', '技能分类')} ({skillBrowse.data.total ?? 0})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {skillBrowse.data.categories.map((cat) => (
                  <span
                    key={cat.name}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-sm font-medium bg-accent/10 text-accent"
                  >
                    {cat.name}
                    <span className="text-muted-foreground">{cat.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Tier / 状态 chips（skills_section_stats + skills_doctor，仅展示） */}
          {(() => {
            const tierEntries = Object.entries(sectionStats.data?.tier_counts ?? {})
              .sort(([a], [b]) => a.localeCompare(b))
            const dormant = doctorOverview.data?.overview?.by_state?.dormant
            if (tierEntries.length === 0 && dormant == null) return null
            return (
              <div className="flex flex-wrap gap-1.5">
                {tierEntries.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-sm font-medium bg-accent/10 text-accent cursor-default">
                    {t('zenskill.overview.tiers', 'Tiers')}
                    <span>{tierEntries.map(([k, v]) => `${k} ${v}`).join(' / ')}</span>
                  </span>
                )}
                {dormant != null && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-sm font-medium bg-muted text-muted-foreground cursor-default">
                    {t('zenskill.overview.dormant', 'Dormant')}
                    <span>{dormant}</span>
                  </span>
                )}
              </div>
            )
          })()}

          {/* Energy bar (if companion not available but energy is) */}
          {!companion.data && energy.data?.status && (
            <div className={ZS.card}>
              <EnergyBar
                level={energy.data.status.level ?? 'unknown'}
                pct={energy.data.status.pct ?? 0}
              />
            </div>
          )}

          {/* Habit heatmap */}
          {firstHabitCompleted && (
            <div className={ZS.card}>
              <div className={ZS.sectionHeader}>
                <span className={ZS.body + ' font-medium text-muted-foreground'}>
                  {t('zenskill.overview.habits', 'Habits')}
                </span>
              </div>
              <HabitHeatmap completed={firstHabitCompleted} days={7} />
            </div>
          )}

          {/* Growth radar chart — first skill with scores */}
          {growth.data?.skills?.[0]?.scores && (
            <ErrorBoundary componentName="RadarChart">
              <div className={ZS.card}>
                <div className={ZS.sectionHeader}>
                  <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className={ZS.body + ' font-medium text-muted-foreground'}>
                    {t('zenskill.overview.growth', 'Growth')} — {growth.data.skills[0].skill_id}
                  </span>
                  <span className={ZS.micro + ' text-faint-foreground ml-auto'}>
                    {growth.data.skills[0].level
                      ? t(
                          `zenskill.skillGraph.level.${growth.data.skills[0].level.toUpperCase()}`,
                          growth.data.skills[0].level,
                        )
                      : ''}
                  </span>
                </div>
                <div className="flex justify-center">
                  <RadarChart scores={filterScores(growth.data.skills[0].scores)} size={180} />
                </div>
              </div>
            </ErrorBoundary>
          )}

          {/* Achievements + Insights 两栏布局 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Achievements */}
            {achievements.data && (achievements.data.badges?.length ?? 0) > 0 && (
              <div className={ZS.card}>
                <div className={ZS.sectionHeader}>
                  <span className={ZS.body + ' font-medium text-muted-foreground'}>
                    {t('zenskill.overview.achievements', 'Achievements')} ({achievements.data.badges!.length}/{(achievements.data.badges?.length ?? 0) + (achievements.data.locked?.length ?? 0)})
                  </span>
                  {achievements.data.completion_rate != null && (
                    <span className={ZS.micro + ' text-faint-foreground ml-auto'}>
                      {Math.round(achievements.data.completion_rate * 100)}%
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {achievements.data.badges!.slice(0, 8).map((b) => (
                    <span key={b.id} className="text-xs px-1.5 py-0.5 rounded bg-accent/10 text-accent inline-flex items-center gap-1"
                      title={b.detail}>
                      {b.icon || '🏅'} {b.title || b.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Proactive insights */}
            {insights.data && (insights.data.items?.length ?? 0) > 0 && (
              <ErrorBoundary componentName="InsightsPanel">
                <div className={ZS.card}>
                  <InsightsPanel
                    insights={insights.data.items!.map(item => ({
                      type: item.type || 'info',
                      title: item.title || '',
                      content: item.content || '',
                      level: item.level || 'low',
                      id: item.title,
                    }))}
                    maxItems={5}
                    variant="compact"
                    showHeader={false}
                  />
                </div>
              </ErrorBoundary>
            )}
          </div>
        </div>
      </div>

      <Dialog open={matrixOpen} onOpenChange={setMatrixOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-[13px]">能力矩阵 · {ZS_CAPABILITY_SUMMARY.total} 项</DialogTitle>
            <DialogDescription className="text-[11px]">
              现有 {ZS_CAPABILITY_SUMMARY.existing} · 规划 {ZS_CAPABILITY_SUMMARY.planned} · 待开发 {ZS_CAPABILITY_SUMMARY.todo}；只读，真相源 {ZS_CAPABILITY_SOURCE}（改状态去改 yaml 后重跑生成器）。
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto pr-1">
            {ZS_CAPABILITY_MATRIX.map((c, i) => (
              <div key={c.name} className="flex items-start gap-2 border-b border-border/30 py-1.5 last:border-b-0">
                <span className="w-5 shrink-0 text-right text-[10.5px] leading-5 text-muted-foreground/60">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] leading-5 text-foreground">{c.name}</div>
                  <div className="text-[10.5px] leading-relaxed text-muted-foreground/70">{c.evidence}</div>
                </div>
                <span className={'mt-0.5 shrink-0 rounded px-1.5 py-[2px] text-[10.5px] ' + CAP_STATUS_CLASS[c.status]}>
                  {CAP_STATUS_LABEL[c.status]}
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] text-muted-foreground/60">口径与实现线能力矩阵一致</span>
            <button
              type="button"
              onClick={() => setMatrixOpen(false)}
              className="rounded-md bg-accent px-2.5 py-1 text-[11px] text-background hover:bg-accent/90"
            >
              知道了
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <LevelUpCeremony
        workspaceId={workspaceId}
        open={ceremonyOpen}
        onClose={() => setCeremonyOpen(false)}
      />
    </div>
  )
}
