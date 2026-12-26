/**
 * ZenSkill 侧栏行右键菜单（会话行 / 项目行）。
 *
 * 复用应用现有 `useMenuComponents()` 原语，因此与原生 SessionMenu / ProjectMenu 视觉一致；
 * 动作全部走已有回调（AppShell / contextValue 提供），不引入第二套数据写入路径。
 */
import * as React from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  Archive,
  ArchiveRestore,
  Check,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  MailOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from 'lucide-react'
import { useMenuComponents } from '@/components/ui/menu-context'

export function RowRenameDialog({
  title,
  initial,
  onCancel,
  onSubmit,
}: {
  title: string
  initial: string
  onCancel: () => void
  onSubmit: (name: string) => void
}) {
  const { t } = useTranslation()
  const [val, setVal] = React.useState(initial)
  const submit = () => {
    const v = val.trim()
    if (v) onSubmit(v)
  }
  return createPortal(
    <div
      className="zs-modal-mask"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="zs-modal" role="dialog" aria-label={title}>
        <div className="zs-modal-title">{title}</div>
        <input
          className="zs-modal-input"
          value={val}
          autoFocus
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            else if (e.key === 'Escape') onCancel()
          }}
        />
        <div className="zs-modal-actions">
          <button type="button" className="zs-modal-btn" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="button" className="zs-modal-btn zs-primary" disabled={!val.trim()} onClick={submit}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export interface SessionRowMenuProps {
  title: string
  projectId: string | null
  projects: { id: string; name: string }[]
  isArchived?: boolean
  onOpen: () => void
  onMove: (projectId: string | null) => void
  onRenameRequest: (title: string) => void
  onMarkUnread?: () => void
  onArchive?: () => void
  onUnarchive?: () => void
  onDelete?: () => void
  pinned?: boolean
  onTogglePin?: () => void
}

export function SessionRowMenu({
  title,
  projectId,
  projects,
  isArchived,
  onOpen,
  onMove,
  onRenameRequest,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onDelete,
  pinned,
  onTogglePin,
}: SessionRowMenuProps) {
  const { t } = useTranslation()
  const { MenuItem, Separator, Sub, SubTrigger, SubContent } = useMenuComponents()

  return (
    <>
      <MenuItem onClick={onOpen}>
        <ExternalLink className="h-3.5 w-3.5" />
        <span className="flex-1">{t('common.open')}</span>
      </MenuItem>
      {projects.length > 0 && (
        <Sub>
          <SubTrigger className="pr-2">
            <FolderKanban className="h-3.5 w-3.5" />
            <span className="flex-1">{t('sessionMenu.projects')}</span>
          </SubTrigger>
          <SubContent>
            <MenuItem onClick={() => onMove(null)}>
              <Check className={projectId ? 'h-3.5 w-3.5 opacity-0' : 'h-3.5 w-3.5'} />
              <span className="flex-1">{t('sessionMenu.noProject')}</span>
            </MenuItem>
            <Separator />
            {projects.map((p) => {
              const bound = projectId === p.id
              return (
                <MenuItem key={p.id} onClick={() => onMove(p.id)}>
                  <Check className={bound ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5 opacity-0'} />
                  <span className="flex-1">{p.name}</span>
                </MenuItem>
              )
            })}
          </SubContent>
        </Sub>
      )}
      <MenuItem onClick={() => onRenameRequest(title)}>
        <Pencil className="h-3.5 w-3.5" />
        <span className="flex-1">{t('zenskill.shell.rename')}</span>
      </MenuItem>
      {onTogglePin && (
        <MenuItem onClick={onTogglePin}>
          {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          <span className="flex-1">{pinned ? t('zenskill.shell.unpin') : t('zenskill.shell.pin')}</span>
        </MenuItem>
      )}
      <Separator />
      {onMarkUnread && (
        <MenuItem onClick={onMarkUnread}>
          <MailOpen className="h-3.5 w-3.5" />
          <span className="flex-1">{t('sessionMenu.markAsUnread')}</span>
        </MenuItem>
      )}
      {isArchived && onUnarchive ? (
        <MenuItem onClick={onUnarchive}>
          <ArchiveRestore className="h-3.5 w-3.5" />
          <span className="flex-1">{t('sessionMenu.unarchive')}</span>
        </MenuItem>
      ) : (
        onArchive && (
          <MenuItem onClick={onArchive}>
            <Archive className="h-3.5 w-3.5" />
            <span className="flex-1">{t('sessionMenu.archive')}</span>
          </MenuItem>
        )
      )}
      {onDelete && (
        <>
          <Separator />
          <MenuItem onClick={onDelete} variant="destructive">
            <Trash2 className="h-3.5 w-3.5" />
            <span className="flex-1">{t('zenskill.shell.delete')}</span>
          </MenuItem>
        </>
      )}
    </>
  )
}

export interface ProjectRowMenuProps {
  name: string
  onNewSession: () => void
  onOpen: () => void
  onRenameRequest: () => void
  onSetWorkingDirectory?: () => void
  onDelete: () => void
  pinned?: boolean
  onTogglePin?: () => void
}

export function ProjectRowMenu({ name, onNewSession, onOpen, onRenameRequest, onSetWorkingDirectory, onDelete, pinned, onTogglePin }: ProjectRowMenuProps) {
  const { t } = useTranslation()
  const { MenuItem, Separator } = useMenuComponents()

  return (
    <>
      <MenuItem onClick={onNewSession}>
        <Plus className="h-3.5 w-3.5" />
        <span className="flex-1">{t('zenskill.shell.newInProject')}</span>
      </MenuItem>
      <MenuItem onClick={onOpen}>
        <ExternalLink className="h-3.5 w-3.5" />
        <span className="flex-1">{t('zenskill.shell.openProject')}</span>
      </MenuItem>
      <MenuItem onClick={onRenameRequest}>
        <Pencil className="h-3.5 w-3.5" />
        <span className="flex-1">{t('zenskill.shell.renameProject')}</span>
      </MenuItem>
      {onSetWorkingDirectory && (
        <MenuItem onClick={onSetWorkingDirectory}>
          <FolderOpen className="h-3.5 w-3.5" />
          <span className="flex-1">{t('zenskill.shell.setWorkingDir')}</span>
        </MenuItem>
      )}
      {onTogglePin && (
        <MenuItem onClick={onTogglePin}>
          {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          <span className="flex-1">{pinned ? t('zenskill.shell.unpin') : t('zenskill.shell.pin')}</span>
        </MenuItem>
      )}
      <Separator />
      <MenuItem onClick={onDelete} variant="destructive">
        <Trash2 className="h-3.5 w-3.5" />
        <span className="flex-1">{t('zenskill.shell.deleteProject')}</span>
      </MenuItem>
    </>
  )
}