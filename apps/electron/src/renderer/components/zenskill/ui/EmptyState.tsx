/**
 * EmptyState — 空态三件套（对齐 v4.3 原型 `.empty` 文案位）
 *
 * 原型空态是**一句话 + 给一个动作**（如「没有待办，去『行动』捕获一件事」），
 * 不是只放一个图标或灰字。此前 4 页完全没有空态标记，用户看到的是空白区。
 *
 * 三件套：标题（发生了什么）+ 说明（可选，一句）+ 动作（可选，给下一步）。
 * 判据由门禁 `page_empty` / `empty_triplet` 检查，类名保持 `empty` 前缀以兼容既有判据。
 */
import React from 'react'

export interface EmptyStateProps {
  /** 一句话说明当前为什么空 */
  title: React.ReactNode
  /** 补充说明（可选） */
  hint?: React.ReactNode
  /** 下一步动作（可选）：按钮/链接 */
  action?: React.ReactNode
  /** 图标（可选） */
  icon?: React.ReactNode
  className?: string
}

export function EmptyState({ title, hint, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={
        'empty flex flex-col items-center justify-center gap-1.5 rounded border border-dashed border-border/40 px-4 py-6 text-center ' +
        (className ?? '')
      }
    >
      {icon ? <div className="text-muted-foreground/60">{icon}</div> : null}
      <div className="empty-title text-xs text-muted-foreground">{title}</div>
      {hint ? <div className="empty-hint text-[11px] text-muted-foreground/70">{hint}</div> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  )
}

export default EmptyState
