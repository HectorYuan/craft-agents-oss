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
import { Network, Users, FileCode2, Send, PlugZap, Trash2, Pencil } from 'lucide-react'
import { navigate, routes, type Route } from '@/lib/navigate'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'

interface CollabData {
  network?: { node_count?: number; edge_count?: number }
  synergy_score?: number
  health?: { level?: string; overall_score?: number }
}
interface InsightsData { count?: number; insights?: Array<{ type?: string }> }
interface TeamAgent { slug: string; name: string; model: string; description: string; updated: string; path: string
  uses?: number; lastUsedAt?: string | null }
interface TeamRecent { slug?: string; name?: string; uses?: number; lastUsedAt?: string | null }
interface TeamList { count?: number; dir?: string; usagePath?: string; items?: TeamAgent[]; recent?: TeamRecent | null }
interface SaveRes { success?: boolean; error?: string; hint?: string; field?: string; slug?: string
  readback?: { bytes?: number; sha256?: string; prompt_chars?: number } }

interface Props { workspaceId?: string }

const EMPTY_FORM = { name: '', model: '', description: '', prompt: '' }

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
  const recent = tl?.recent ?? null
  const totalUses = agents.reduce((n, a) => n + (a.uses ?? 0), 0)
  const usedAgents = agents.filter((a) => (a.uses ?? 0) > 0).length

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

  const openChat = useCallback((a: TeamAgent) => {
    const lines = [`以「${a.name}」身份工作。`]
    if (a.description) lines.push(`职责：${a.description}`)
    navigate(routes.action.newSession({ name: a.name, input: lines.join('\n'), send: false, agent: a.slug }))
    toast.success(`已为 ${a.name} 开新会话`, {
      description: '该定义已作为 system 提示词段挂进新会话（不占对话轮次）',
    })
  }, [])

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
            <span className="text-[11px] text-neutral">{agents.length} 条 · 用过 {usedAgents} 条 / 共 {totalUses} 次</span>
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
                    {' · '}
                    {(a.uses ?? 0) > 0
                      ? `用过 ${a.uses} 次 · 最近 ${a.lastUsedAt || '—'}`
                      : '未用过'}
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
          <span className="text-[11px] text-neutral">行内「纸飞机」= 用定义开新会话（system 级）</span>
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
          点了行内纸飞机：建新会话时带定义标识（会话名＝定义名），运行时把该定义挂成 system 提示词段——不占对话轮次、
          不会被后续消息挤掉；首条消息只放开场说明，正文不重复塞进对话。定义文件改了，下一条消息即生效。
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
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border px-2.5 py-1.5 text-[11px]">
          <span className="text-neutral">最近调用</span>
          {recent ? (
            <>
              <span className="font-medium text-foreground">{recent.name}</span>
              <span className="text-neutral">{recent.uses} 次 · {recent.lastUsedAt}</span>
            </>
          ) : (
            <span className="text-neutral">还没有调用记录——列表里点「纸飞机」用定义开一次会话即计数</span>
          )}
        </div>
        <p className="mt-2 text-[10.5px] text-neutral">
          计量落 <code className="rounded bg-muted px-1 text-[10px]">{tl?.usagePath ?? '~/.zenskill/team/usage.jsonl'}</code>
          （追加式，一次会话一条；建会话即计数，与是否发消息无关）。
        </p>
      </section>
    </div>
  )
}
