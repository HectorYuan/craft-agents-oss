/**
 * AssistantSettingsPage — 助手 · 设定（D4.2 设计页 `assistant`，5 件）
 *
 * 交互形态照手写高保真（`docs/design/source/zenskill-hifi-prototype-v4_2.html` 的「设定」页）：
 *   身份卡 → 人格三段 → 资产四格 → MBTI（对你）→ 工具箱 + 关系 → 来源与版本
 * 能力只接既有实现，不新造读数：
 *   growth_dashboard（境界 / 技能数）、memory_layers_stats（记忆条数）、
 *   habit_automation(list)（自动化条数）、persona_mode（口吻，可写）、
 *   progression_mode（主动度，可写）。
 *
 * 与设计稿的三处**已知差异**（属于能力缺口，不假装已实现）：
 *   1. 陪伴天数：现有 MCP 无该读数 ⇒ 显「—」并标注未接入；
 *   2. 会话数：无会话计数工具 ⇒ 空态 + 跳会话列表；
 *   3. MBTI 推断：未落库 ⇒ 空态 + 跳画像页（设计本义也是「去画像页改」）。
 *   另：persona 只改口吻、**不改称呼** ⇒ 称呼行固定「智能体」并注明。
 */
import React, { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  Sparkles, ShieldCheck, Boxes, Brain, Store, Repeat, ChevronRight, MessageSquare, Gauge,
} from 'lucide-react'
import { navigate, routes, type Route } from '@/lib/navigate'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'

interface SkillRow { skill_id?: string; level?: string }
interface GrowthData { count?: number; skills?: SkillRow[] }
interface SummaryData { sessions_total?: number; today_sessions?: number; companion_days?: number; companion_since?: string | null }
interface MemoryStats {
  working?: { count?: number }
  episodic?: { count?: number }
  semantic?: Record<string, unknown>
}
interface MemoryData {
  stats?: MemoryStats
  /** 今日新增（本地零点切分）；L3 语义无写入时间 ⇒ null */
  added_today?: { working?: number; episodic?: number; semantic?: number | null }
}
interface AutomData { ok?: boolean; items?: Array<{ automation?: Record<string, unknown> }>; message?: string }
interface PersonaMode { id?: string; name?: string; pronoun?: string; voice?: string }
interface PersonaData { mode?: string; mode_name?: string; modes?: PersonaMode[] }
interface ProgData { mode?: string }

interface Props { workspaceId?: string }

/** 主动度三档（引擎枚举）：active / quiet / ritual_only */
const PROG_LABELS: Record<string, string> = {
  active: '主动',
  quiet: '安静',
  ritual_only: '仅仪式',
}

/** 只读边界三条（与高保真身份卡的三枚 tag 一致；来源=人格约束，不在本页改） */
const BOUNDARIES = ['先证据后结论', '不越界', '可核验']

const PRINCIPLE_LINES = [
  '不编造：没读到的不写，没跑过的不说通过',
  '不越界：真实数据、权限、对外承诺只提议不执行',
  '不可逆操作：先备份或先问',
]

const EmptyState: React.FC<{ title: string; hint: string; action?: { label: string; onClick: () => void } }> = ({
  title, hint, action,
}) => (
  <div className="flex flex-col items-start gap-1 rounded-[10px] border border-dashed border-border px-3 py-3">
    <span className="text-[12.5px] font-medium text-foreground">{title}</span>
    <span className="text-[11.5px] text-neutral">{hint}</span>
    {action && (
      <button type="button" onClick={action.onClick}
              className="mt-1 rounded-md border border-border px-2 py-[3px] text-[11.5px] text-accent hover:bg-accent/10">
        {action.label}
      </button>
    )}
  </div>
)

const SectionCard: React.FC<{ title: React.ReactNode; icon: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode }> = ({
  title, icon, aside, children,
}) => (
  <section className="rounded-[14px] border border-border bg-card p-4">
    <div className="mb-2 flex items-center gap-2">
      {icon}
      <h2 className="text-[13.5px] font-semibold text-foreground">{title}</h2>
      {aside && <span className="text-[11px] text-neutral">{aside}</span>}
    </div>
    {children}
  </section>
)

