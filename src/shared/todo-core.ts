import type { TodoItem } from './types'

/** 待办真正开始提醒的时刻：事情时刻减去提前量 */
export function todoReminderAt(todo: TodoItem): number {
  return todo.dueAt - Math.max(0, todo.leadMinutes) * 60_000
}

/** 还会进入调度/“下一个”的待办：没勾掉，且这次提醒还没发过 */
export function isTodoPending(todo: TodoItem): boolean {
  return todo.doneAt === undefined && !todo.notified
}

/** 本地时区下某一天的起止（end 为次日零点，不含） */
export function dayBounds(now: Date = new Date()): { start: number; end: number } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  return { start, end }
}

/** 发生时刻落在今天的所有待办（包含已完成，便于今日列表回看） */
export function todosDueToday(todos: TodoItem[], now: Date = new Date()): TodoItem[] {
  const { start, end } = dayBounds(now)
  return todos
    .filter((todo) => todo.dueAt >= start && todo.dueAt < end)
    .sort((a, b) => Number(Boolean(a.doneAt)) - Number(Boolean(b.doneAt)) || a.dueAt - b.dueAt)
}

/** 发生时刻已经过去、但还没勾掉的待办；今天页用它提示“还有欠账” */
export function overdueTodos(todos: TodoItem[], now: Date = new Date()): TodoItem[] {
  const { start } = dayBounds(now)
  return todos.filter((todo) => todo.doneAt === undefined && todo.dueAt < start)
}

/** 下一次待办提醒；提前时刻已过时，仍可在事情开始时提醒 */
export function nextTodo(todos: TodoItem[], now: number = Date.now()): { todo: TodoItem; at: number } | null {
  let best: { todo: TodoItem; at: number } | null = null
  for (const todo of todos) {
    if (!isTodoPending(todo)) continue
    const early = todoReminderAt(todo)
    const at = early > now ? early : todo.dueAt
    if (at <= now) continue
    if (!best || at < best.at) best = { todo, at }
  }
  return best
}
