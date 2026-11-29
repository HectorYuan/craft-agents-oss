/**
 * CollabClusterPage — 协同 · 集群（D4.2 设计页 `collab-cluster`，5 件）
 *
 * **设计先行页**：C1 是真读数（collaboration_dashboard + collaboration_insights）；
 * C2–C5 的 Agent 定义存储（`.team/agents`）与「保存→对话→复用」链路在现有实现里不存在
 * （实查 `zenskill/` 与 electron `src` 均无），因此这四件按设计说明呈现：
 * 写清要有什么行、什么字段、什么约束、失败怎么处理，但**不放可编辑控件**——
 * 放一个点了不落盘的输入框，才是真的假实现。
 *
 * 能力接入口（现有）：`collaboration_bootstrap`（图谱注册，幂等，写）。
 * 待新增能力（已记档，需拍板）：`team_agents_list` / `team_agent_save`。
 */
import React, { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Network, Users, FileCode2, Send, PlugZap, Info } from 'lucide-react'
import { navigate, routes, type Route } from '@/lib/navigate'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'

interface CollabData {
  network?: { node_count?: number; edge_count?: number }
  synergy_score?: number
  health?: { level?: string; overall_score?: number }
}
interface InsightsData { count?: number; insights?: Array<{ type?: string }> }

interface Props { workspaceId?: string }

const DesignOnly: React.FC<{ title: string; points: string[] }> = ({ title, points }) => (
  <div className="flex flex-col gap-1 rounded-[10px] border border-dashed border-border px-3 py-3">
    <div className="flex items-center gap-2">
      <span className="rounded-full bg-muted px-1.5 py-[1px] text-[10.5px] text-neutral">设计先行 · 未接</span>
      <span className="text-[12.5px] font-medium text-foreground">{title}</span>
    </div>
    {points.map((p) => (
      <div key={p} className="flex items-start gap-2">
        <Info className="mt-[3px] h-3 w-3 shrink-0 text-neutral" />
        <span className="text-[11.5px] leading-[1.8] text-neutral">{p}</span>
      </div>
    ))}
  </div>
)

