import type { LucideIcon } from 'lucide-react'

interface IconProps {
  icon: LucideIcon
  size?: number
  className?: string
  label?: string
}

export function Icon({ icon: IconComponent, size = 16, className, label }: IconProps) {
  return (
    <IconComponent
      size={size}
      className={className ? `inline-block ${className}` : 'inline-block'}
      aria-label={label}
      role={label ? 'img' : undefined}
    />
  )
}
