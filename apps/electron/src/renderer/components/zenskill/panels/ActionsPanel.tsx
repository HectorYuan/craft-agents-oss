/**
 * ActionsPanel — GTD next-action list extracted from ZenSkillDataPanel.
 *
 * compact variant (default): the JSX previously inlined in
 * ZenSkillDataPanel's GTD tab, with the confirm-to-delete interaction kept
 * intact (controlled via confirmDeleteId/onConfirmDeleteIdChange so the
 * parent can keep its existing state; uncontrolled otherwise).
 *
 * full variant (GtdWorkspace): pending/next/done status switch, priority
 * filter, grouping (none / by due date / by project), inline editing
 * (title + priority + due date via action_update), energy_required chips,
 * and an action_add form (title / priority + energy / due date + project /
 * contexts + repeat_rule), plus per-row schedule-to-calendar (calendar_add
 * with action_id) with a scheduled-state icon fed by scheduledDates.
 */
import React, { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAtomValue } from 'jotai'
import { ArrowRight, Bot, CalendarCheck, CalendarPlus, Check, Circle, CircleDashed, LayoutGrid, List, Pencil, Plus, Sprout, Trash2, X } from 'lucide-react'
import { EmptyState } from '../ui/EmptyState'
import { sessionMetaMapAtom } from '@/atoms/sessions'
import { navigate, routes } from '@/lib/navigate'
import { PRIORITY_COLOR, energyChipClass, parseIsoDate, weekKey, type GtdAction } from './types'
import { resolveActionSource } from '@/utils/project-session-meta'

export type ActionStatusFilter = 'pending' | 'next' | 'done'
export type ActionGroupMode = 'none' | 'due' | 'project'
export type ActionPriorityFilter = 'all' | 'P0' | 'P1' | 'P2' | 'P3'

export interface ActionsPanelProps {
  actions: GtdAction[]
  /** compact variant: recently-done actions rendered as a trailing list */
  doneActions?: GtdAction[]
  busyId?: string | null
  /** Rows to render before the "+N more" overflow line (default 8) */
  maxItems?: number
  /** compact variant: rows of doneActions to render (default 3) */
  doneMaxItems?: number
  variant?: 'compact' | 'full'
  showHeader?: boolean
  onDone?: (actionId: string) => void
  onMarkNext?: (actionId: string) => void
  onDelete?: (actionId: string) => void
  /** Confirm-to-delete state; controlled when onConfirmDeleteIdChange is provided */
  confirmDeleteId?: string | null
  onConfirmDeleteIdChange?: (id: string | null) => void
  /** full variant: status filter (controlled) */
  status?: ActionStatusFilter
  onStatusChange?: (status: ActionStatusFilter) => void
  /** full variant: action_add form submit */
  onAdd?: (input: {
    title: string
    priority: string
    dueDate: string
    energyRequired?: number
    projectId?: string
    /** raw comma-separated input ("@coding, @computer"); split into an array by the caller */
    contexts?: string
    repeatRule?: string
  }) => void
  addDisabled?: boolean
  statusLabels?: Partial<Record<ActionStatusFilter, string>>
  /** full variant: inline edit submit (action_update) */
  onEdit?: (input: { actionId: string; title: string; priority: string; dueDate: string }) => void
  editDisabled?: boolean
  /** full variant: project list for by-project grouping + the add-form project selector */
  projects?: { id: string; name: string }[]
  /** full variant pending view: suggested next actions rendered above the list */
  nextActions?: GtdAction[]
  /** full variant: schedule an action to the calendar (calendar_add with action_id) */
  onSchedule?: (input: { actionId: string; title: string; date: string }) => void
  /** full variant: action_id → scheduled calendar date; rows with an entry render a scheduled-state icon */
  scheduledDates?: Record<string, string>
  /** Z1: park an action into the incubating pool (incubating_add with action_id) */
  onParkToIncubating?: (input: { actionId: string; title: string }) => void
}

