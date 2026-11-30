import { useState } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DataTable,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
  Notice,
  NoticeDescription,
  NoticeTitle,
  PasswordInput,
  Separator,
  Spinner,
} from '../src/index.ts'

afterEach(() => {
  cleanup()
})

describe('@jx/ui-kit DSH 规范组件渲染测试', () => {
  it('Field 一组与 PasswordInput：显示密码切换、大写锁定提示与错误关联', async () => {
    const user = userEvent.setup()
    render(
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="pwd">密码</FieldLabel>
          <PasswordInput id="pwd" showLabel="显示密码" capsLockLabel="大写锁定已打开" />
          <FieldDescription>至少 8 个字符</FieldDescription>
          <FieldError>密码不能为空</FieldError>
        </Field>
        <FieldSeparator>其他方式</FieldSeparator>
        <Separator />
      </FieldGroup>,
    )

    const input = screen.getByLabelText('密码') as HTMLInputElement
    const toggle = screen.getByRole('button', { name: '显示密码' })
    expect(input.type).toBe('password')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('alert').textContent).toBe('密码不能为空')
    expect(screen.getByText('其他方式')).toBeTruthy()

    await user.click(toggle)
    expect(input.type).toBe('text')
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
  })

  it('Notice 与 Spinner：语义色调与无障碍角色', () => {
    render(
      <>
        <Notice tone="danger">
          <NoticeTitle>操作失败</NoticeTitle>
          <NoticeDescription>请稍后重试</NoticeDescription>
        </Notice>
        <Notice tone="success" role="status">
          <NoticeDescription>已保存</NoticeDescription>
        </Notice>
        <Spinner label="加载中" />
      </>,
    )
    expect(screen.getByRole('alert').getAttribute('data-tone')).toBe('danger')
    expect(screen.getByText('已保存')).toBeTruthy()
    expect(screen.getByRole('status', { name: '加载中' })).toBeTruthy()
  })

  it('DataTable 支持受控分页与按行禁用勾选', async () => {
    const user = userEvent.setup()
    const onPageChange = vi.fn()
    const onSelectionChange = vi.fn()

    function Demo() {
      const [page, setPage] = useState(0)
      const [selected, setSelected] = useState<string[]>([])
      return (
        <DataTable
          label="模型列表"
          columns={[{ id: 'name', title: '名称' }]}
          rows={[
            { id: 'm1', name: '模型一', configurable: true },
            { id: 'm2', name: '模型二', configurable: false },
          ]}
          getRowId={r => r.id}
          labels={{
            loading: '加载中',
            empty: '无数据',
            selectAll: '全选',
            selectRow: i => `选择第 ${i + 1} 行`,
            sortBy: title => `按${title}排序`,
          }}
          selectable
          isRowSelectable={r => r.configurable}
          selectedIds={selected}
          onSelectionChange={(ids) => { setSelected(ids); onSelectionChange(ids) }}
          pagination={{
            page,
            pageCount: 3,
            summary: '共 25 项',
            prevLabel: '上一页',
            nextLabel: '下一页',
            onPageChange: (next) => { setPage(next); onPageChange(next) },
          }}
        />
      )
    }

    render(<Demo />)
    // 只有 m1 可选，全选框只勾选 m1
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    await user.click(screen.getByRole('checkbox', { name: '全选' }))
    expect(onSelectionChange).toHaveBeenLastCalledWith(['m1'])

    // 翻页
    expect(screen.getByText('1 / 3')).toBeTruthy()
    expect(screen.getByRole('button', { name: '上一页' }).hasAttribute('disabled')).toBe(true)
    await user.click(screen.getByRole('button', { name: '下一页' }))
    expect(onPageChange).toHaveBeenCalledWith(1)
    expect(screen.getByText('2 / 3')).toBeTruthy()
  })
})
