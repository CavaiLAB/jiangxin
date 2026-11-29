// shadcn base-nova 生成后适配独立页面的主题、紧凑间距和 React 18 ref。
import * as React from "react"
import { cn } from "cn"

export const Table = React.forwardRef(function Table(
  { className, ...props }: React.ComponentProps<"table">, ref: React.ForwardedRef<HTMLTableElement>
) {
  return (
    <div data-slot="table-container" className="w-full overflow-x-auto">
      <table ref={ref} data-slot="table" className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  )
})

export const TableHeader = React.forwardRef(function TableHeader(
  { className, ...props }: React.ComponentProps<"thead">, ref: React.ForwardedRef<HTMLTableSectionElement>
) {
  return (
    <thead ref={ref} data-slot="table-header" className={cn("bg-sunken/80", className)} {...props} />
  )
})

export const TableBody = React.forwardRef(function TableBody(
  { className, ...props }: React.ComponentProps<"tbody">, ref: React.ForwardedRef<HTMLTableSectionElement>
) {
  return (
    <tbody ref={ref} data-slot="table-body" className={cn("divide-y divide-border", className)} {...props} />
  )
})

export const TableRow = React.forwardRef(function TableRow(
  { className, ...props }: React.ComponentProps<"tr">, ref: React.ForwardedRef<HTMLTableRowElement>
) {
  return (
    <tr ref={ref} data-slot="table-row" className={cn("transition-colors hover:bg-sunken/60", className)} {...props} />
  )
})

export const TableHead = React.forwardRef(function TableHead(
  { className, ...props }: React.ComponentProps<"th">, ref: React.ForwardedRef<HTMLTableCellElement>
) {
  return (
    <th ref={ref} data-slot="table-head" className={cn("h-10 border-y border-border px-4 text-left align-middle text-xs font-medium whitespace-nowrap text-muted-foreground", className)} {...props} />
  )
})

export const TableCell = React.forwardRef(function TableCell(
  { className, ...props }: React.ComponentProps<"td">, ref: React.ForwardedRef<HTMLTableCellElement>
) {
  return (
    <td ref={ref} data-slot="table-cell" className={cn("px-4 py-4 align-middle text-foreground", className)} {...props} />
  )
})
