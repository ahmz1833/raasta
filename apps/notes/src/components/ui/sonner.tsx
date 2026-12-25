import * as React from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { AlertTriangle, CheckCircle2, Info, Loader2, OctagonX } from 'lucide-react'

import { Preferences } from '@/Settings'

function Toaster({ ...props }: ToasterProps) {
  const { dark, dir } = React.useContext(Preferences)

  return (
    <Sonner
      theme={dark ? 'dark' : 'light'}
      dir={dir}
      position={dir === 'rtl' ? 'bottom-left' : 'bottom-right'}
      className="toaster group font-sans"
      icons={{
        success: <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />,
        info: <Info className="size-4 text-muted-foreground" aria-hidden="true" />,
        warning: (
          <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        ),
        error: <OctagonX className="size-4 text-destructive" aria-hidden="true" />,
        loading: <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            'group toast rounded-lg border border-solid border-border bg-popover text-popover-foreground font-sans text-[13px] shadow-[0_10px_28px_-8px_rgb(0_0_0_/_0.22)]',
          title: 'font-medium text-foreground',
          description: 'text-muted-foreground',
          actionButton: 'bg-primary text-primary-foreground',
          cancelButton: 'bg-muted text-muted-foreground',
          closeButton: 'border-border bg-popover text-muted-foreground hover:text-foreground',
        },
      }}
      style={
        {
          '--normal-bg': 'var(--canvas)',
          '--normal-text': 'var(--ink)',
          '--normal-border': 'var(--line)',
          '--border-radius': 'calc(var(--radius) + 2px)',
          fontFamily: 'var(--family)',
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
