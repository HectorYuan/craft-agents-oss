/**
 * CollabClusterPage — 协同 · 集群（D4.2 页 `collab-cluster`，5 件）
 *
 * 能力已接：`team_agents_list` / `team_agent_save` / `team_agent_delete`
 * （引擎侧 `zenskill/systems/team/agent_store.py`，定义落 `~/.zenskill/team/agents/*.md`）。
 * 仍部分：C4「用定义开对话」——会话侧还选不到定义，先给「去会话列表」这个真实跳转。
 */
import React, { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Network, Users, FileCode2, Send, PlugZap, Trash2, Pencil, Info } from 'lucide-react'
import { navigate, routes, type Route } from '@/lib/navigate'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'

interface CollabData {
  network?: { node_count?: number; edge_count?: number }
  synergy_score?: number
  health?: { level?: string; overall_score?: number }
}
interface InsightsData { count?: number; insights?: Array<{ type?: string }> }
interface TeamAgent { slug: string; name: string; model: string; description: string; updated: string; path: string }
interface TeamList { count?: number; dir?: string; items?: TeamAgent[] }
interface SaveRes { success?: boolean; error?: string; hint?: string; field?: string; slug?: string
  readback?: { bytes?: number; sha256?: string; prompt_chars?: number } }

interface Props { workspaceId?: string }

const EMPTY_FORM = { name: '', model: '', description: '', prompt: '' }