const STATUS_FILTERS: ActionStatusFilter[] = ['pending', 'next', 'done']
const GROUP_MODES: ActionGroupMode[] = ['none', 'due', 'project']
const PRIORITIES = ['P0', 'P1', 'P2', 'P3'] as const
/** Valid energy_required values (backend ENERGY_MAP: easy=3 / medium=5 / hard=8 / extreme=10) */
const ENERGY_LEVELS = [3, 5, 8, 10] as const
/** repeat_rule options for the action_add form (backend: daily/weekly/monthly auto-regenerate) */
const REPEAT_RULES = ['daily', 'weekly', 'monthly'] as const

type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'thisWeek' | 'later' | 'nodate'
const DUE_BUCKETS: DueBucket[] = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later', 'nodate']

function dueBucketOf(due: string | undefined, todayIso: string): DueBucket {
  if (!due) return 'nodate'
  const d = parseIsoDate(due)
  const t = parseIsoDate(todayIso)
  if (!d || !t) return 'nodate'
  if (d.getTime() < t.getTime()) return 'overdue'
  const diffDays = Math.round((d.getTime() - t.getTime()) / 86400000)
  if (diffDays <= 1) return diffDays === 1 ? 'tomorrow' : 'today'
  if (weekKey(d) === weekKey(t)) return 'thisWeek'
  return 'later'
}

interface ActionGroup {
  key: string
  label: string
  items: GtdAction[]
  danger?: boolean
}

function buildDueGroups(actions: GtdAction[], todayIso: string, labels: Record<DueBucket, string>): ActionGroup[] {
  const byBucket = new Map<DueBucket, GtdAction[]>()
  for (const a of actions) {
    const bucket = dueBucketOf(a.due_date, todayIso)
    const list = byBucket.get(bucket) ?? []
    list.push(a)
    byBucket.set(bucket, list)
  }
  return DUE_BUCKETS.filter((b) => (byBucket.get(b)?.length ?? 0) > 0).map((b) => ({
    key: b,
    label: labels[b],
    items: byBucket.get(b) ?? [],
    danger: b === 'overdue',
  }))
}

function buildProjectGroups(actions: GtdAction[], projects: { id: string; name: string }[], inboxLabel: string): ActionGroup[] {
  const groups: ActionGroup[] = []
  const inbox: GtdAction[] = []
  const projectIds = new Set(projects.map((p) => p.id))
  for (const p of projects) {
    const items = actions.filter((a) => a.project_id === p.id)
    if (items.length > 0) groups.push({ key: `project:${p.id}`, label: p.name, items })
  }
  for (const a of actions) {
    if (!a.project_id || !projectIds.has(a.project_id)) inbox.push(a)
  }
  if (inbox.length > 0) groups.push({ key: 'inbox', label: inboxLabel, items: inbox })
  return groups
}