export const AssistantSettingsPage: React.FC<Props> = ({ workspaceId }) => {
  const { t } = useTranslation()
  const growth = useMcpTool<GrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'growth_dashboard', {})
  const memory = useMcpTool<MemoryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', { preview: 0 })
  const autom = useMcpTool<AutomData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'habit_automation', { action: 'list' })
  const persona = useMcpTool<PersonaData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'persona_mode', { action: 'status' })
  const summary = useMcpTool<SummaryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'dashboard_summary', {})
  const prog = useMcpTool<ProgData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'progression_mode', {})
  const [busy, setBusy] = useState<string | null>(null)
  const [showSnapshot, setShowSnapshot] = useState(false)

  const growthData = useMemo(() => extractMcpJson(growth.data) as GrowthData | null, [growth.data])
  const memData = useMemo(() => extractMcpJson(memory.data) as MemoryData | null, [memory.data])
  const automData = useMemo(() => extractMcpJson(autom.data) as AutomData | null, [autom.data])
  const personaData = useMemo(() => extractMcpJson(persona.data) as PersonaData | null, [persona.data])
  const progData = useMemo(() => extractMcpJson(prog.data) as ProgData | null, [prog.data])

  const level = (growthData?.skills ?? [])
    .find((s) => s.skill_id === 'zenskill-core')?.level ?? ''
  const levelLabel = level ? t(`zenskill.skillGraph.level.${level}`, { defaultValue: level }) : ''
  const skillCount = growthData?.count ?? 0
  const memoryCount = useMemo(() => {
    const s = memData?.stats ?? {}
    const semantic = (s.semantic?.count as number | undefined)
      ?? (s.semantic?.total_facts as number | undefined)
      ?? (s.semantic?.triples as number | undefined)
      ?? 0
    return (s.working?.count ?? 0) + (s.episodic?.count ?? 0) + (typeof semantic === 'number' ? semantic : 0)
  }, [memData])
  // 今日新增 = L1 + L2（L3 无写入时间，不算进来，避免把总数冒充增量）
  const addedToday = (memData?.added_today?.working ?? 0) + (memData?.added_today?.episodic ?? 0)
  const automCount = (automData?.items ?? []).filter(
    (i) => Object.keys(i.automation ?? {}).length > 0,
  ).length

  const runTool = useCallback(async (tool: string, args: Record<string, unknown>, okMsg: string) => {
    if (!workspaceId) return false
    setBusy(tool)
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, tool, args)
      const data = extractMcpJson(result) as { ok?: boolean; success?: boolean; message?: string } | null
      if (data?.ok === false || data?.success === false) {
        toast.error(t('zenskill.toast.toolFailed'), { description: data.message })
        return false
      }
      toast.success(okMsg)
      return true
    } catch {
      toast.error(t('zenskill.toast.toolFailed'))
      return false
    } finally {
      setBusy(null)
    }
  }, [workspaceId, t])

  const go = (route: Route) => navigate(route)

  if (!workspaceId) {
    return <div className="p-6 text-[13px] text-neutral">未连接 ZenSkill 工作区。</div>
  }

  const slow = growth.loading || memory.loading || persona.loading
  const sm2 = useMemo(() => extractMcpJson(summary.data) as SummaryData | null, [summary.data])
  const companionDays = sm2?.companion_days ?? 0
  const sessionsTotal = sm2?.sessions_total ?? 0

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-4 p-4">
      {/* 页头：与高保真一致的两枚动作 */}
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-[19px] font-semibold text-foreground">{t('zenskill.assistant.title')}</h1>
          <p className="mt-1 text-[12px] text-neutral">
            智能体的身份、边界与能力范围。这一页决定它怎么和你说话。
          </p>
        </div>
        <button type="button" onClick={() => setShowSnapshot((v) => !v)}
                className="rounded-md border border-border px-2.5 py-1 text-[12px] text-foreground hover:bg-muted">
          {showSnapshot ? '收起设定快照' : '查看设定快照'}
        </button>
      </header>

      {/* C1 身份卡 */}
      <section className="rounded-[14px] border border-border bg-card p-4"
               style={{ background: 'linear-gradient(160deg, color-mix(in oklch, var(--accent) 6%, var(--card)), var(--card))' }}>
        <div className="flex items-center gap-4">
          <div className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-full bg-accent text-white">
            <Sparkles className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[18px] font-semibold text-foreground">智能体</span>
              {levelLabel && (
                <span className="rounded-full bg-accent/12 px-2 py-[2px] text-[11px] text-accent">{levelLabel}</span>
              )}
            </div>
            <p className="mt-1 text-[11.5px] text-neutral">
              常驻助手 · 本地运行 · 记忆 {slow ? '…' : memoryCount} 条 · 技能 {slow ? '…' : skillCount} 个 · 已陪伴 {summary.loading ? '…' : companionDays} 天 · 会话 {summary.loading ? '…' : sessionsTotal} 段
            </p>
            <div className="mt-2 flex flex-wrap gap-[6px]">
              {BOUNDARIES.map((b) => (
                <span key={b} className="rounded-full border border-border px-2 py-[1px] text-[11px] text-neutral">{b}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* C2 人格三段：口吻 / 主动度 / 边界（前两段就地改即存） */}
      <SectionCard title="人格三段" icon={<Gauge className="h-4 w-4 text-accent" />}
                   aside="口吻与主动度改完即存；边界只读">
        <div className="mb-3">
          <div className="mb-1 flex items-baseline gap-2">
            <span className="text-[12px] font-medium text-foreground">口吻</span>
            <span className="text-[11px] text-neutral">来源 persona.json</span>
          </div>
          {(personaData?.modes ?? []).length === 0 && (
            <EmptyState title="读不到人称模式" hint="persona_mode 未返回模式表；稍后重试或检查引擎是否可用。" />
          )}
          <div className="flex flex-wrap gap-2">
            {(personaData?.modes ?? []).map((m) => {
              const on = (personaData?.mode ?? '') === (m.id ?? '')
              return (
                <button key={m.id} type="button" disabled={busy === 'persona_mode'}
                        onClick={() => void runTool('persona_mode', { action: 'set', mode: m.id }, `口吻已切到「${m.name}」`)}
                        className={`rounded-md border px-2.5 py-1 text-[12px] disabled:opacity-50 ${
                          on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-neutral hover:bg-muted'}`}>
                  {m.name}{m.pronoun ? ` · ${m.pronoun}` : ''}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mb-3">
          <div className="mb-1 flex items-baseline gap-2">
            <span className="text-[12px] font-medium text-foreground">主动度</span>
            <span className="text-[11px] text-neutral">建议推送的强度 · progression_mode</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.keys(PROG_LABELS).map((m) => {
              const on = (progData?.mode ?? '') === m
              return (
                <button key={m} type="button" disabled={busy === 'progression_mode'}
                        onClick={() => void runTool('progression_mode', { mode: m }, `主动度已切到「${PROG_LABELS[m]}」`)}
                        className={`rounded-md border px-2.5 py-1 text-[12px] disabled:opacity-50 ${
                          on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-neutral hover:bg-muted'}`}>
                  {PROG_LABELS[m]}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-baseline gap-2">
            <span className="text-[12px] font-medium text-foreground">边界</span>
            <span className="text-[11px] text-neutral">只读</span>
          </div>
          {PRINCIPLE_LINES.map((l) => (
            <div key={l} className="flex items-start gap-2 py-[3px]">
              <ShieldCheck className="mt-[2px] h-3 w-3 shrink-0 text-neutral" />
              <span className="text-[11.5px] text-neutral">{l}</span>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* C3 资产四格 */}
      <SectionCard title="资产" icon={<Boxes className="h-4 w-4 text-accent" />} aside="点数字去看">
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => go('zenskill/memory' as Route)}
                  className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
            <div className="flex items-center gap-1 text-[11px] text-neutral"><Brain className="h-3 w-3" />记忆</div>
            <div className="text-[19px] font-semibold text-foreground">
              {slow ? '…' : memoryCount}
              <span className="ml-1 text-[10.5px] font-normal text-neutral">
                {slow ? '' : addedToday > 0 ? `今日 +${addedToday}` : '今日 +0'}
              </span>
            </div>
          </button>
          <button type="button" onClick={() => go('zenskill/skill-market' as Route)}
                  className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
            <div className="flex items-center gap-1 text-[11px] text-neutral"><Store className="h-3 w-3" />技能</div>
            <div className="text-[19px] font-semibold text-foreground">{slow ? '…' : skillCount}</div>
          </button>
          <div className="rounded-[10px] border border-dashed border-border p-3">
            <div className="flex items-center gap-1 text-[11px] text-neutral"><Repeat className="h-3 w-3" />自动化</div>
            <div className="text-[19px] font-semibold text-foreground">{slow ? '…' : automCount}</div>
            <div className="text-[10.5px] text-neutral">习惯自动化 · 无独立页可跳</div>
          </div>
          <button type="button" onClick={() => go(routes.view.allSessions())}
                  className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
            <div className="flex items-center gap-1 text-[11px] text-neutral"><MessageSquare className="h-3 w-3" />会话</div>
            <div className="text-[19px] font-semibold text-neutral">—</div>
            <div className="text-[10.5px] text-neutral">无计数工具 · 点进列表自数</div>
          </button>
        </div>
      </SectionCard>

      {/* C4 MBTI（对你） */}
      <SectionCard title="MBTI 倾向（对你）" icon={<Sparkles className="h-4 w-4 text-accent" />}
                   aside="推断 · 与助手设定分开">
        <EmptyState
          title="还没有对你的类型推断"
          hint="这一项要画像推断落库才有读数；现有实现未落库，不编造四分位。可到画像页手动认定。"
          action={{ label: '去画像页设定 →', onClick: () => go('zenskill/profile' as Route) }} />
      </SectionCard>

      {/* C5 工具箱 + 关系 */}
      <SectionCard title="工具箱与关系" icon={<Gauge className="h-4 w-4 text-accent" />} aside="工具按需加载">
        <div className="mb-3">
          <div className="mb-1 text-[11.5px] text-neutral">工具入口（本页只露 6 个；全量工具经 MCP 按需加载）</div>
          <div className="flex flex-wrap gap-[6px]">
            {['行动', '记忆', '循环', '技能', '飞书', '浏览器'].map((tag) => (
              <span key={tag} className="rounded-full border border-border px-2 py-[1px] text-[11px] text-neutral">{tag}</span>
            ))}
          </div>
        </div>
        <div className="border-t border-border pt-2">
          {[
            { k: '称呼', v: '智能体', note: '现有实现里称呼固定，口吻可换' },
            { k: '主动度', v: PROG_LABELS[progData?.mode ?? ''] ?? '—', note: '在上面「人格三段」可改' },
            { k: '确认阈值', v: '不可逆先问', note: '只读，来自边界三条' },
          ].map(({ k, v, note }) => (
            <div key={k} className="flex items-baseline gap-2 py-[5px]">
              <span className="w-[44px] shrink-0 text-[11.5px] text-neutral">{k}</span>
              <span className="text-[12.5px] text-foreground">{v}</span>
              <span className="text-[10.5px] text-neutral">{note}</span>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* 来源与版本（高保真右下角那张卡） */}
      {showSnapshot && (
        <SectionCard title="设定快照与来源" icon={<ChevronRight className="h-4 w-4 text-accent" />}
                     aside="只读 · 回滚走文件">
          <pre className="whitespace-pre-wrap rounded-[10px] border border-border bg-muted/40 p-3 text-[11.5px] leading-[1.9] text-neutral">
{[
  `口吻        ${personaData?.mode_name ?? personaData?.mode ?? '—'}（来源 ~/.zenskill/persona.json）`,
  `主动度      ${PROG_LABELS[progData?.mode ?? ''] ?? '—'}（来源 progression 状态）`,
  `称呼        智能体（固定，不随口吻变化）`,
  `境界        ${levelLabel || '—'}（来源 growth_dashboard · zenskill-core）`,
  `记忆        ${memoryCount} 条（今日 +${addedToday}，来源 memory_layers_stats.added_today）`,
  `技能        ${skillCount} 个（来源 growth_dashboard）`,
  `自动化      ${automCount} 条（来源 habit_automation list）`,
  `陪伴        ${companionDays} 天（自 ${sm2?.companion_since ?? '—'} 首段会话，来源 dashboard_summary.companion_days）`,
  `会话        ${sessionsTotal} 段（今日 ${sm2?.today_sessions ?? 0}，来源 dashboard_summary.sessions_total）`,
  `未接入      MBTI 推断`,
].join('\n')}
          </pre>
        </SectionCard>
      )}
    </div>
  )
}
