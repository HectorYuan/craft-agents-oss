/**
 * 壳层侧栏导航收敛 —— 对齐 v4.3 V2「导航收敛为五项」。
 *
 * v4.3 审计条目 V2：
 *   主导航＝今日 / 全部会话 / 技能 / 设置 + 项目树 + 置顶区；
 *   洞察 / 行动 / 画像 / 助手 / 协同收进可折叠「更多」组，
 *   页面与 tab 全在，**收敛只发生在导航层**（能力零删除）。
 *
 * ★ 为什么在这里（而不是改 AppShell 的 links 字面量）
 *   本仓有「冲突面预算」门禁（scripts/check_conflict_budget.sh）：
 *   上游文件里每出现一行含 "zenskill" 的字样都要占预算。
 *   ⇒ 把「重排 / 收拢 / 新增更多组」的逻辑放在这里（路径含 zenskill ⇒ 豁免），
 *     AppShell 只包一层：`links={applyShellNavPolicy([...], { isExpanded, toggleExpanded, t })}`
 *     （1 行 import + 1 个默认折叠常量引用）。
 *
 * 不变式：
 *   1. 零删除 —— 传入的所有条目都会出现在输出里（只是换位置 / 挪进「更多」）；
 *   2. 零路由改动 —— 每个条目的 `onClick` / `id` / 高亮 `variant` 原样透传；
 *   3. 幂等 —— 对输出再跑一次结果不变（「更多」已存在时直接返回）。
 */
import { ChevronRight } from 'lucide-react'
import type { LinkItem, SidebarItem } from '@/components/app-shell/LeftSidebar'

/** 首次使用（或尚未保存折叠偏好）时默认折叠的侧栏分组 id。 */
export const ZENSKILL_SHELL_DEFAULT_COLLAPSED: readonly string[] = [
  'nav:labels',
  'nav:allSessions',
  'nav:skills',
  'nav:zenskill:more',
]

/** 一次性迁移标记：v4.3 导航收敛的分组对「已保存旧偏好」的 workspace 也默认折叠一次。 */
const SHELL_NAV_MIGRATION_MARK = 'zenskill-shell-nav-v43-collapsed-migrated'

/**
 * 读取侧栏折叠集合（替代 AppShell 里 workspace effect 原来的直读）。
 *
 * 旧用户的 localStorage 已保存过折叠偏好（不含新分组 id）⇒ 首次按新默认并入
 * 「更多 / 技能 / 全部会话 / 标签」并落盘一次；之后完全尊重用户自己的展开/收起。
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

/** 「更多」组首屏五项 —— v4.3：洞察 / 行动 / 画像 / 助手 / 协同。 */
const MORE_PRIMARY_IDS: readonly string[] = [
  'nav:zenskill:insights',
  'nav:zenskill:gtd',
  'nav:zenskill:profile',
  'nav:zenskill:assistant',
  'nav:zenskill:collab-overview',
]

/** 「更多」组尾部的原生低频入口（从首屏收起，能力保留）。 */
const MORE_NATIVE_IDS: readonly string[] = [
  'nav:labels',
  'nav:sources',
  'nav:pages',
  'nav:automations',
  'nav:whats-new',
]

export const SHELL_MORE_ID = 'nav:zenskill:more'

export interface ShellNavPolicyEnv {
  isExpanded: (id: string) => boolean
  toggleExpanded: (id: string) => void
  t: (key: string) => string
}

const isLink = (item: SidebarItem): item is LinkItem =>
  !('type' in item && (item as { type?: string }).type === 'separator')

const isZensillItem = (item: SidebarItem): boolean =>
  isLink(item) && item.id.startsWith('nav:zenskill:')

/** 从条目树里按 id 找条目（顶层 + 任意一级 items）。 */
function findByInnerId(items: SidebarItem[], id: string): LinkItem | undefined {
  for (const item of items) {
    if (!isLink(item)) continue
    if (item.id === id) return item
    if (item.items) {
      const hit = findByInnerId(item.items, id)
      if (hit) return hit
    }
  }
  return undefined
}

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

/** 去掉子项里的 ZenSkill 条目（它们已被提级 / 收进「更多」）。 */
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
 * 对 AppShell 的原生侧栏 `links` 做 v4.3 V2 收敛。
 *
 * 输入：AppShell 现有的 links 数组（原样，不改原对象）。
 * 输出：`导航（今日 / 全部会话 / 技能 / 设置）→ 项目 → 更多（折叠）`。
 */