export function ActionsPanel({
  actions,
  doneActions,
  busyId,
  maxItems = 8,
  doneMaxItems = 3,
  variant = 'compact',
  showHeader = true,
  onDone,
  onMarkNext,
  onDelete,
  confirmDeleteId,
  onConfirmDeleteIdChange,
  status,
  onStatusChange,
  onAdd,
  addDisabled,
  statusLabels,
  onEdit,
  editDisabled,
  projects,
  nextActions,
  onSchedule,
  scheduledDates,
  onParkToIncubating,
}: ActionsPanelProps) {
  const isFull = variant === 'full'
  const isDoneView = isFull && status === 'done'
  const { t } = useTranslation()

  // 会话状态回显：session labels 携带 gtd-action::<id>（Bot 派发时写入），
  // 按 actionId 聚合出运行中/总会话数，行内渲染 chip 并可跳转会话列表。
  const sessionMetaMap = useAtomValue(sessionMetaMapAtom)
  const actionSessions = useMemo(() => {
    const map = new Map<string, { total: number; running: number; lastId: string; lastAt: number }>()
    for (const meta of sessionMetaMap.values()) {
      for (const label of meta.labels ?? []) {
        const m = /^gtd-action::(.+)$/.exec(label)
        if (!m) continue
        const cur = map.get(m[1]) ?? { total: 0, running: 0, lastId: meta.id, lastAt: 0 }
        cur.total += 1
        if (meta.isProcessing) cur.running += 1
        const at = meta.lastMessageAt ?? 0
        if (at > cur.lastAt) { cur.lastAt = at; cur.lastId = meta.id }
        map.set(m[1], cur)
      }
    }
    return map
  }, [sessionMetaMap])

  // Confirm-to-delete: controlled by the parent when it passes the change
  // handler (ZenSkillDataPanel keeps its existing top-level state);
  // otherwise managed internally (GtdWorkspace). A ref tracks the latest
  // value so the delayed "cancel confirm" callback sees fresh state in
  // both modes.
  const [internalConfirmId, setInternalConfirmId] = useState<string | null>(null)
  const isControlled = onConfirmDeleteIdChange !== undefined
  const activeConfirmId = isControlled ? (confirmDeleteId ?? null) : internalConfirmId
  const confirmIdRef = useRef<string | null>(activeConfirmId)
  confirmIdRef.current = activeConfirmId
  type ConfirmIdUpdate = string | null | ((cur: string | null) => string | null)
  const setConfirmId = (update: ConfirmIdUpdate) => {
    const next = typeof update === 'function' ? update(confirmIdRef.current) : update
    if (isControlled) onConfirmDeleteIdChange(next)
    else setInternalConfirmId(next)
  }

  // full variant: action_add form state
  const [formTitle, setFormTitle] = useState('')
  const [formPriority, setFormPriority] = useState('P2')
  const [formDueDate, setFormDueDate] = useState('')
  const [formEnergy, setFormEnergy] = useState('')
  const [formProjectId, setFormProjectId] = useState('')
  const [formContexts, setFormContexts] = useState('')
  const [formRepeat, setFormRepeat] = useState('')

  // full variant: priority filter + grouping + inline edit (client-side)
  const [priorityFilter, setPriorityFilter] = useState<ActionPriorityFilter>('all')
  const [groupMode, setGroupMode] = useState<ActionGroupMode>('none')
  const [editing, setEditing] = useState<{ id: string; title: string; priority: string; dueDate: string } | null>(null)

  // full variant: inline schedule-to-calendar state (B13)
  const [schedulingId, setSchedulingId] = useState<string | null>(null)
  const [scheduleDate, setScheduleDate] = useState('')

  // W3.1: board ⇄ list view toggle
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list')

  const submitAdd = () => {
    const title = formTitle.trim()
    if (!title || addDisabled) return
    const contexts = formContexts.trim()
    onAdd?.({
      title,
      priority: formPriority,
      dueDate: formDueDate,
      energyRequired: formEnergy ? Number(formEnergy) : undefined,
      projectId: formProjectId || undefined,
      contexts: contexts || undefined,
      repeatRule: formRepeat || undefined,
    })
    setFormTitle('')
    setFormDueDate('')
    setFormEnergy('')
    setFormProjectId('')
    setFormContexts('')
    setFormRepeat('')
  }

  const startSchedule = (a: GtdAction, todayIso: string) => {
    setScheduleDate(a.due_date || todayIso)
    setSchedulingId(a.id)
  }

  const confirmSchedule = (a: GtdAction) => {
    if (!scheduleDate) return
    onSchedule?.({ actionId: a.id, title: a.title, date: scheduleDate })
    setSchedulingId(null)
  }

  const startEdit = (a: GtdAction) => {
    setEditing({ id: a.id, title: a.title, priority: a.priority || 'P2', dueDate: a.due_date ?? '' })
  }

  const saveEdit = () => {
    if (!editing) return
    const title = editing.title.trim()
    if (!title || editDisabled) { setEditing(null); return }
    onEdit?.({ actionId: editing.id, title, priority: editing.priority, dueDate: editing.dueDate })
    setEditing(null)
  }

  const labelFor = (key: ActionStatusFilter) => statusLabels?.[key] ?? key
  const dueLabels: Record<DueBucket, string> = {
    overdue: t('zenskill.gtd.actions.group.overdue'),
    today: t('zenskill.gtd.actions.group.today'),
    tomorrow: t('zenskill.gtd.actions.group.tomorrow'),
    thisWeek: t('zenskill.gtd.actions.group.thisWeek'),
    later: t('zenskill.gtd.actions.group.later'),
    nodate: t('zenskill.gtd.actions.group.noDate'),
  }

  const filtered = isFull && priorityFilter !== 'all'
    ? actions.filter((a) => (a.priority || 'P2') === priorityFilter)
    : actions

  const todayIso = (() => {
    const d = new Date()
    const p = (n: number) => (n < 10 ? `0${n}` : String(n))
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  })()

  const groups: ActionGroup[] | null = !isFull || groupMode === 'none' ? null : groupMode === 'due'
    ? buildDueGroups(filtered, todayIso, dueLabels)
    : buildProjectGroups(filtered, projects ?? [], t('zenskill.gtd.actions.group.inbox'))

  const renderRow = (a: GtdAction) => {
    const energy = typeof a.energy_required === 'number' && Number.isFinite(a.energy_required) ? a.energy_required : null
    const skillId = typeof a.skill_id === 'string' && a.skill_id.trim() ? a.skill_id : null
    const isJustDone = busyId === a.id && status === 'done'
    return (
      <div
        key={a.id}
        className={`flex items-center gap-1.5 text-sm rounded-lg px-3 py-2 hover:bg-muted/50 group transition-colors duration-300 ${isJustDone ? 'bg-success/10' : ''}`}
      >
        {isFull && !isDoneView && editing && editing.id === a.id ? (
          <div className="flex items-center gap-1 flex-1 min-w-0">
            <input
              value={editing.title}
              autoFocus
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') saveEdit()
                if (e.key === 'Escape') setEditing(null)
              }}
              className="flex-1 min-w-0 text-xs bg-muted/40 rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-accent/40"
            />
            <select
              value={editing.priority}
              onChange={(e) => setEditing({ ...editing, priority: e.target.value })}
              className="text-xs bg-muted/40 rounded px-0.5 py-0.5 outline-none focus:ring-1 focus:ring-accent/40"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <input
              type="date"
              value={editing.dueDate}
              onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })}
              className="text-xs bg-muted/40 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground"
            />
            <button
              onClick={saveEdit}
              disabled={editDisabled || busyId === editing.id || !editing.title.trim()}
              className="p-0.5 rounded hover:bg-success/20 text-success-text disabled:opacity-40 shrink-0"
              title={t('zenskill.gtd.actions.editSave')}
            >
              <Check className="h-3 w-3" />
            </button>
            <button
              onClick={() => setEditing(null)}
              className="p-0.5 rounded hover:bg-muted/60 text-muted-foreground shrink-0"
              title={t('zenskill.gtd.actions.editCancel')}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <>
            {!isDoneView && (
              <span
                className={`text-xs px-1 py-px rounded shrink-0 ${PRIORITY_COLOR[a.priority || 'P2'] || PRIORITY_COLOR.P2}`}
              >
                {a.priority || 'P2'}
              </span>
            )}
            <span
              className={`truncate flex-1 ${isDoneView ? 'line-through decoration-muted-foreground/40 text-muted-foreground' : ''} ${isFull && !isDoneView && schedulingId !== a.id ? 'cursor-text' : ''}`}
              onClick={isFull && !isDoneView && schedulingId !== a.id ? () => startEdit(a) : undefined}
              title={a.title}
            >
              {a.title}
            </span>
            {!isDoneView && energy !== null && (
              <span
                className={`text-xs px-1 py-px rounded shrink-0 tabular-nums ${energyChipClass(energy)}`}
                title={t('zenskill.gtd.actions.energy')}
              >
                ⚡{energy}
              </span>
            )}
            {skillId && (
              <button
                className="text-xs px-1 py-px rounded shrink-0 bg-accent/10 text-accent hover:bg-accent/25 transition-colors"
                title={t('zenskill.gtd.actions.openSkill')}
                onClick={(e) => {
                  e.stopPropagation()
                  navigate(routes.view.skills(skillId))
                }}
              >
                {skillId}
              </button>
            )}
            {isFull && (a.created_by === 'agent' || a.created_by === 'user') && (
              <span
                className="text-xs px-1 py-px rounded shrink-0 bg-muted/60 text-muted-foreground/70"
                title={t('zenskill.gtd.actions.source', { origin: a.created_by })}
              >
                {a.created_by}
              </span>
            )}
            {isFull && (() => {
              // F06: session-conversion source chip. No id → no chip at all;
              // id present but session deleted → muted "未关联", no navigation.
              const source = resolveActionSource(a.source_session_id, sessionMetaMap)
              if (source.state === 'none') return null
              if (source.state === 'unlinked') {
                return (
                  <span
                    className="text-xs px-1 py-px rounded shrink-0 bg-muted/60 text-muted-foreground/70"
                    title={t('gtd.action.sourceNone')}
                  >
                    {t('gtd.action.sourceNone')}
                  </span>
                )
              }
              return (
                <button
                  className="text-xs px-1 py-px rounded shrink-0 bg-accent/10 text-accent hover:bg-accent/25 transition-colors"
                  title={t('gtd.action.sourceSession', { name: source.name })}
                  onClick={(e) => {
                    e.stopPropagation()
                    void navigate(routes.view.allSessions(source.sessionId))
                  }}
                >
                  {t('gtd.action.sourceSession', { name: source.name })}
                </button>
              )
            })()}
            {isFull && a.project_id && (() => {
              const proj = (projects ?? []).find((p) => p.id === a.project_id)
              return proj ? (
                <span
                  className="text-badge px-1 py-px rounded shrink-0 bg-accent/10 text-accent"
                  title={proj.name}
                >
                  {proj.name}
                </span>
              ) : null
            })()}
            {isFull && !isDoneView && (() => {
              const sess = actionSessions.get(a.id)
              if (!sess) return null
              return (
                <button
                  className={`text-badge px-1 py-px rounded shrink-0 tabular-nums transition-colors ${
                    sess.running > 0
                      ? 'bg-success/15 text-success hover:bg-success/25'
                      : 'bg-muted/60 text-muted-foreground/70 hover:bg-muted'
                  }`}
                  title={t('zenskill.gtd.actions.sessions', '关联会话')}
                  onClick={(e) => {
                    e.stopPropagation()
                    void navigate(routes.view.allSessions(sess.lastId))
                  }}
                >
                  {sess.running > 0 ? `▶ ${sess.running}/${sess.total}` : `${sess.total} 会话`}
                </button>
              )
            })()}
            {a.due_date && !isDoneView && schedulingId !== a.id && (
              <span className="text-xs text-muted-foreground shrink-0">{a.due_date.slice(5)}</span>
            )}
            {!isDoneView && isFull && schedulingId === a.id && (
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="date"
                  autoFocus
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (e.key === 'Enter') confirmSchedule(a)
                    if (e.key === 'Escape') setSchedulingId(null)
                  }}
                  className="text-xs bg-muted/40 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground"
                  title={t('zenskill.gtd.actions.schedule')}
                />
                <button
                  onClick={() => confirmSchedule(a)}
                  disabled={!scheduleDate || busyId === a.id}
                  className="p-0.5 rounded hover:bg-success/20 text-success-text disabled:opacity-40 shrink-0"
                  title={t('zenskill.gtd.actions.schedule')}
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  onClick={() => setSchedulingId(null)}
                  className="p-0.5 rounded hover:bg-muted/60 text-muted-foreground shrink-0"
                  title={t('zenskill.gtd.actions.editCancel')}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            {!isDoneView && isFull && onSchedule && schedulingId !== a.id && (
              scheduledDates?.[a.id] ? (
                <button
                  className="p-0.5 rounded hover:bg-accent/20 text-success-text shrink-0"
                  title={t('zenskill.gtd.actions.scheduled', { date: scheduledDates[a.id] })}
                  disabled={busyId === a.id}
                  onClick={() => startSchedule(a, todayIso)}
                >
                  <CalendarCheck className="h-3 w-3" />
                </button>
              ) : (
                <button
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent/20 text-muted-foreground hover:text-accent shrink-0"
                  title={t('zenskill.gtd.actions.schedule')}
                  disabled={busyId === a.id}
                  onClick={() => startSchedule(a, todayIso)}
                >
                  <CalendarPlus className="h-3 w-3" />
                </button>
              )
            )}
            {!isDoneView && !(isFull && schedulingId === a.id) && (
              <>
                {isFull && onEdit && (
                  <button
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent/20 text-muted-foreground hover:text-accent shrink-0"
                    title={t('zenskill.gtd.actions.edit')}
                    disabled={busyId === a.id}
                    onClick={() => startEdit(a)}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                )}
                <button
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-success/20 text-muted-foreground hover:text-success-text shrink-0"
                  title={t('zenskill.gtd.actions.done', 'Done')}
                  disabled={busyId === a.id}
                  onClick={() => onDone?.(a.id)}
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent/20 text-muted-foreground hover:text-accent shrink-0"
                  title={t('zenskill.gtd.actions.markNext', 'Mark as next')}
                  disabled={busyId === a.id}
                  onClick={() => onMarkNext?.(a.id)}
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
                {isFull && onParkToIncubating && (
                  <button
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent/20 text-muted-foreground hover:text-accent shrink-0"
                    title={t('zenskill.gtd.incubating.addTitle', '存入孵化池')}
                    disabled={busyId === a.id}
                    onClick={() => onParkToIncubating({ actionId: a.id, title: a.title })}
                  >
                    <Sprout className="h-3 w-3" />
                  </button>
                )}
                {/* W3.2: 用 Agent 执行 */}
                <button
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent/20 text-muted-foreground hover:text-accent shrink-0"
                  title={t('zenskill.readout.agentExecute')}
                  onClick={() => navigate(routes.action.newSession({ input: `执行行动: ${a.title}。完成后用 action_done 标记 ${a.id}。`, label: `gtd-action::${a.id}` }))}
                >
                  <Bot className="h-3 w-3" />
                </button>
                <button
                  className={`opacity-0 group-hover:opacity-100 p-0.5 rounded shrink-0 ${
                    activeConfirmId === a.id
                      ? 'bg-destructive/25 text-destructive-text'
                      : 'hover:bg-destructive/20 text-muted-foreground hover:text-destructive-text'
                  }`}
                  title={activeConfirmId === a.id ? t('zenskill.readout.confirmDeleteAgain') : t('zenskill.readout.deleteAction')}
                  disabled={busyId === a.id}
                  onClick={() => {
                    if (activeConfirmId === a.id) {
                      setConfirmId(null)
                      onDelete?.(a.id)
                    } else {
                      setConfirmId(a.id)
                      setTimeout(() => setConfirmId((cur) => (cur === a.id ? null : cur)), 3000)
                    }
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
            {isDoneView && (
              <Check className="h-2.5 w-2.5 text-success/60 shrink-0" />
            )}
          </>
        )}
      </div>
    )
  }

  const renderGrouped = (gs: ActionGroup[]) => (
    <div className="space-y-1">
      {gs.map((g) => (
        <div key={g.key}>
          <div className={`flex items-center gap-1 text-xs font-medium px-2 pt-1.5 ${g.danger ? 'text-destructive-text' : 'text-muted-foreground'}`}>
            {g.label}
            <span className="text-faint-foreground">({g.items.length})</span>
          </div>
          {g.items.map(renderRow)}
        </div>
      ))}
    </div>
  )

  return (
    <div>
      {showHeader && (
        <div className="flex items-center gap-1.5 mb-1.5">
          <Circle className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground">
            Actions ({isFull ? filtered.length : actions.length})
          </span>
        </div>
      )}
      {isFull && (
        <div className="space-y-2 mb-1.5">
          <div className="flex items-center gap-0.5">
            {STATUS_FILTERS.map((key) => (
              <button
                key={key}
                onClick={() => onStatusChange?.(key)}
                className={`px-2 py-1 text-sm rounded transition-colors ${
                  status === key
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                }`}
              >
                {labelFor(key)}
              </button>
            ))}
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as ActionPriorityFilter)}
              className="ml-auto text-sm bg-muted/40 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground"
            >
              <option value="all">{t('zenskill.gtd.actions.priority.all')}</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-0.5">
            {GROUP_MODES.map((mode) => (
              <button
                key={mode}
                onClick={() => setGroupMode(mode)}
                className={`px-2 py-0.5 text-sm rounded transition-colors ${
                  groupMode === mode
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                }`}
              >
                {t(`zenskill.gtd.actions.group.${mode}`)}
              </button>
            ))}
            {/* W3.1: board ⇄ list toggle */}
            <button
              onClick={() => setViewMode(viewMode === 'list' ? 'board' : 'list')}
              className="ml-auto p-1 text-sm rounded text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
              title={viewMode === 'list' ? t('zenskill.readout.switchBoard') : t('zenskill.readout.switchList')}
            >
              {viewMode === 'list' ? <LayoutGrid className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
            </button>
          </div>
          {/* Row 1: title + submit */}
          <div className="flex items-center gap-1.5">
            <input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) submitAdd()
              }}
              placeholder="New action title..."
              disabled={addDisabled}
              className="flex-1 text-xs bg-muted/40 rounded px-2 py-1.5 outline-none focus:ring-1 focus:ring-accent/40 disabled:opacity-50"
            />
            <button
              onClick={submitAdd}
              disabled={addDisabled || !formTitle.trim()}
              className="p-1.5 rounded bg-accent/10 text-accent hover:bg-accent/20 disabled:opacity-40 shrink-0"
              title="Add action (action_add)"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {/* Row 2: priority + energy */}
          <div className="flex items-center gap-1.5">
            <select
              value={formPriority}
              onChange={(e) => setFormPriority(e.target.value)}
              disabled={addDisabled}
              className="w-24 shrink-0 text-xs bg-muted/40 rounded px-1 py-1 outline-none focus:ring-1 focus:ring-accent/40 disabled:opacity-50"
              title="Priority"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <select
              value={formEnergy}
              onChange={(e) => setFormEnergy(e.target.value)}
              disabled={addDisabled}
              className="flex-1 min-w-0 text-xs bg-muted/40 rounded px-1 py-1 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground disabled:opacity-50"
              title={t('zenskill.gtd.actions.energy')}
            >
              <option value="">{t('zenskill.gtd.actions.formEnergy')}</option>
              {ENERGY_LEVELS.map((v) => (
                <option key={v} value={v}>{t(`zenskill.gtd.actions.energyLevel.${v}`)}</option>
              ))}
            </select>
          </div>
          {/* Row 3: due date + project */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={formDueDate}
              onChange={(e) => setFormDueDate(e.target.value)}
              disabled={addDisabled}
              className="w-36 shrink-0 text-xs bg-muted/40 rounded px-1.5 py-1 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground disabled:opacity-50"
              title="Due date"
            />
            <select
              value={formProjectId}
              onChange={(e) => setFormProjectId(e.target.value)}
              disabled={addDisabled || (projects?.length ?? 0) === 0}
              className="flex-1 min-w-0 text-xs bg-muted/40 rounded px-1 py-1 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground disabled:opacity-50"
              title={t('zenskill.gtd.actions.formProject')}
            >
              <option value="">{t('zenskill.gtd.actions.formProjectNone')}</option>
              {(projects ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          {/* Row 4: contexts + repeat rule */}
          <div className="flex items-center gap-1.5">
            <input
              value={formContexts}
              onChange={(e) => setFormContexts(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) submitAdd()
              }}
              placeholder="@coding, @computer"
              disabled={addDisabled}
              className="flex-1 min-w-0 text-xs bg-muted/40 rounded px-2 py-1 outline-none focus:ring-1 focus:ring-accent/40 disabled:opacity-50"
              title={t('zenskill.gtd.actions.formContexts')}
            />
            <select
              value={formRepeat}
              onChange={(e) => setFormRepeat(e.target.value)}
              disabled={addDisabled}
              className="w-24 shrink-0 text-xs bg-muted/40 rounded px-1 py-1 outline-none focus:ring-1 focus:ring-accent/40 text-muted-foreground disabled:opacity-50"
              title={t('zenskill.gtd.actions.formRepeat')}
            >
              <option value="">{t('zenskill.gtd.actions.repeat.none')}</option>
              {REPEAT_RULES.map((r) => (
                <option key={r} value={r}>{t(`zenskill.gtd.actions.repeat.${r}`)}</option>
              ))}
            </select>
          </div>
        </div>
      )}
      {isFull && status === 'pending' && nextActions && nextActions.length > 0 && (
        <div className="mb-1.5 pb-2 border-b border-border/30">
          <div className="flex items-center gap-1 text-xs font-medium text-accent px-2 pb-1">
            <ArrowRight className="h-3 w-3" />
            {t('zenskill.gtd.actions.nextSection')}
          </div>
          <div className="space-y-0.5">
            {nextActions.slice(0, 3).map((a) => (
              <div
                key={a.id}
                className="flex items-center gap-1.5 text-xs rounded px-2 py-1 hover:bg-muted/50 group"
              >
                <span
                  className={`text-xs px-1 py-px rounded shrink-0 ${PRIORITY_COLOR[a.priority || 'P2'] || PRIORITY_COLOR.P2}`}
                >
                  {a.priority || 'P2'}
                </span>
                <span className="truncate flex-1" title={a.title}>{a.title}</span>
                <button
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-success/20 text-muted-foreground hover:text-success-text shrink-0"
                  title={t('zenskill.gtd.actions.done', 'Done')}
                  disabled={busyId === a.id}
                  onClick={() => onDone?.(a.id)}
                >
                  <Check className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {isFull && viewMode === 'board' ? (
        /* W3.1: 三列看板（pending/next/done）*/
        <div className="grid grid-cols-3 gap-2">
          {STATUS_FILTERS.map((col) => {
            const colItems = filtered.filter((a) => (col === 'done' ? a.status === 'done' : col === 'next' ? a.status === 'next' : a.status !== 'done' && a.status !== 'next'))
            return (
              <div
                key={col}
                className="rounded border border-border/30 p-1.5 min-h-[80px] bg-muted/20"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const actionId = e.dataTransfer.getData('text/action-id')
                  if (!actionId) return
                  if (col === 'done') onDone?.(actionId)
                  else if (col === 'next') onMarkNext?.(actionId)
                }}
              >
                <div className="text-xs font-medium text-muted-foreground mb-1 flex items-center justify-between">
                  <span>{labelFor(col)}</span>
                  <span className="text-faint-foreground">{colItems.length}</span>
                </div>
                <div className="space-y-1">
                  {colItems.slice(0, 10).map((a) => (
                    <div
                      key={a.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/action-id', a.id)}
                      className="px-1.5 py-1 rounded bg-background border border-border/20 text-sm cursor-grab active:cursor-grabbing hover:border-accent/30 transition-colors group"
                    >
                      <div className="truncate">{a.title}</div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className={`text-xs px-1 rounded ${a.priority === 'P0' ? 'bg-destructive/15 text-destructive-text' : a.priority === 'P1' ? 'bg-energy-low/15 text-energy-low-text' : 'bg-muted text-muted-foreground'}`}>
                          {a.priority}
                        </span>
                        <button
                          onClick={() => navigate(routes.action.newSession({ input: `执行行动: ${a.title}。完成后用 action_done 标记 ${a.id}。`, label: `gtd-action::${a.id}` }))}
                          className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-accent"
                          title={t('zenskill.readout.agentExecute')}
                        >
                          <Bot className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : filtered.length === 0 ? (
        isFull ? (
          <EmptyState
            icon={<CircleDashed className="h-4 w-4" />}
            title={t('zenskill.gtd.actions.empty', '没有待办')}
            hint={t('zenskill.gtd.actions.emptyHint', '先把一件事从收件箱澄清成行动，它就会出现在这里。')}
          />
        ) : (
          <EmptyState
            className="mx-3"
            title={t('zenskill.gtd.actions.empty', '没有待办')}
            hint={t('zenskill.gtd.actions.emptyHint', '先把一件事从收件箱澄清成行动，它就会出现在这里。')}
          />
        )
      ) : groups ? (
        renderGrouped(groups)
      ) : (
        <div className="space-y-1">
          {filtered.slice(0, maxItems).map(renderRow)}
          {filtered.length > maxItems && (
            <div className="text-xs text-muted-foreground pl-5">+{filtered.length - maxItems} more</div>
          )}
        </div>
      )}
      {!isFull && doneActions && doneActions.length > 0 && (
        <div className="mt-1.5 pl-5 space-y-0.5">
          {doneActions.slice(0, doneMaxItems).map((a) => (
            <div key={a.id} className="flex items-center gap-1.5 text-sm text-muted-foreground/70">
              <Check className="h-2.5 w-2.5 text-success/60 shrink-0" />
              <span className="truncate line-through decoration-muted-foreground/40">{a.title}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
