import { describe, expect, it } from 'vitest'
import type { TodoItem } from '../src/shared/types'
import { dayBounds, isTodoPending, nextTodo, overdueTodos, todoReminderAt, todosDueToday } from '../src/shared/todo-core'

const at = (day: number, hour: number, minute = 0): number => new Date(2026, 9, day, hour, minute, 0, 0).getTime()

function todo(overrides: Partial<TodoItem> & Pick<TodoItem, 'id' | 'dueAt'>): TodoItem {
  return {
    name: overrides.id,
    leadMinutes: 15,
    priority: 'P1',
    createdAt: at(20, 8),
    notified: false,
    ...overrides
  }
}

describe('todoReminderAt', () => {
  it('提前量从事情时刻往前推', () => {
    expect(todoReminderAt(todo({ id: 'a', dueAt: at(20, 12), leadMinutes: 15 }))).toBe(at(20, 11, 45))
  })

  it('负提前量按 0 处理，不把提醒推到事情之后', () => {
    expect(todoReminderAt(todo({ id: 'a', dueAt: at(20, 12), leadMinutes: -30 }))).toBe(at(20, 12))
  })
})

describe('isTodoPending', () => {
  it('勾掉或已经提醒过都不再排程', () => {
    expect(isTodoPending(todo({ id: 'a', dueAt: at(20, 12) }))).toBe(true)
    expect(isTodoPending(todo({ id: 'a', dueAt: at(20, 12), doneAt: at(20, 9) }))).toBe(false)
    expect(isTodoPending(todo({ id: 'a', dueAt: at(20, 12), notified: true }))).toBe(false)
  })
})

describe('todosDueToday', () => {
  it('只收今天发生的待办，未完成排在已完成前，再按时刻排', () => {
    const list = [
      todo({ id: 'late', dueAt: at(20, 18) }),
      todo({ id: 'done', dueAt: at(20, 9), doneAt: at(20, 9, 5) }),
      todo({ id: 'early', dueAt: at(20, 9) }),
      todo({ id: 'tomorrow', dueAt: at(21, 9) })
    ]
    expect(todosDueToday(list, new Date(at(20, 12))).map((x) => x.id)).toEqual(['early', 'late', 'done'])
  })
})

describe('overdueTodos', () => {
  it('只算今天之前、仍未完成的待办', () => {
    const list = [
      todo({ id: 'old', dueAt: at(19, 18) }),
      todo({ id: 'old-done', dueAt: at(19, 18), doneAt: at(19, 19) }),
      todo({ id: 'today', dueAt: at(20, 8) })
    ]
    expect(overdueTodos(list, new Date(at(20, 12))).map((x) => x.id)).toEqual(['old'])
  })
})

describe('nextTodo', () => {
  it('在所有待发提醒里取最早，跳过已完成/已提醒/已过期的', () => {
    const now = at(20, 10)
    const list = [
      todo({ id: 'past', dueAt: at(20, 9, 30), leadMinutes: 60 }),
      todo({ id: 'later', dueAt: at(20, 13), leadMinutes: 15 }),
      todo({ id: 'earlier', dueAt: at(20, 12), leadMinutes: 30 }),
      todo({ id: 'done', dueAt: at(20, 11), leadMinutes: 0, doneAt: at(20, 9) }),
      todo({ id: 'notified', dueAt: at(20, 11), leadMinutes: 0, notified: true })
    ]
    expect(nextTodo(list, now)?.todo.id).toBe('earlier')
    expect(nextTodo(list, now)?.at).toBe(at(20, 11, 30))
  })

  it('错过提前提醒后，到点仍可提醒一次', () => {
    const item = todo({ id: 'lead', dueAt: at(20, 10, 30), leadMinutes: 60 })
    expect(nextTodo([item], at(20, 10))?.at).toBe(item.dueAt)
    expect(nextTodo([item], item.dueAt)).toBeNull()
  })

  it('没有可排的待办时返回 null', () => {
    expect(nextTodo([], at(20, 10))).toBeNull()
    expect(nextTodo([todo({ id: 'done', dueAt: at(20, 12), doneAt: at(20, 9) })], at(20, 10))).toBeNull()
  })
})

describe('dayBounds', () => {
  it('今天从本地零点到明天零点', () => {
    expect(dayBounds(new Date(at(20, 12)))).toEqual({ start: at(20, 0), end: at(21, 0) })
  })
})
