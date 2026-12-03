import { type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Selects in Settings: borderless soft track, same height as the other controls. */
export const settingsSelectClass = cn(
  'h-7 rounded-[7px] border-0 bg-[#F4F4F5] px-3 text-[12.5px] font-medium text-[#18181B] outline-none disabled:opacity-50',
  'dark:bg-[#27272a] dark:text-[#fafafa]',
)

export const settingsFieldClass =
  'h-7 rounded-[7px] border-0 bg-[#F4F4F5] px-2.5 text-[12.5px] text-[#18181B] shadow-none outline-none placeholder:text-[#A1A1AA] focus-visible:ring-2 focus-visible:ring-[#18181B]/15 dark:bg-[#27272a] dark:text-[#fafafa] dark:placeholder:text-[#71717A] dark:focus-visible:ring-white/20'

export const settingsSoftButtonClass =
  'h-7 rounded-[7px] border-0 bg-[#F4F4F5] px-3 text-[12.5px] font-medium text-[#18181B] shadow-none hover:bg-[#EAEAEB] dark:bg-[#27272a] dark:text-[#fafafa] dark:hover:bg-[#3f3f46]'

export const settingsPrimaryButtonClass =
  'h-7 rounded-[7px] border-0 bg-[#18181B] px-3 text-[12.5px] font-medium text-white shadow-none hover:bg-[#27272a] dark:bg-[#fafafa] dark:text-[#18181B] dark:hover:bg-[#e4e4e7]'

export const settingsDangerButtonClass =
  'h-7 rounded-[7px] border-0 bg-[#FEF2F2] px-3 text-[12.5px] font-medium text-[#DC2626] shadow-none hover:bg-[#FEE2E2] dark:bg-red-500/15 dark:text-red-400 dark:hover:bg-red-500/25'

export function SettingsSwitch({
  id,
  checked,
  disabled,
  label,
  onChange,
}: {
  id?: string
  checked: boolean
  disabled?: boolean
  label?: string
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50',
        checked ? 'justify-end bg-[#18181B] dark:bg-[#fafafa]' : 'justify-start bg-[#E4E4E7] dark:bg-[#3f3f46]',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none size-3.5 rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.06)]',
          checked ? 'bg-white dark:bg-[#18181B]' : 'bg-white dark:bg-[#fafafa]',
        )}
      />
    </button>
  )
}

export function SettingsSegmented<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: { id: T; label: string }[]
  disabled?: boolean
  onChange: (id: T) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-[7px] bg-[#F4F4F5] p-0.5 dark:bg-[#27272a]"
    >
      {options.map((option) => {
        const selected = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            className={cn(
              'h-6 rounded-[5px] px-3 text-[12.5px] disabled:opacity-50',
              selected
                ? 'bg-white font-medium text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:bg-[#3f3f46] dark:text-[#fafafa]'
                : 'font-normal text-[#71717A] hover:text-[#18181B] dark:text-[#a1a1aa] dark:hover:text-[#fafafa]',
            )}
            onClick={() => {
              if (!selected) onChange(option.id)
            }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function SettingsRow({
  label,
  description,
  htmlFor,
  children,
  extra,
  className,
}: {
  label: ReactNode
  description?: ReactNode
  htmlFor?: string
  children?: ReactNode
  extra?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2.5 py-[15px]',
        className,
      )}
    >
      <div className="min-w-0">
        {htmlFor ? (
          <Label htmlFor={htmlFor} className="text-[13.5px] font-normal leading-5 text-[#18181B] dark:text-[#fafafa]">
            {label}
          </Label>
        ) : (
          <div className="text-[13.5px] font-normal leading-5 text-[#18181B] dark:text-[#fafafa]">{label}</div>
        )}
        {description ? (
          <div className="mt-[3px] text-[12px] leading-[1.45] text-[#A1A1AA] dark:text-[#71717A]">{description}</div>
        ) : null}
      </div>
      {children != null ? (
        <div className="flex items-center justify-end self-center">{children}</div>
      ) : (
        <span />
      )}
      {extra ? <div className="col-span-2 min-w-0">{extra}</div> : null}
    </div>
  )
}

export function SettingsSection({
  title,
  children,
  className,
  id,
}: {
  title?: ReactNode
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section id={id} className={cn(title ? 'mt-6 first:mt-0' : undefined, className)}>
      {title ? (
        <h3 className="flex items-center gap-2 text-[13.5px] font-medium text-[#18181B] dark:text-[#fafafa]">{title}</h3>
      ) : null}
      <div className={cn('divide-y divide-[#F0F0F2] dark:divide-white/10', title && 'mt-0.5')}>{children}</div>
    </section>
  )
}
