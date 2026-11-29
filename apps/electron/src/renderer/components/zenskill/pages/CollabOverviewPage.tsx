/**
 * CollabOverviewPage — 协同 · 总览（D4.2 设计页 `collab-overview`，5 件）
 *
 * 一页回答「这一轮人机协作走到哪了」：六步进度、你的成长、它的成长、双向循环、集群一行。
 *
 * 数据全部取既有只读工具，不新造读数：
 *   daily_review（今日 inbox/行动/习惯/能量）、goal_progress（活跃目标）、
 *   growth_dashboard（境界 + 五维）、memory_layers_stats（记忆条数）、
 *   achievement_list（成就 N/18）、collaboration_dashboard（图谱节点/边/协同分）、
 *   dashboard_summary（今日洞察数）。
 *
 * 口径说明（写死在本页注释，避免以后被当成"推断"）：
 *   六步状态 = 今日读数按固定规则判定，规则在 `stepStatus()` 里，逐条可核。
 *   记忆「今日新增」现有实现没有该读数 ⇒ 只报累计，并标「今日新增未接」。
 */
import React, { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Workflow, TrendingUp, Sparkles, ArrowRight, Boxes, ChevronRight,
} from 'lucide-react'
import { navigate, type Route } from '@/lib/navigate'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'

interface DailyReview {
  inbox?: { processed?: number; pending?: number }
  actions?: { completed?: number; added?: number }
  habits_today?: number
  achievements?: { unlocked?: number; total?: number }
}
interface GoalRow { dimension?: string; progress_pct?: number }
interface GoalData { active?: GoalRow[]; completed_count?: number }
interface GrowthData { count?: number; skills?: Array<{ skill_id?: string; level?: string; scores?: Record<string, number> | null }> }
interface MemoryData { stats?: { working?: { count?: number }; episodic?: { count?: number }; semantic?: Record<string, unknown> } }
interface AchieveData { count?: number; total?: number }
interface CollabSnapshot {
  agents?: { total?: number; used?: number; calls_total?: number; calls_today?: number; unavailable?: string }
  skills?: { installed?: number }
  sessions?: { count?: number; source?: string; unavailable?: string }
}
interface CollabData {
  network?: { node_count?: number; edge_count?: number }
  synergy_score?: number
  /** 真实存储读数（团队 Agent / 调用计量 / 已装技能 / 会话索引） */
  collab?: CollabSnapshot
}
interface SummaryData { today_insights?: number; installed_skills?: number }

interface Props { workspaceId?: string }

type StepState = 'done' | 'active' | 'idle'

const STATE_TEXT: Record<StepState, string> = { done: '完成', active: '进行', idle: '未开始' }
const STATE_CLASS: Record<StepState, string> = {
  done: 'bg-success/15 text-success-text',
  active: 'bg-accent/12 text-accent',
  idle: 'bg-muted text-neutral',
}

const EmptyState: React.FC<{ title: string; hint: string }> = ({ title, hint }) => (
  <div className="flex flex-col items-start gap-1 rounded-[10px] border border-dashed border-border px-3 py-3">
    <span className="text-[12.5px] font-medium text-foreground">{title}</span>
    <span className="text-[11.5px] text-neutral">{hint}</span>
  </div>
)

