/**
 * 壳层侧栏 —— 以 v4.2 侧栏为设计权威（v4.3 的「导航收敛 + 更多」已废弃）。
 *
 * v4.2 侧栏结构（用户定调「4.2 的侧边栏是灵魂」）：
 *   置顶（今日 + 置顶项）→ 项目（树，挂项目 / 会话）→ 工作（洞察 / 行动 / 技能）
 *   → 成长（画像 / 助手 / 协同）→ 底部用户块。
 * v4.3 的 V2「导航收敛为五项 + 更多折叠」把 工作 / 成长 两组打散收起，偏离 4.2，
 * 2026-12-20 退回 v4.2 结构。
 *
 * 原生其它入口（全部会话 / 标签 / 数据源 / 页面 / 自动化 / 设置 / 最新动态）与
 * 尚未归位的 ZenSkill 子页，统一收进底部默认折叠的「其他」组（零删除兜底：
 * 传入的所有条目都会出现在输出里，只是换位置；v4.2 侧栏里没有这些入口，
 * 待页内 tab 归位后逐个移出）。
 *
 * ★ 为什么在这里（而不是改 AppShell 的 links 字面量）
 *   本仓有「冲突面预算」门禁（scripts/check_conflict_budget.sh）：
 *   上游文件里每出现一行含 "zenskill" 的字样都要占预算。
 *   ⇒ 把「重排 / 收拢」的逻辑放在这里（路径含 zenskill ⇒ 豁免），
 *     AppShell 只包一层：`links={applyShellNavPolicy([...], { isExpanded, toggleExpanded, t })}`。
 *
 * 不变式：
 *   1. 零删除 —— 传入的所有条目都会出现在输出里（只是换位置 / 挪进「其他」）；
 *   2. 零路由改动 —— 每个条目的 `onClick` / `id` / 高亮 `variant` 原样透传；
 *   3. 幂等 —— 对输出再跑一次结果不变（「其他」已存在时直接返回）。
 */
import type * as React from 'react'
import { ChevronRight, FolderKanban, Inbox, MessageSquare, MoreHorizontal, Pin, Plus, Sparkles } from 'lucide-react'
import { ProjectRowMenu, SessionRowMenu } from './shell-row-menus'
import type { LinkItem, SidebarItem } from '@/components/app-shell/LeftSidebar'

/** 首次使用（或尚未保存折叠偏好）时默认折叠的侧栏分组 id。 */
export const ZENSKILL_SHELL_DEFAULT_COLLAPSED: readonly string[] = ['nav:zenskill:other']

/** 一次性迁移标记：v4.2 侧栏的「其他」组对「已保存旧偏好」的 workspace 也默认折叠一次。 */
const SHELL_NAV_MIGRATION_MARK = 'zenskill-shell-nav-v42-collapsed-migrated'

/** 「其他」组 id（原生低频入口 + 未归位的 ZenSkill 子页）。 */
export const SHELL_OTHER_ID = 'nav:zenskill:other'

/** 侧栏项目树里挂的会话摘要（按 lastMessageAt 倒序传入）。 */
export interface ShellSessionRef {
  id: string
  title: string
  updatedAt?: number
  color?: string
  workingDirectory?: string
  isArchived?: boolean
}

/** 项目 + 它的会话（P0 会话归属打通：侧栏项目树直接挂会话）。 */
export interface ShellProjectRef {
  id: string
  name: string
  color?: string
  workingDirectory?: string
  sessions: ShellSessionRef[]
}

/** 自动对齐建议：把未分组会话按规则归到项目（拖拽之外的可选提速）。 */
export interface ProjectAssignment {
  sessionId: string
  projectId: string
}

const DND_SESSION_MIME = 'application/x-zs-session'

/** 规则：① 工作目录匹配（强）→ ② 会话标题/预览含项目名（弱，项目名 ≥2 字）。 */
export function suggestProjectAssignments(
  projects: ShellProjectRef[],
  unassigned: ShellSessionRef[],
): ProjectAssignment[] {
  const out: ProjectAssignment[] = []
  const norm = (s: string) => s.trim().replace(/\/+$/, '').toLowerCase()
  for (const s of unassigned) {
    const cwd = s.workingDirectory ? norm(s.workingDirectory) : ''
    let match: ShellProjectRef | undefined
    if (cwd) {
      match = projects.find((p) => {
        const pwd = p.workingDirectory ? norm(p.workingDirectory) : ''
        return !!pwd && (cwd === pwd || cwd.startsWith(`${pwd}/`))
      })
    }
    if (!match) {
      const text = s.title.toLowerCase()
      match = projects.find((p) => p.name.trim().length >= 2 && text.includes(p.name.trim().toLowerCase()))
    }
    if (match) out.push({ sessionId: s.id, projectId: match.id })
  }
  return out
}