export function applyShellNavPolicy(links: SidebarItem[], env: ShellNavPolicyEnv): SidebarItem[] {
  // 幂等：已收敛过就直接返回
  if (links.some((item) => isLink(item) && item.id === SHELL_MORE_ID)) return links

  const take = (id: string): LinkItem | undefined => links.find((item): item is LinkItem => isLink(item) && item.id === id)

  const today = take('nav:zenskill:overview')
  const allSessions = take('nav:allSessions')
  const skills = take('nav:skills')
  const projects = take('nav:projects')
  const settings = take('nav:settings')

  // 所有 ZenSkill 页面条目（不论原先挂在哪个原生分组的子项里）
  const zensillItems = collect(links, (item) => isZensillItem(item) && item.id !== 'nav:zenskill:overview')
  const byInnerId = new Map(zensillItems.map((item) => [item.id, item]))

  const usedTopLevel = new Set<string>([
    'nav:zenskill:overview',
    'nav:allSessions',
    'nav:skills',
    'nav:projects',
    'nav:settings',
    ...MORE_NATIVE_IDS,
  ])

  // ── 清理被收走的子项 ────────────────────────────────────────────
  const cleanAllSessions: LinkItem | undefined = allSessions && {
    ...allSessions,
    items: stripZensill(allSessions.items),
  }

  const cleanSkillsItems = stripZensill(skills?.items)
  const cleanSkills: LinkItem | undefined = skills && {
    ...skills,
    items: cleanSkillsItems.length > 0 ? cleanSkillsItems : undefined,
    expandable: cleanSkillsItems.length > 0,
  }

  const cleanProjectItems = trimSeparators(stripZensill(projects?.items))
  const cleanProjects: LinkItem | undefined = projects && {
    ...projects,
    items: cleanProjectItems.length > 0 ? cleanProjectItems : undefined,
    expandable: cleanProjectItems.length > 0,
  }

  // ── 「更多」组：5 个域入口 + 其余 ZenSkill 页 + 原生低频入口 ─────
  const primary = MORE_PRIMARY_IDS.map((id) => byInnerId.get(id)).filter((x): x is LinkItem => !!x)
  const primaryIds = new Set(primary.map((x) => x.id))
  const restZensill = zensillItems.filter((item) => !primaryIds.has(item.id))
  const nativeLowFreq = MORE_NATIVE_IDS.map(take).filter((x): x is LinkItem => !!x)
  // 零删除兜底：任何不在已知清单里的原生顶层条目（未来上游新增等）也收进「更多」尾部
  const unmatchedNative = links.filter(
    (item): item is LinkItem =>
      isLink(item) && !usedTopLevel.has(item.id) && !item.id.startsWith('nav:zenskill:'),
  )

  const moreItems: SidebarItem[] = [
    ...primary,
    ...(primary.length > 0 && (restZensill.length > 0 || nativeLowFreq.length + unmatchedNative.length > 0)
      ? [{ id: 'separator:zenskill-more-extra', type: 'separator' as const }]
      : []),
    ...restZensill,
    ...(restZensill.length > 0 && nativeLowFreq.length + unmatchedNative.length > 0
      ? [{ id: 'separator:zenskill-more-native', type: 'separator' as const }]
      : []),
    ...nativeLowFreq,
    ...unmatchedNative,
  ]

  const more: LinkItem = {
    id: SHELL_MORE_ID,
    title: env.t('zenskill.shell.more'),
    icon: ChevronRight,
    variant: 'ghost',
    expandable: moreItems.length > 0,
    expanded: env.isExpanded(SHELL_MORE_ID),
    onToggle: () => env.toggleExpanded(SHELL_MORE_ID),
    onClick: () => env.toggleExpanded(SHELL_MORE_ID),
    items: moreItems,
  }

  // ── 组装：导航四项（今日 / 全部会话 / 技能 / 设置）→ 项目 → 更多 ──
  const out: SidebarItem[] = []
  if (today) out.push({ ...today, sectionLabel: env.t('zenskill.shell.nav') })
  if (cleanAllSessions) out.push(cleanAllSessions)
  if (cleanSkills) out.push(cleanSkills)
  if (settings) out.push(settings)
  if (cleanProjects) out.push(cleanProjects)
  if (moreItems.length > 0) out.push(more)

  return out
}