const DesignOnly: React.FC<{ title: string; points: string[] }> = ({ title, points }) => (
  <div className="flex flex-col gap-1 rounded-[10px] border border-dashed border-border px-3 py-3">
    <div className="flex items-center gap-2">
      <span className="rounded-full bg-muted px-1.5 py-[1px] text-[10.5px] text-neutral">未接</span>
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
  const team = useMcpTool<TeamList>(workspaceId, ZENSKILL_SOURCE_SLUG, 'team_agents_list', {})
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [editing, setEditing] = useState<string | null>(null)
  const [err, setErr] = useState<{ msg: string; hint?: string } | null>(null)

  const cl = useMemo(() => extractMcpJson(collab.data) as CollabData | null, [collab.data])
  const ins = useMemo(() => extractMcpJson(insights.data) as InsightsData | null, [insights.data])
  const tl = useMemo(() => extractMcpJson(team.data) as TeamList | null, [team.data])

  const nodes = cl?.network?.node_count ?? 0
  const edges = cl?.network?.edge_count ?? 0
  const synergy = Math.round(cl?.synergy_score ?? 0)
  const conflicts = (ins?.insights ?? []).length
  const agents = tl?.items ?? []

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
      toast.success('图谱已注册', { description: data?.message ?? '节点与关系已写入' })
      collab.refresh()
    } catch {
      toast.error(t('zenskill.toast.toolFailed'))
    } finally {
      setBusy(false)
    }
  }, [workspaceId, t, collab])

  const save = useCallback(async () => {
    if (!workspaceId) return
    setErr(null)
    setSaving(true)
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'team_agent_save', {
        name: form.name.trim(),
        model: form.model.trim(),
        description: form.description.trim(),
        system_prompt: form.prompt,
        slug: editing ?? '',
        overwrite: Boolean(editing),
      })
      const res = extractMcpJson(result) as SaveRes | null
      if (!res?.success) {
        setErr({ msg: res?.error ?? t('zenskill.toast.toolFailed'), hint: res?.hint })
        return
      }
      toast.success(`已保存 ${form.name.trim()}`, {
        description: `${res.slug} · ${res.readback?.bytes ?? 0} 字节 · sha ${res.readback?.sha256 ?? '—'}`,
      })
      setForm({ ...EMPTY_FORM })
      setEditing(null)
      team.refresh()
    } catch {
      setErr({ msg: t('zenskill.toast.toolFailed') })
    } finally {
      setSaving(false)
    }
  }, [workspaceId, form, editing, t, team])

  const remove = useCallback(async (slug: string, name: string) => {
    if (!workspaceId) return
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'team_agent_delete', { slug })
      const res = extractMcpJson(result) as SaveRes | null
      if (!res?.success) {
        toast.error(res?.error ?? t('zenskill.toast.toolFailed'))
        return
      }
      toast.success(`已删除 ${name}`)
      if (editing === slug) { setEditing(null); setForm({ ...EMPTY_FORM }) }
      team.refresh()
    } catch {
      toast.error(t('zenskill.toast.toolFailed'))
    }
  }, [workspaceId, editing, t, team])

  const openChat = useCallback(async (a: TeamAgent) => {
    let prompt = ''
    if (workspaceId) {
      try {
        const r = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'team_agent_get', { slug: a.slug })
        const got = extractMcpJson(r) as { system_prompt?: string } | null
        prompt = (got?.system_prompt ?? '').trim()
      } catch { /* 取不到正文就只带名称与职责，不编提示词 */ }
    }
    const lines = [`以「${a.name}」身份工作。`]
    if (a.description) lines.push(`职责：${a.description}`)
    if (prompt) lines.push('', '工作规则：', prompt)
    navigate(routes.action.newSession({ name: a.name, input: lines.join('\n'), send: false }))
    toast.success(`已为 ${a.name} 开新会话`, {
      description: prompt ? '定义正文已预填到首条消息，发送前可改' : '取不到定义正文，只带名称与职责',
    })
  }, [workspaceId])

  if (!workspaceId) {
    return <div className="p-6 text-[13px] text-neutral">未连接 ZenSkill 工作区。</div>
  }

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-4 p-4">
      <header>
        <h1 className="text-[19px] font-semibold text-foreground">{t('zenskill.collabCluster.title')}</h1>
        <p className="mt-1 text-[12px] text-neutral">
          集群是技能与智能体之间的流转网络。图谱读数是真值；Agent 定义存在
          <code className="mx-1 rounded bg-muted px-1 text-[11px]">{tl?.dir ?? '~/.zenskill/team/agents'}</code>
          下，一条一文件。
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

      {/* C2 Agent 列表（真列表） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-accent" />
            <h2 className="text-[13.5px] font-semibold text-foreground">Agent 列表</h2>
            <span className="text-[11px] text-neutral">{agents.length} 条 · 名称 / 职责 / 状态</span>
          </div>
          <button type="button" onClick={() => { setEditing(null); setForm({ ...EMPTY_FORM }) }}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-accent hover:bg-accent/10">
            新建 Agent
          </button>
        </div>
        {agents.length === 0 ? (
          <div className="rounded-[10px] border border-border px-3 py-4 text-center empty">
            <div className="emptyTitle text-[12.5px] font-medium text-foreground">还没有 Agent 定义</div>
            <div className="emptyHint mt-1 text-[11.5px] text-neutral">
              在下方「定义编辑」填名称与系统提示词，保存后会出现在这里。
            </div>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {agents.map((a) => (
              <div key={a.slug} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-medium text-foreground">{a.name}</span>
                  </div>
                  <div className="truncate text-[11.5px] text-neutral">
                    {a.description || '—'} · {a.model || '默认模型'} · {a.updated || '—'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" title="用这条定义开对话"
                          onClick={() => openChat(a)}
                          className="rounded p-1 text-neutral hover:bg-muted"><Send className="h-3.5 w-3.5" /></button>
                  <button type="button" title="编辑"
                          onClick={() => {
                            setEditing(a.slug)
                            setForm({ name: a.name, model: a.model, description: a.description, prompt: '' })
                            void (async () => {
                              const r = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'team_agent_get', { slug: a.slug })
                              const got = extractMcpJson(r) as { system_prompt?: string } | null
                              setForm((f) => ({ ...f, prompt: got?.system_prompt ?? '' }))
                            })()
                          }}
                          className="rounded p-1 text-neutral hover:bg-muted"><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" title="删除"
                          onClick={() => void remove(a.slug, a.name)}
                          className="rounded p-1 text-neutral hover:bg-muted"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* C3 定义编辑（真表单） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">定义编辑</h2>
          <span className="text-[11px] text-neutral">{editing ? `编辑 ${editing}` : '新建'}</span>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                 placeholder="名称（必填）"
                 className="rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px]" />
          <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })}
                 placeholder="模型（可空，空即默认）"
                 className="rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px]" />
        </div>
        <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
               placeholder="一句话职责（列表行显示）"
               className="mt-2 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px]" />
        <textarea value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })}
                  placeholder="系统提示词（必填）"
                  rows={4}
                  className="mt-2 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px] leading-[1.7]" />
        {err && (
          <div className="mt-2 rounded-md border border-destructive/40 px-2.5 py-1.5 text-[11.5px] text-destructive">
            {err.msg}{err.hint ? `（${err.hint}）` : ''}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <button type="button" disabled={saving} onClick={() => void save()}
                  className="rounded-md bg-accent px-3 py-1.5 text-[12px] text-white disabled:opacity-50">
            {saving ? '保存中…' : editing ? '保存修改' : '保存定义'}
          </button>
          {(form.name || form.prompt || editing) && (
            <button type="button" onClick={() => { setEditing(null); setForm({ ...EMPTY_FORM }); setErr(null) }}
                    className="rounded-md border border-border px-2.5 py-1.5 text-[12px] text-neutral">
              清空
            </button>
          )}
          <span className="text-[10.5px] text-neutral">保存会写盘并回读 sha256；同名默认不覆盖。</span>
        </div>
      </section>

      {/* C4 保存 · 对话（开场预填已接；system 级注入未接） */}
      <section className="rounded-[14px] border border-border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <Send className="h-4 w-4 text-accent" />
          <h2 className="text-[13.5px] font-semibold text-foreground">保存 · 对话</h2>
          <span className="text-[11px] text-neutral">列表行「纸飞机」= 用定义开新会话</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigate(routes.view.allSessions())}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-accent hover:bg-accent/10">
            去会话列表
          </button>
          <button type="button" onClick={() => navigate(routes.view.zenskillOverview())}
                  className="rounded-md border border-border px-2.5 py-1 text-[12px] text-neutral hover:bg-muted">
            回概览
          </button>
        </div>
        <p className="mt-2 text-[10.5px] leading-[1.8] text-neutral">
          点了行内纸飞机：取该定义的提示词正文 → 建一条新会话（会话名＝定义名）→ 正文预填进首条消息、不自动发送。
          这是「开场说明」级复用；要做到 system 级注入（定义不占对话轮次、不被后续上下文挤掉），需要会话创建参数带上定义标识，
          那条还没接。
        </p>
      </section>

      {/* C5 复用与接入 */}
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
          「最近调用 N 次」要等会话侧按定义建会话后才有读数；现在三条入口都是真实跳转。
        </p>
      </section>
    </div>
  )
}
