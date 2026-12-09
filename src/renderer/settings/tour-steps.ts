import type { TourStep } from '@/components/product-tour'

/** 步骤可能落在另一个页面上：切过去之后目标才会挂载 */
export type MainTourStep = TourStep & { leaf?: 'overview' | 'reminders' }

export const MAIN_TOUR_STEPS: MainTourStep[] = [
  {
    target: '[data-tour="nav"]',
    title: '左侧导航',
    body: '今天、回顾、提醒、设置四组。点组名展开或收起，点下面的条目切换页面。',
    placement: 'right'
  },
  {
    target: '[data-tour="search"]',
    title: '搜索设置',
    body: '记不清某项设置在哪，直接搜关键词，回车跳过去并高亮那一行。',
    placement: 'bottom'
  },
  {
    target: '[data-tour="overview"]',
    leaf: 'overview',
    title: '今天的概况',
    body: '当前状态、下一个提醒和今日打卡都在这里；右上角可以随时暂停全部提醒。',
    placement: 'bottom'
  },
  {
    target: '[data-tour="reminders"]',
    leaf: 'reminders',
    title: '提醒列表',
    body: '每条提醒的开关、间隔、下次时间和今日进度都在这一行；点右边的铅笔展开编辑面板。',
    placement: 'bottom'
  },
  {
    target: '[data-tour="create"]',
    leaf: 'reminders',
    title: '新建提醒',
    body: '从预设（喝水、护眼、拉伸…）挑一个直接开跑，或者建一条空白提醒自己配。',
    placement: 'left'
  },
  {
    title: '托盘里也能操作',
    body: '平时不用打开主窗口：左键托盘图标可以暂停、补打卡、开始专注，或看最近记录；右键是系统菜单。'
  }
]