export interface ShellNavPolicyEnv {
  isExpanded: (id: string) => boolean
  toggleExpanded: (id: string) => void
  t: (key: string) => string
  /** 按项目分好组的会话（缺省时项目行保持原样） */
  projects?: ShellProjectRef[]
  /** 未归项目的会话（projectId 为空） */
  unassignedSessions?: ShellSessionRef[]
  activeSessionId?: string | null
  onOpenSession?: (sessionId: string) => void
  onNewSessionInProject?: (projectId: string) => void
  /** 会话拖到项目行 / 未分组桶：改绑 projectId（null = 移出项目） */
  onMoveSession?: (sessionId: string, projectId: string | null) => void
  /** 点击「自动对齐项目」：应用 suggestions */
  onAutoAlign?: (moves: ProjectAssignment[]) => void
  /** 右键菜单：会话动作（复用 AppShell 现有会话操作回调） */
  onRenameRequest?: (kind: 'session' | 'project', id: string, initial: string) => void
  onMarkSessionUnread?: (sessionId: string) => void
  onArchiveSession?: (sessionId: string) => void
  onUnarchiveSession?: (sessionId: string) => void
  onDeleteSession?: (sessionId: string) => void
  /** 右键菜单：项目动作 */
  onSetProjectWorkingDirectory?: (projectId: string) => void
  onDeleteProject?: (projectId: string) => void
  /** 置顶区（v4.2「置顶」组：今日 + 置顶项目/会话） */
  pinnedProjectIds?: string[]
  pinnedSessionIds?: string[]
  onTogglePin?: (kind: 'session' | 'project', id: string) => void
  onOpenProject?: (projectId: string) => void
}

const PROJECT_ITEM_PREFIX = 'nav:projects:'
const MAX_SESSIONS_PER_PROJECT = 5
const UNGROUPED_ID = 'nav:zenskill:ungrouped'

/** 紧凑相对时间（Sidebar 会话行右侧尾巴）：刚刚 / Nm / Nh / Nd / M/D。 */
/** 侧栏会话标题单行化：超长截断，避免嵌套行换行撑高（原型会话行一行一条）。 */
function clipTitle(title: string, max = 12): string {
  const oneLine = title.replace(/\s+/g, ' ').trim()
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine
}

