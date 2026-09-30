import { useEffect, useRef } from 'react'
import { Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'

/* 圆形模糊揭幕的主题切换按钮。改编自 beUI 的 ThemeToggle（MIT，beui.dev/licence）。
   只留 circle-blur 一种变体——另外三种（rectangle / circle / blinds）没有地方用，
   留着就是死代码；next-themes 和 motion/react 也不在本项目里，所以主题状态由外面
   传进来，reduce 直接查 matchMedia。

   原理是 View Transition：浏览器把切换前后的整页各拍一张快照，新快照用 clip-path
   从按钮中心放大、盖在旧快照上，同时把 blur 从 8px 收到 0。

   回调里必须**同步**改掉 data-theme。我们的主题最终当然要落盘并广播给托盘窗口，
   但那是异步的；等 IPC 回来，新快照早就拍完了，揭幕就会变成"什么也没变"。 */

const VT_STYLE_ID = 'softnotify-theme-vt'

/* 曲线沿用 Material 标准那条（0.4,0,0.2,1），正好也是本项目的签名缓动：
   圆形揭幕是对称展开，不是减速落定，所以不需要换。 */
const VT_CSS = `
/* 揭幕期间关掉 body 自己的换色过渡：body 上挂着 background/color 的 .25s ease，
   而揭幕要跑 700ms —— 两条一起跑，圆形边界上就会露出第二套正在插值的底色。
   data-sn-vt 在 startViewTransition 之前挂上、finished 之后摘掉，所以这只影响
   按钮触发的那一次；别的窗口改主题仍然走 body 自己的过渡。 */
html[data-sn-vt] body {
  transition: none;
}

html[data-sn-vt="circle-blur"]::view-transition-old(root) {
  animation: none;
  mix-blend-mode: normal;
}
html[data-sn-vt="circle-blur"]::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: sn-circle-blur-reveal 700ms cubic-bezier(0.4, 0, 0.2, 1);
}
@keyframes sn-circle-blur-reveal {
  from { clip-path: circle(0% at var(--sn-vt-origin, 50% 100%)); filter: blur(8px); }
  to   { clip-path: circle(150% at var(--sn-vt-origin, 50% 100%)); filter: blur(0px); }
}
`

/** 立刻改色，不等 IPC 回来；SettingsApp 里那个应用主题的效果之后会写同一个值 */
function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme
}

export function ThemeToggle({
  theme,
  onToggle,
  className,
  iconClassName
}: {
  /** 当前**生效**的主题；themeMode=system 时传解析出来的那个，不要传 system */
  theme: 'light' | 'dark'
  /** 用户点完之后把新值写回配置（落盘 + 广播给托盘和弹幕窗口） */
  onToggle: (next: 'light' | 'dark') => void
  className?: string
  iconClassName?: string
}): React.JSX.Element {
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (document.getElementById(VT_STYLE_ID)) return
    const el = document.createElement('style')
    el.id = VT_STYLE_ID
    el.textContent = VT_CSS
    document.head.appendChild(el)
  }, [])

  function toggle(): void {
    const next = theme === 'dark' ? 'light' : 'dark'
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => { finished: Promise<void> }
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce || typeof doc.startViewTransition !== 'function') {
      applyTheme(next)
      onToggle(next)
      return
    }
    const root = document.documentElement
    const rect = button.current?.getBoundingClientRect()
    if (rect) {
      // 从按钮自己的中心展开，而不是从页面底边——按钮在左下角，就该从左下角推开
      root.style.setProperty(
        '--sn-vt-origin',
        `${Math.round(rect.left + rect.width / 2)}px ${Math.round(rect.top + rect.height / 2)}px`
      )
    }
    root.dataset.snVt = 'circle-blur'
    doc.startViewTransition(() => {
      applyTheme(next)
      onToggle(next)
    }).finished.finally(() => {
      delete root.dataset.snVt
    })
  }

  return (
    <button
      ref={button}
      type="button"
      onClick={toggle}
      title={theme === 'dark' ? '切换到亮色' : '切换到暗色'}
      aria-label={theme === 'dark' ? '切换到亮色主题' : '切换到暗色主题'}
      className={cn(
        'flex size-6 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        className
      )}
    >
      {/* key 换掉会重新挂载，动画才会重播；同一个元素改 class 是不重播的 */}
      <span key={theme} className="theme-swap-in flex">
        {theme === 'dark' ? <Sun className={iconClassName} /> : <Moon className={iconClassName} />}
      </span>
    </button>
  )
}