export const CollabClusterPage: React.FC<Props> = ({ workspaceId }) => {
  const { t } = useTranslation()
  const collab = useMcpTool<CollabData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'collaboration_dashboard', {})
  const insights = useMcpTool<InsightsData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'collaboration_insights', {})
  const [busy, setBusy] = useState(false)

  const cl = useMemo(() => extractMcpJson(collab.data) as CollabData | null, [collab.data])
  const ins = useMemo(() => extractMcpJson(insights.data) as InsightsData | null, [insights.data])

  const nodes = cl?.network?.node_count ?? 0
  const edges = cl?.network?.edge_count ?? 0
  const synergy = Math.round(cl?.synergy_score ?? 0)
  const conflicts = (ins?.insights ?? []).length

  const bootstrap = useCallback(async () => {
    if (!workspaceId) return
    setBusy(true)
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'collaboration_bootstrap', {})
      const data = extractMcpJson(result) as { ok?: boolean; message?: string } | null
      if (data?.ok === false) {
        toast.error(t('zenskill.toast.toolFailed'), { description: data.message })
        return
      }
      toast.success('图谱已注册', { description: data?.message ?? '节点与关系已写入，稍后读数会刷新' })
    } catch {
      toast.error(t('zenskill.toast.toolFailed'))
    } finally {
      setBusy(false)
    }
  }, [workspaceId, t])

  if (!workspaceId) {
    return <div className="p-6 text-[13px] text-neutral">未连接 ZenSkill 工作区。</div>
  }

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-4 p-4">
      <header>
        <h1 className="text-[19px] font-semibold text-foreground">{t('zenskill.collabCluster.title')}</h1>
        <p className="mt-1 text-[12px] text-neutral">
          集群是技能与智能体之间的流转网络。节点与边是真读数；Agent 定义这一段设计先行，等存储接入后即可用。
        </p>
      </header>

      {/* C1 KPI ×4 */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-accent" />
            <h2 className="text-[13.5px] font-semibold text-foreground">集群读数</h2>
          </div>
          {nodes === 0 && (
            <button type="button" disabled={busy} onClick={() => void bootstrap()}
                    className="rounded-md border border-border px-2.5 py-1 text-[12px] text-accent hover:bg-accent/10 disabled:opacity-50">
              {busy ? '注册中…' : '注册图谱'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { k: '协同分', v: String(synergy), note: '0–100 · synergy_score' },
            { k: '节点', v: String(nodes), note: '技能图谱节点' },
            { k: '流转', v: String(edges), note: '关系边数' },
            { k: '冲突', v: String(conflicts), note: '跨技能洞察中的冲突项' },
          ].map(({ k, v, note }) => (
            <div key={k} className="rounded-[10px] border border-border p-3">
              <div className="text-[11px] text-neutral">{k}</div>
              <div className="text-[19px] font-semibold text-foreground">{v}</div>
              <div className="text-[10.5px] text-neutral">{note}</div>
            </div>
          ))}
        </div>
        {nodes === 0 && (
          <p className="mt-2 text-[10.5px] text-neutral">
            图谱未注册时，节点/流转/协同分都是 0 —— 这是「没导」，不是「没协同」。点右上「注册图谱」跑一次幂等引导即可。
          </p>
        )}
      </section>

      {/* C2 Agent 列表（设计说明） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <Users className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">Agent 列表</h2>
          <span className="text-[11px] text-neutral">6 行 + 创建 · 职责/状态</span>
        </div>
        <div className="mb-2 rounded-[10px] border border-border px-3 py-4 text-center empty">
          <div className="emptyTitle text-[12.5px] font-medium text-foreground">还没有 Agent 定义</div>
          <div className="emptyHint mt-1 text-[11.5px] text-neutral">
            定义存在 <code className="rounded bg-muted px-1">.team/agents/&lt;slug&gt;.md</code>，存储接入后这里会出现「新建第一个 Agent」。
          </div>
        </div>
        <DesignOnly title="列表形态（待 Agent 存储接入）" points={[
          '每行：名称 · 一句话职责 · 状态（就绪 / 忙）· 最近一次调用',
          '行尾动作：编辑（改定义）、对话（用这条定义开一次会话）',
          '空态：没有任何定义时，显示「新建第一个 Agent」而不是空白表',
          '数据来源（计划）：.team/agents/<slug>.md 的 frontmatter + 正文',
        ]} />
      </section>

      {/* C3 定义编辑（设计说明） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">定义编辑</h2>
          <span className="text-[11px] text-neutral">名称 / 模型 / 系统提示词</span>
        </div>
        <DesignOnly title="字段与约束（不放可编辑控件，避免假保存）" points={[
          '三个字段：名称（唯一）、模型（从现有 llmConnections 里选）、系统提示词（多行）',
          '约束：提示词不得为空；名称冲突就地提示，不静默覆盖同名文件',
          '保存语义：写入 .team/agents/<slug>.md，写后读回一次再报「已保存」',
        ]} />
      </section>

      {/* C4 保存 · 对话（设计说明） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <Send className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">保存 · 对话</h2>
          <span className="text-[11px] text-neutral">写入后复用</span>
        </div>
        <DesignOnly title="保存后的两步（待存储接入）" points={[
          '保存成功 → 该定义进入可选项，下次创建会话时直接可选，不用再配一遍',
          '对话 = 用该定义开一次会话（复用现有 newSession 路由，不新造对话器）',
          '失败 → 草稿留在本页，不写半条定义；错误信息带出具体字段',
        ]} />
      </section>

      {/* C5 复用与接入（真实入口 + 未接项） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <PlugZap className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">复用与接入</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigate(routes.view.projects())}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-accent hover:bg-accent/10">
            在项目里用
          </button>
          <button type="button" onClick={() => navigate('zenskill/gtd' as Route)}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-accent hover:bg-accent/10">
            接进流程（行动）
          </button>
          <button type="button" onClick={() => navigate('zenskill/skill-graph' as Route)}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-neutral hover:bg-muted">
            看图谱
          </button>
        </div>
        <p className="mt-2 text-[10.5px] text-neutral">
          「最近调用 N 次」与「就绪 / 需配置」两枚状态要等 Agent 存储接入才有读数；现在点上面三个入口都是真实跳转。
        </p>
      </section>
    </div>
  )
}