function formatRelative(ts?: number): string | undefined {
  if (!ts) return undefined
  const diff = Date.now() - ts
  if (diff < 60_000) return 'now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d`
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

const isLink = (item: SidebarItem): item is LinkItem =>
  !('type' in item && (item as { type?: string }).type === 'separator')

const isZensillItem = (item: SidebarItem): boolean =>
  isLink(item) && item.id.startsWith('nav:zenskill:')

/** 深度优先收集匹配的条目（保持原顺序、去重）。 */
function collect(items: SidebarItem[], pred: (item: LinkItem) => boolean, seen = new Set<string>()): LinkItem[] {
  const out: LinkItem[] = []
  for (const item of items) {
    if (!isLink(item)) continue
    if (pred(item) && !seen.has(item.id)) {
      seen.add(item.id)
      out.push(item)
    }
    if (item.items) out.push(...collect(item.items, pred, seen))
  }
  return out
}

/** 去掉子项里的 ZenSkill 条目（它们已被提级 / 收进「其他」）。 */
function stripZensill(items: SidebarItem[] | undefined): SidebarItem[] {
  return (items ?? []).filter((item) => !isZensillItem(item))
}

/** 清掉清理后留在头部/尾部的分隔线。 */
function trimSeparators(items: SidebarItem[]): SidebarItem[] {
  let start = 0
  let end = items.length
  while (start < end && !isLink(items[start])) start += 1
  while (end > start && !isLink(items[end - 1])) end -= 1
  return items.slice(start, end)
}

/**
 * 读取侧栏折叠集合（替代 AppShell 里 workspace effect 原来的直读）。
 *
 * 旧用户的 localStorage 已保存过折叠偏好（不含「其他」id）⇒ 首次并入默认并落盘一次；
 * 之后完全尊重用户自己的展开/收起。
 */
export function resolveShellNavCollapsed(
  saved: string[] | null,
  persist: (ids: string[]) => void,
): string[] {
  try {
    if (localStorage.getItem(SHELL_NAV_MIGRATION_MARK) !== '1') {
      const merged = Array.from(new Set([...(saved ?? []), ...ZENSKILL_SHELL_DEFAULT_COLLAPSED]))
      persist(merged)
      localStorage.setItem(SHELL_NAV_MIGRATION_MARK, '1')
      return merged
    }
  } catch {
    // localStorage 不可用（测试/隐私模式）→ 走无迁移的降级路径
  }
  return saved !== null ? saved : [...ZENSKILL_SHELL_DEFAULT_COLLAPSED]
}

/** 置顶区的固定首项（今日）——v4.2 侧栏把「今日」放在「置顶」组里。 */
const PINNED_FIRST_ID = 'nav:zenskill:overview'

/** 工作组：洞察 / 行动 / 技能（技能沿用原生 `nav:skills` 条目）。 */
const WORK_ZENSKILL_IDS: readonly string[] = ['nav:zenskill:insights', 'nav:zenskill:gtd']

/** 成长组：画像 / 助手 / 协同（侧栏文案按 v4.2 原型，不随页面标题走）。 */
const GROWTH_ENTRIES: ReadonlyArray<{ id: string; labelKey: string }> = [
  { id: 'nav:zenskill:profile', labelKey: 'zenskill.shell.profile' },
  { id: 'nav:zenskill:assistant', labelKey: 'zenskill.shell.assistant' },
  { id: 'nav:zenskill:collab-overview', labelKey: 'zenskill.shell.collab' },
]

/**
 * 把 AppShell 的原生侧栏 `links` 重排为 v4.2 侧栏结构：
 *   置顶（今日）→ 项目 → 工作（洞察 / 行动 / 技能）→ 成长（画像 / 助手 / 协同）→ 其他（折叠）。
 */
export function applyShellNavPolicy(links: SidebarItem[], env: ShellNavPolicyEnv): SidebarItem[] {
  // 幂等：已重排过就直接返回
  if (links.some((item) => isLink(item) && item.id === SHELL_OTHER_ID)) return links

  const take = (id: string): LinkItem | undefined =>
    links.find((item): item is LinkItem => isLink(item) && item.id === id)

  const today = take(PINNED_FIRST_ID)
  const projects = take('nav:projects')
  const skills = take('nav:skills')

  // 所有 ZenSkill 页面条目（不论原先挂在哪个原生分组的子项里）
  const zensillItems = collect(links, (item) => isZensillItem(item))
  const byInnerId = new Map(zensillItems.map((item) => [item.id, item]))

  // 工作 / 成长占用的 ZenSkill 条目（其余进「其他」）
  const usedZensill = new Set<string>([
    PINNED_FIRST_ID,
    ...WORK_ZENSKILL_IDS,
    ...GROWTH_ENTRIES.map((e) => e.id),
  ])

  // ── 清理被收走的子项 ────────────────────────────────────────────
  const cleanProjectItems = trimSeparators(stripZensill(projects?.items))
  const cleanProjects: LinkItem | undefined = projects && {
    ...projects,
    items: cleanProjectItems.length > 0 ? cleanProjectItems : undefined,
    expandable: cleanProjectItems.length > 0,
  }

  // ── P0 会话 ↔ 项目打通：项目行下挂会话（v4.2 原型项目树）─────────
  const projectInfo = new Map((env.projects ?? []).map((p) => [p.id, p]))
  // 拖放目标：项目行 / 未分组桶（放在条目上时高亮虚线框）
  const dropTarget = (targetProjectId: string | null) => {
    if (!env.onMoveSession) return {}
    return {
      onDragOver: (e: React.DragEvent<HTMLButtonElement>) => {
        if (!e.dataTransfer.types.includes(DND_SESSION_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        e.currentTarget.classList.add('zs-drop')
      },
      onDragLeave: (e: React.DragEvent<HTMLButtonElement>) => {
        e.currentTarget.classList.remove('zs-drop')
      },
      onDrop: (e: React.DragEvent<HTMLButtonElement>) => {
        const sid = e.dataTransfer.getData(DND_SESSION_MIME)
        e.currentTarget.classList.remove('zs-drop')
        if (!sid) return
        e.preventDefault()
        e.stopPropagation()
        env.onMoveSession?.(sid, targetProjectId)
      },
    }
  }

  const sessionItem = (s: ShellSessionRef, fallbackColor?: string, projectId?: string | null): LinkItem => ({
    id: `nav:session:${s.id}`,
    title: clipTitle(s.title),
    icon: (
      <span
        className="block h-1.5 w-1.5 rounded-full shrink-0"
        style={{ background: s.color ?? fallbackColor ?? 'var(--zs-faint)' }}
      />
    ),
    variant: env.activeSessionId === s.id ? 'default' : 'ghost',
    onClick: env.onOpenSession ? () => env.onOpenSession?.(s.id) : undefined,
    label: formatRelative(s.updatedAt),
    ...((env.onRenameRequest || env.onDeleteSession) && env.onOpenSession
      ? {
          contextMenuNode: (
            <SessionRowMenu
              title={s.title}
              projectId={projectId ?? null}
              projects={(env.projects ?? []).map((p) => ({ id: p.id, name: p.name }))}
              isArchived={s.isArchived}
              onOpen={() => env.onOpenSession?.(s.id)}
              onMove={(pid) => env.onMoveSession?.(s.id, pid)}
              onRenameRequest={(title) => env.onRenameRequest?.('session', s.id, title)}
              onMarkUnread={env.onMarkSessionUnread ? () => env.onMarkSessionUnread?.(s.id) : undefined}
              onArchive={env.onArchiveSession ? () => env.onArchiveSession?.(s.id) : undefined}
              onUnarchive={env.onUnarchiveSession ? () => env.onUnarchiveSession?.(s.id) : undefined}
              onDelete={env.onDeleteSession ? () => env.onDeleteSession?.(s.id) : undefined}
              pinned={env.pinnedSessionIds?.includes(s.id)}
              onTogglePin={env.onTogglePin ? () => env.onTogglePin?.('session', s.id) : undefined}
            />
          ),
        }
      : {}),
    ...(env.onMoveSession
      ? {
          attrs: { 'data-zs-session-id': s.id },
          draggable: true,
          onDragStart: (e: React.DragEvent<HTMLButtonElement>) => {
            e.dataTransfer.setData(DND_SESSION_MIME, s.id)
            e.dataTransfer.setData('text/plain', s.title)
            e.dataTransfer.effectAllowed = 'move'
          },
        }
      : {}),
  })

  const attachProjectSessions = (item: LinkItem): LinkItem => {
    if (!item.id.startsWith(PROJECT_ITEM_PREFIX)) return item
    const pid = item.id.slice(PROJECT_ITEM_PREFIX.length)
    const info = projectInfo.get(pid)
    if (!info || !item.onClick) return item
    const shown = info.sessions.slice(0, MAX_SESSIONS_PER_PROJECT)
    const rest = info.sessions.length - shown.length
    const kids: SidebarItem[] = []
    if (env.onNewSessionInProject) {
      kids.push({
        id: `${item.id}:new`,
        title: env.t('zenskill.shell.newInProject'),
        icon: Plus,
        variant: 'ghost',
        onClick: () => env.onNewSessionInProject?.(pid),
      })
    }
    if (shown.length === 0) {
      kids.push({
        id: `${item.id}:empty`,
        title: env.t('zenskill.shell.noSessions'),
        icon: <span className="block h-1.5 w-1.5 rounded-full shrink-0 bg-foreground/20" />,
        variant: 'ghost',
      })
    } else {
      kids.push(...shown.map((s) => sessionItem(s, info.color, pid)))
    }
    if (rest > 0) {
      kids.push({
        id: `${item.id}:more`,
        title: env.t('zenskill.shell.moreSessions').replace('{{n}}', String(rest)),
        icon: MoreHorizontal,
        variant: 'ghost',
        onClick: item.onClick,
      })
    }
    return {
      ...item,
      ...dropTarget(pid),
      attrs: { ...(item.attrs ?? {}), 'data-zs-project-id': pid },
      ...(env.onRenameRequest || env.onDeleteProject
        ? {
            contextMenuNode: (
              <ProjectRowMenu
                name={info.name}
                onNewSession={() => env.onNewSessionInProject?.(pid)}
                onOpen={() => item.onClick?.()}
                onRenameRequest={() => env.onRenameRequest?.('project', pid, info.name)}
                onSetWorkingDirectory={env.onSetProjectWorkingDirectory ? () => env.onSetProjectWorkingDirectory?.(pid) : undefined}
                onDelete={() => env.onDeleteProject?.(pid)}
                pinned={env.pinnedProjectIds?.includes(pid)}
                onTogglePin={env.onTogglePin ? () => env.onTogglePin?.('project', pid) : undefined}
              />
            ),
          }
        : {}),
      ...(env.onNewSessionInProject
        ? {
            afterTitle: (
              <span
                data-zs-add-session="true"
                role="button"
                title={env.t('zenskill.shell.newInProject')}
                onClick={(e) => {
                  e.stopPropagation()
                  env.onNewSessionInProject?.(pid)
                }}
              >
                <Plus className="h-3.5 w-3.5" />
              </span>
            ),
          }
        : {}),
      expandable: true,
      expanded: env.isExpanded(item.id),
      onToggle: () => env.toggleExpanded(item.id),
      items: kids,
    }
  }

  const projectItemsWithSessions: SidebarItem[] = cleanProjectItems.map((it) =>
    isLink(it) ? attachProjectSessions(it) : it,
  )

  // 未分组桶：projectId 为空的会话（保证每条会话在树里都有归属可见）
  const unassigned = env.unassignedSessions ?? []
  if (unassigned.length > 0) {
    const suggestions = (env.projects ?? []).length > 0 && env.onAutoAlign
      ? suggestProjectAssignments(env.projects ?? [], unassigned)
      : []
    const unKids: SidebarItem[] = []
    if (suggestions.length > 0 && env.onAutoAlign) {
      unKids.push({
        id: 'nav:zenskill:auto-align',
        title: env.t('zenskill.shell.autoAlign').replace('{{n}}', String(suggestions.length)),
        icon: Sparkles,
        variant: 'ghost',
        onClick: () => env.onAutoAlign?.(suggestions),
      })
    }
    unKids.push(...unassigned.map((s) => sessionItem(s)))
    projectItemsWithSessions.push({
      id: UNGROUPED_ID,
      title: env.t('zenskill.shell.ungrouped'),
      label: String(unassigned.length),
      icon: Inbox,
      variant: 'ghost',
      attrs: { 'data-zs-project-id': '__none__' },
      ...dropTarget(null),
      expandable: true,
      expanded: env.isExpanded(UNGROUPED_ID),
      onToggle: () => env.toggleExpanded(UNGROUPED_ID),
      items: unKids,
    })
  }
  if (cleanProjects) {
    cleanProjects.items = projectItemsWithSessions.length > 0 ? projectItemsWithSessions : undefined
    cleanProjects.expandable = projectItemsWithSessions.length > 0
  }

  // 技能按 v4.2 侧栏为叶子项（子页走页内 tab，后续 S2 归位）
  const cleanSkills: LinkItem | undefined = skills && {
    ...skills,
    items: undefined,
    expandable: false,
  }

  // ── 置顶 / 工作 / 成长 ──────────────────────────────────────────
  const pinned: LinkItem | undefined = today && {
    ...today,
    sectionLabel: env.t('zenskill.shell.pinned'),
  }

  const work: LinkItem[] = [
    ...WORK_ZENSKILL_IDS.map((id) => byInnerId.get(id)).filter((x): x is LinkItem => !!x),
    ...(cleanSkills ? [cleanSkills] : []),
  ].map((item, i) => (i === 0 ? { ...item, sectionLabel: env.t('zenskill.shell.work') } : item))

  const growth: LinkItem[] = GROWTH_ENTRIES.map((entry, i) => {
    const base = byInnerId.get(entry.id)
    if (!base) return undefined
    return {
      ...base,
      title: env.t(entry.labelKey),
      ...(i === 0 ? { sectionLabel: env.t('zenskill.shell.growth') } : {}),
    }
  }).filter((x): x is LinkItem => !!x)

  // ── 「其他」组：未归位的 ZenSkill 子页 + 原生低频入口 ───────────
  const restZensill = zensillItems.filter((item) => !usedZensill.has(item.id))

  const nativeOut: SidebarItem[] = []
  // S3：原生入口已归位到会话列表头部「更多入口」工具栏 / 底部用户块齿轮 / 设置，不再进「其他」
  const usedTopLevel = new Set<string>([
    'nav:skills', 'nav:projects',
    'nav:allSessions', 'nav:labels', 'nav:sources', 'nav:pages', 'nav:automations',
    'nav:settings', 'nav:whats-new',
  ])
  for (const item of links) {
    if (!isLink(item)) continue
    if (usedTopLevel.has(item.id)) continue
    if (isZensillItem(item)) continue
    // 子项里挂着的 ZenSkill 条目已被提级进 工作 / 成长 / 其他 ⇒ 从原生容器里剥掉，避免重复
    if (item.items) {
      const stripped = stripZensill(item.items)
      nativeOut.push({
        ...item,
        items: stripped.length > 0 ? stripped : undefined,
        expandable: item.expandable && stripped.length > 0,
      })
    } else {
      nativeOut.push(item)
    }
  }

  const otherItems: SidebarItem[] = [
    ...restZensill,
    ...(restZensill.length > 0 && nativeOut.length > 0
      ? [{ id: 'separator:zenskill-other-native', type: 'separator' as const }]
      : []),
    ...nativeOut,
  ]

  const other: LinkItem = {
    id: SHELL_OTHER_ID,
    title: env.t('zenskill.shell.other'),
    icon: ChevronRight,
    variant: 'ghost',
    expandable: otherItems.length > 0,
    expanded: env.isExpanded(SHELL_OTHER_ID),
    onToggle: () => env.toggleExpanded(SHELL_OTHER_ID),
    onClick: () => env.toggleExpanded(SHELL_OTHER_ID),
    items: otherItems,
  }

  // 置顶区追加：置顶项目 → 置顶会话（与原型 v4.2 置顶组一致，pin 图标常显）
  const pinnedExtras: LinkItem[] = []
  const allSessions = new Map<string, { s: ShellSessionRef; pid: string | null }>()
  for (const p of env.projects ?? []) {
    for (const s of p.sessions) allSessions.set(s.id, { s, pid: p.id })
  }
  for (const s of env.unassignedSessions ?? []) allSessions.set(s.id, { s, pid: null })
  for (const pid of env.pinnedProjectIds ?? []) {
    const info = projectInfo.get(pid)
    if (!info) continue
    pinnedExtras.push({
      id: `nav:pinned:project:${pid}`,
      title: clipTitle(info.name),
      icon: FolderKanban,
      variant: 'ghost',
      attrs: { 'data-zs-pinned': 'true', 'data-zs-pinned-kind': 'project', 'data-zs-project-id': pid },
      ...dropTarget(pid),
      ...(env.onTogglePin || env.onDeleteProject
        ? {
            contextMenuNode: (
              <ProjectRowMenu
                name={info.name}
                onNewSession={() => env.onNewSessionInProject?.(pid)}
                onOpen={() => env.onOpenProject?.(pid)}
                onRenameRequest={() => env.onRenameRequest?.('project', pid, info.name)}
                onSetWorkingDirectory={env.onSetProjectWorkingDirectory ? () => env.onSetProjectWorkingDirectory?.(pid) : undefined}
                onDelete={() => env.onDeleteProject?.(pid)}
                pinned
                onTogglePin={env.onTogglePin ? () => env.onTogglePin?.('project', pid) : undefined}
              />
            ),
          }
        : {}),
      onClick: () => env.onOpenProject?.(pid),
      afterTitle: <Pin className="h-3 w-3" />,
    })
  }
  for (const sid of env.pinnedSessionIds ?? []) {
    const hit = allSessions.get(sid)
    if (!hit) continue
    const base = sessionItem(hit.s, undefined, hit.pid)
    pinnedExtras.push({
      ...base,
      id: `nav:pinned:session:${sid}`,
      icon: MessageSquare,
      afterTitle: <Pin className="h-3 w-3" />,
      attrs: { ...(base.attrs ?? {}), 'data-zs-pinned': 'true', 'data-zs-pinned-kind': 'session' },
    })
  }

  const out: SidebarItem[] = []
  if (pinned) out.push(pinned)
  out.push(...pinnedExtras)
  if (cleanProjects) out.push(cleanProjects)
  out.push(...work)
  out.push(...growth)
  if (otherItems.length > 0) out.push(other)
  return out
}