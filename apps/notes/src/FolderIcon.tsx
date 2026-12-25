import { useContext, useEffect, useState } from 'react'
import { Folder, FolderOpen, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useExplorerT } from './explorer-labels'
import {
  formatEmojiIcon,
  formatLucideIcon,
  isLikelyEmoji,
  LUCIDE_ICON_MAP,
  parseFolderIcon,
  searchEmojiIcons,
  searchLucideIcons,
} from './folder-icons'
import type { Folder as Group } from './organization'
import { Preferences } from './Settings'

export function FolderIcon({
  icon,
  expanded = false,
  fallback,
  className,
}: {
  icon?: string
  expanded?: boolean
  fallback?: React.ReactNode
  className?: string
}) {
  const parsed = parseFolderIcon(icon)
  if (parsed?.kind === 'lucide') {
    const entry = LUCIDE_ICON_MAP.get(parsed.id)
    if (entry) {
      const Icon = entry.Icon
      return <Icon aria-hidden="true" className={cn('shrink-0 stroke-[1.7]', className)} />
    }
  }
  if (parsed?.kind === 'emoji') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex shrink-0 items-center justify-center text-[14px] leading-none',
          className,
        )}
      >
        {parsed.value}
      </span>
    )
  }
  if (fallback) return <>{fallback}</>
  const DefaultIcon = expanded ? FolderOpen : Folder
  return <DefaultIcon aria-hidden="true" className={cn('shrink-0 stroke-[1.7]', className)} />
}

export function IconPickerDialog({
  target,
  description,
  fallback,
  onOpenChange,
  onSelect,
}: {
  target: { id: string; name: string; icon?: string } | null
  description?: string
  fallback?: React.ReactNode
  onOpenChange: (open: boolean) => void
  onSelect: (icon?: string) => void
}) {
  const et = useExplorerT()
  const { dir } = useContext(Preferences)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'lucide' | 'emoji'>('lucide')

  const targetId = target?.id
  const targetIcon = target?.icon
  useEffect(() => {
    if (!targetId) return
    setQuery('')
    setTab(parseFolderIcon(targetIcon)?.kind === 'emoji' ? 'emoji' : 'lucide')
  }, [targetId, targetIcon])

  const parsedCurrent = parseFolderIcon(target?.icon)
  const lucideMatches = searchLucideIcons(query)
  const emojiMatches = searchEmojiIcons(query)
  const trimmedQuery = query.trim()
  const canUseCustomEmoji =
    isLikelyEmoji(trimmedQuery) && !emojiMatches.some((entry) => entry.value === trimmedQuery)

  const iconBtnClass = (active: boolean) =>
    cn(
      'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-solid p-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      active
        ? 'border-primary bg-accent-soft text-primary'
        : 'border-transparent bg-transparent text-foreground hover:bg-accent',
    )

  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent
        dir={dir}
        className="w-[calc(100vw-24px)] max-w-[380px] gap-3 p-4"
        onOpenAutoFocus={(e) => {
          const input = (e.currentTarget as HTMLElement).querySelector<HTMLInputElement>(
            'input[data-icon-search]',
          )
          if (input) {
            e.preventDefault()
            input.focus()
          }
        }}
      >
        <DialogHeader className="gap-1 pe-6">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FolderIcon icon={target?.icon} fallback={fallback} className="size-4 text-primary" />
            <span>{et('Change icon')}</span>
          </DialogTitle>
          <DialogDescription>
            {description ?? et('Choose an icon or emoji for this folder.')}{' '}
            {target && <bdi className="font-medium text-foreground">{target.name}</bdi>}
          </DialogDescription>
        </DialogHeader>

        <div className="relative flex items-center">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-2.5 size-4 text-muted-foreground"
          />
          <Input
            data-icon-search=""
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={et('Search icons and emoji…')}
            aria-label={et('Search icons and emoji…')}
            className="h-9 ps-8 pe-8 text-[13px]"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={et('Cancel')}
              onClick={() => setQuery('')}
              className="absolute end-1 h-7 w-7 rounded-sm p-0 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </Button>
          )}
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as 'lucide' | 'emoji')} className="gap-2.5">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="lucide" className="text-[13px]">
              {et('Icons')}
              {trimmedQuery ? ` (${lucideMatches.length})` : ''}
            </TabsTrigger>
            <TabsTrigger value="emoji" className="text-[13px]">
              {et('Emoji')}
              {trimmedQuery ? ` (${emojiMatches.length + (canUseCustomEmoji ? 1 : 0)})` : ''}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="lucide" className="mt-0">
            <ScrollArea className="h-[232px] pe-1">
              {lucideMatches.length > 0 ? (
                <div className="grid grid-cols-7 gap-1 p-0.5 max-[380px]:grid-cols-6">
                  {lucideMatches.map((entry) => {
                    const Icon = entry.Icon
                    const active =
                      parsedCurrent?.kind === 'lucide' && parsedCurrent.id === entry.id
                    return (
                      <Tooltip key={entry.id}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            aria-label={entry.label}
                            aria-pressed={active}
                            onClick={() => onSelect(formatLucideIcon(entry.id))}
                            className={iconBtnClass(active)}
                          >
                            <Icon aria-hidden="true" className="size-[18px] stroke-[1.7]" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{entry.label}</TooltipContent>
                      </Tooltip>
                    )
                  })}
                </div>
              ) : (
                <p className="m-0 flex h-[180px] items-center justify-center text-[13px] text-muted-foreground">
                  {et('No matching icons')}
                </p>
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="emoji" className="mt-0">
            <ScrollArea className="h-[232px] pe-1">
              {canUseCustomEmoji && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelect(formatEmojiIcon(trimmedQuery))}
                  className="mb-2 h-8 w-full justify-start gap-2 text-[13px]"
                >
                  <span className="text-base leading-none">{trimmedQuery}</span>
                  <span>
                    {et('Use emoji')} {trimmedQuery}
                  </span>
                </Button>
              )}
              {emojiMatches.length > 0 ? (
                <div className="grid grid-cols-7 gap-1 p-0.5 max-[380px]:grid-cols-6">
                  {emojiMatches.map((entry) => {
                    const active =
                      parsedCurrent?.kind === 'emoji' && parsedCurrent.value === entry.value
                    return (
                      <Tooltip key={entry.value}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            aria-label={entry.label}
                            aria-pressed={active}
                            onClick={() => onSelect(formatEmojiIcon(entry.value))}
                            className={cn(iconBtnClass(active), 'text-[18px] leading-none')}
                          >
                            <span aria-hidden="true">{entry.value}</span>
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{entry.label}</TooltipContent>
                      </Tooltip>
                    )
                  })}
                </div>
              ) : !canUseCustomEmoji ? (
                <p className="m-0 flex h-[180px] items-center justify-center text-[13px] text-muted-foreground">
                  {et('No matching emoji')}
                </p>
              ) : null}
            </ScrollArea>
          </TabsContent>
        </Tabs>

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          {target?.icon ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onSelect(undefined)}
              className="text-muted-foreground hover:text-foreground"
            >
              {et('Remove icon')}
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {et('Cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function FolderIconPickerDialog({
  folder,
  onOpenChange,
  onSelect,
}: {
  folder: Group | null
  onOpenChange: (open: boolean) => void
  onSelect: (icon?: string) => void
}) {
  return (
    <IconPickerDialog
      target={folder}
      onOpenChange={onOpenChange}
      onSelect={onSelect}
    />
  )
}
