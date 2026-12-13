/**
 * PageHeader — 页面头基元（对齐 v4.3 原型 `ph(title,sub,right)`）
 *
 * 原型结构与取值：
 *   `.m-h` 高 `--hdr:42px`，左右 `--px:16px`，下边界线 `--line2`；内含 `.m-t`（标题 13.5px/600）与 `.hact`（右侧动作）
 *   `.m-sub` 独立 30px 副标题条，字号 10.5px、颜色 faint，同样有下边界线
 *
 * 字号取 `text-sm`(14px)/600，而非原型的 13.5px：`specs/design/type_code_map_v1.yaml` 把 13.5 列为
 * 「残余预算档（只减不增，→ 13 或 14）」，字号档位以 token 表为准；0.5px 差异肉眼不可辨，结构对齐不受影响。
 *
 * 为什么要收口：此前 16 页各写一套 —— 9 页走 `ZS.title`（14px/500）、4 页手写 `19px`（偏离权威）、
 * 3 页没有标题。尺寸只留这一处，页面不再自定字号。
 *
 * 契约：标题渲为 `<h1>`（可访问性 + 门禁 `grep '<h1'` 可数）。
 */
import React from 'react'
import type { LucideIcon } from 'lucide-react'

export interface PageHeaderProps {
  /** 页标题（渲染为 h1） */
  title: React.ReactNode
  /** 副标题：一句话说明；缺省则不渲染 30px 副标题条 */
  subtitle?: React.ReactNode
  /** 左侧图标 */
  icon?: LucideIcon
  /** 右侧动作槽 */
  actions?: React.ReactNode
  /** 追加到根节点的类 */
  className?: string
}

export function PageHeader({ title, subtitle, icon: Icon, actions, className }: PageHeaderProps) {
  return (
    <div className={'shrink-0 ' + (className ?? '')}>
      <div
        className="flex min-w-0 items-center gap-2 border-b border-border/30 px-4"
        style={{ height: 42 }}
      >
        {Icon ? <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" /> : null}
        <h1
          className="min-w-0 flex-1 truncate text-sm font-semibold leading-[1.35]"
          title={typeof title === 'string' ? title : undefined}
        >
          {title}
        </h1>
        {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
      </div>
      {subtitle ? (
        <div
          className="flex min-w-0 items-center gap-1.5 border-b border-border/30 px-4 text-[10.5px] text-muted-foreground/80 whitespace-nowrap overflow-hidden"
          style={{ height: 30 }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  )
}

export default PageHeader