export const CollabOverviewPage: React.FC<Props> = ({ workspaceId }) => {
  const { t } = useTranslation()
  const daily = useMcpTool<DailyReview>(workspaceId, ZENSKILL_SOURCE_SLUG, 'daily_review', {})
  const goals = useMcpTool<GoalData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'goal_progress', { skill_id: 'zenskill-core' })
  const growth = useMcpTool<GrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'growth_dashboard', {})
  const memory = useMcpTool<MemoryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', { preview: 0 })
  const achieve = useMcpTool<AchieveData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'achievement_list', {})
  const collab = useMcpTool<CollabData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'collaboration_dashboard', {})
  const summary = useMcpTool<SummaryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'dashboard_summary', {})

  const d = useMemo(() => extractMcpJson(daily.data) as DailyReview | null, [daily.data])
  const g = useMemo(() => extractMcpJson(goals.data) as GoalData | null, [goals.data])
  const gr = useMemo(() => extractMcpJson(growth.data) as GrowthData | null, [growth.data])
  const me = useMemo(() => extractMcpJson(memory.data) as MemoryData | null, [memory.data])
  const ac = useMemo(() => extractMcpJson(achieve.data) as AchieveData | null, [achieve.data])
  const cl = useMemo(() => extractMcpJson(collab.data) as CollabData | null, [collab.data])
  const sm = useMemo(() => extractMcpJson(summary.data) as SummaryData | null, [summary.data])

  const core = (gr?.skills ?? []).find((s) => s.skill_id === 'zenskill-core')
  const levelLabel = core?.level ? t(`zenskill.skillGraph.level.${core.level}`, { defaultValue: core.level }) : '—'
  const dims = core?.scores ?? null
  const abilityAvg = dims
    ? Math.round(Object.values(dims).reduce((a, b) => a + (Number(b) || 0), 0) / Math.max(1, Object.keys(dims).length))
    : 0
  const memoryCount = useMemo(() => {
    const s = me?.stats ?? {}
    const sem = (s.semantic?.count as number | undefined) ?? (s.semantic?.total_facts as number | undefined) ?? 0
    return (s.working?.count ?? 0) + (s.episodic?.count ?? 0) + (typeof sem === 'number' ? sem : 0)
  }, [me])

  const completed = d?.actions?.completed ?? 0
  const processed = d?.inbox?.processed ?? 0
  const pending = d?.inbox?.pending ?? 0
  const habitsToday = d?.habits_today ?? 0
  const goalCount = g?.active?.length ?? 0
  const unlocked = ac?.count ?? d?.achievements?.unlocked ?? 0
  const totalBadges = ac?.total ?? d?.achievements?.total ?? 0
  const nodes = cl?.network?.node_count ?? 0
  const edges = cl?.network?.edge_count ?? 0
  const synergy = Math.round(cl?.synergy_score ?? 0)
  const cs = cl?.collab
  const cAgents = cs?.agents?.total ?? 0
  const cAgentsUsed = cs?.agents?.used ?? 0
  const cCallsToday = cs?.agents?.calls_today ?? 0
  const cSkills = cs?.skills?.installed ?? 0
  const cSessions = cs?.sessions?.count ?? 0

  /** 六步状态规则（数据驱动的唯一判据，不是推断） */
  const steps: Array<{ name: string; readout: string; state: StepState }> = [
    { name: '捕获', readout: `inbox ${processed + pending} 条`, state: processed + pending > 0 ? 'done' : 'idle' },
    { name: '澄清', readout: `已澄清 ${processed} 条`, state: processed > 0 ? 'done' : (pending > 0 ? 'active' : 'idle') },
    { name: '执行', readout: `完成 ${completed} 件`, state: completed > 0 ? 'done' : 'idle' },
    { name: '回顾', readout: '今日复盘可读', state: daily.error ? 'idle' : (completed > 0 || processed > 0 ? 'done' : 'active') },
    { name: '沉淀', readout: `累计 ${memoryCount} 条`, state: memoryCount > 0 ? 'done' : 'idle' },
    { name: '进化', readout: `成就 ${unlocked}/${totalBadges}`, state: unlocked > 0 ? 'done' : 'idle' },
  ]

  if (!workspaceId) {
    return <div className="p-6 text-[13px] text-neutral">未连接 ZenSkill 工作区。</div>
  }

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-4 p-4">
      <header>
        <h1 className="text-[19px] font-semibold text-foreground">协同 · 总览</h1>
        <p className="mt-1 text-[12px] text-neutral">
          人和助手各自长到哪了，这一轮走到了第几步。读数是今日的实况，不是估算。
        </p>
      </header>

      {/* C1 本轮六步 */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <Workflow className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">本轮六步</h2>
          <span className="text-[11px] text-neutral">捕获 → 澄清 → 执行 → 回顾 → 沉淀 → 进化</span>
        </div>
        {daily.loading && <p className="text-[12.5px] text-neutral">载入中…</p>}
        {daily.error && (
          <EmptyState title="读不到今日复盘" hint="daily_review 未返回；六步状态无法判定，稍后重试。" />
        )}
        {!daily.loading && !daily.error && (
          <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              {steps.map((s, i) => (
                <div key={s.name} className="flex items-start gap-2 rounded-[10px] border border-border px-3 py-2">
                  <span className="mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-border text-[10.5px] text-neutral">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-medium text-foreground">{s.name}</span>
                      <span className={`rounded-full px-1.5 py-[1px] text-[10.5px] ${STATE_CLASS[s.state]}`}>
                        {STATE_TEXT[s.state]}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral">{s.readout}</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] text-neutral">
              状态按今日读数判定（捕获=有 inbox，澄清=已澄清，执行=已完成行动，回顾=有素材且复盘可读，沉淀=记忆库有内容，进化=已解锁成就）。
            </p>
          </>
        )}
      </section>

      {/* C2 你的成长 / C3 它的成长 */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-[14px] border border-border bg-card p-4">
          <div className="mb-2 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-accent" />
            <h2 className="text-[13.5px] font-semibold text-foreground">你的成长</h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { k: '活跃目标', v: String(goalCount), note: 'goal_progress' },
              { k: '今日习惯', v: String(habitsToday), note: 'daily_review' },
              { k: '今日完成', v: String(completed), note: 'action_done 计数' },
              { k: '记忆沉淀', v: String(memoryCount), note: '累计（今日新增未接）' },
            ].map(({ k, v, note }) => (
              <div key={k} className="rounded-[10px] border border-border p-3">
                <div className="text-[11px] text-neutral">{k}</div>
                <div className="text-[19px] font-semibold text-foreground">{v}</div>
                <div className="text-[10.5px] text-neutral">{note}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[14px] border border-border bg-card p-4">
          <div className="mb-2 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent" />
            <h2 className="text-[13.5px] font-semibold text-foreground">它的成长</h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { k: '境界', v: levelLabel, note: 'growth_dashboard' },
              { k: '能力均分', v: String(abilityAvg), note: '五维平均' },
              { k: '记忆', v: String(memoryCount), note: '三层合计' },
              { k: '成就', v: `${unlocked}/${totalBadges}`, note: 'achievement_list' },
            ].map(({ k, v, note }) => (
              <div key={k} className="rounded-[10px] border border-border p-3">
                <div className="text-[11px] text-neutral">{k}</div>
                <div className="text-[19px] font-semibold text-foreground">{v}</div>
                <div className="text-[10.5px] text-neutral">{note}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* C4 双向循环 */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <ArrowRight className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">双向循环</h2>
          <span className="text-[11px] text-neutral">投入 → 能力 → 回馈</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[150px] flex-1 rounded-[10px] border border-border p-3">
            <div className="text-[11px] text-neutral">投入</div>
            <div className="text-[19px] font-semibold text-foreground">{completed}</div>
            <div className="text-[10.5px] text-neutral">今日完成的任务与复盘</div>
          </div>
          <ChevronRight className="hidden h-4 w-4 text-neutral md:block" />
          <div className="min-w-[150px] flex-1 rounded-[10px] border border-border p-3">
            <div className="text-[11px] text-neutral">能力</div>
            <div className="text-[19px] font-semibold text-foreground">{abilityAvg}</div>
            <div className="text-[10.5px] text-neutral">五维均分 · 境界 {levelLabel}</div>
          </div>
          <ChevronRight className="hidden h-4 w-4 text-neutral md:block" />
          <div className="min-w-[150px] flex-1 rounded-[10px] border border-border p-3">
            <div className="text-[11px] text-neutral">回馈</div>
            <div className="text-[19px] font-semibold text-foreground">{sm?.today_insights ?? 0}</div>
            <div className="text-[10.5px] text-neutral">今日洞察 · 用来给更好的建议</div>
          </div>
        </div>
      </section>

      {/* C5 集群一行 */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <Boxes className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">集群一行</h2>
          <span className="text-[11px] text-neutral">会话 {cSessions} · 技能 {cSkills} · Agent {cAgents}（用 {cAgentsUsed}）· 今日调用 {cCallsToday}</span>
        </div>
        <p className="text-[12px] text-neutral">
          集群读数来自实际存储：会话索引 {cSessions} 条、已装技能 {cSkills} 个、团队 Agent {cAgents} 个（用过 {cAgentsUsed} 个）、今日调用 {cCallsToday} 次。
        </p>
        {nodes === 0 ? (
          <p className="mt-2 text-[11.5px] text-neutral">
            技能图谱节点 0（需 `zenskill graph register` 注册后才有的流转边 {edges} 条、协同分 {synergy}）——这一行是图谱口径，上面那行才是集群口径，两者不互相顶替。
          </p>
        ) : (
          <p className="mt-2 text-[11.5px] text-neutral">图谱已注册：{nodes} 个节点、{edges} 条流转边，协同分 {synergy}。</p>
        )}
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => navigate('zenskill/skill-graph' as Route)}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-accent hover:bg-accent/10">
            看流转（技能图谱）
          </button>
          <button type="button" onClick={() => navigate('zenskill/zenloop' as Route)}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-neutral hover:bg-muted">
            看回路运行
          </button>
        </div>
      </section>
    </div>
  )
}
