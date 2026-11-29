'use client'

import { useState, useEffect, useMemo, useCallback, memo } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { useApp } from './Providers'
import { useTheme } from 'next-themes'
import {
  HomeIcon,
  CogIcon,
  QuestionMarkCircleIcon,
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  XMarkIcon,
  SunIcon,
  MoonIcon,
  ComputerDesktopIcon,
} from '@heroicons/react/24/outline'
import { DarkModeToggle } from './DarkModeToggle'
import Image from 'next/image'
import { Logo } from './Logo'
import Footer from './Footer'

interface DashboardLayoutProps {
  children: React.ReactNode
  /** Lets the page use more of a large screen, for wide tables */
  wide?: boolean
}

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: HomeIcon },
  { name: 'Settings', href: '/settings', icon: CogIcon },
  { name: 'Help & support', href: '/help', icon: QuestionMarkCircleIcon },
]

// What shows in the desktop sidebar while it is open (hover or keyboard focus) or closed
const expandedOnly =
  'opacity-0 transition-opacity duration-200 group-hover/nav:opacity-100 group-has-[:focus-visible]/nav:opacity-100'
const collapsedOnly =
  'transition-opacity duration-200 group-hover/nav:opacity-0 group-has-[:focus-visible]/nav:opacity-0'
// The avatar is icon-sized while closed
const avatarSize =
  'h-5 w-5 transition-[width,height] duration-200 group-hover/nav:h-8 group-hover/nav:w-8 group-has-[:focus-visible]/nav:h-8 group-has-[:focus-visible]/nav:w-8'
// Hidden controls must not catch a tap meant to open the sidebar
const clickableWhenExpanded =
  'pointer-events-none group-hover/nav:pointer-events-auto group-has-[:focus-visible]/nav:pointer-events-auto'

export const DashboardLayout = memo(function DashboardLayout({ children, wide = false }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [analysisProgress, setAnalysisProgress] = useState<{current: number, total: number} | null>(null)
  const router = useRouter()
  const pathname = usePathname()
  const { user, logout } = useApp()
  const { theme } = useTheme()
  // The chosen theme is only known in the browser
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const ThemeIcon = mounted && theme === 'light' ? SunIcon : mounted && theme === 'dark' ? MoonIcon : ComputerDesktopIcon
  

  // Monitor background analysis progress - optimized polling
  useEffect(() => {
    const checkAnalysisProgress = () => {
      try {
        const progressData = localStorage.getItem('waxvalue_analysis_progress')
        if (progressData) {
          const progress = JSON.parse(progressData)
          if (progress.isRunning) {
            setAnalysisProgress({ 
              current: progress.current, 
              total: progress.total || 0
            })
            return true // Analysis is running
          }
        }
        setAnalysisProgress(null)
        return false // No analysis running
      } catch (error) {
        console.error('Failed to check analysis progress:', error)
        setAnalysisProgress(null)
        return false
      }
    }

    // Check immediately
    const isRunning = checkAnalysisProgress()

    // Only poll if analysis is running, with longer interval
    let interval: NodeJS.Timeout | null = null
    if (isRunning) {
      interval = setInterval(() => {
        const stillRunning = checkAnalysisProgress()
        if (!stillRunning) {
          clearInterval(interval!)
        }
      }, 2000) // Reduced frequency
    }

    return () => {
      if (interval) clearInterval(interval)
    }
  }, [])

  const handleLogout = useCallback(() => {
    logout()
    router.push('/')
  }, [logout, router])

  const toggleSidebar = useCallback(() => {
    setSidebarOpen(prev => !prev)
  }, [])

  // Memoize navigation items to prevent unnecessary re-renders
  const navigationItems = useMemo(() => navigation, [])

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col pb-14 lg:pb-0">
      {/* Mobile sidebar */}
      <div className={`fixed inset-0 z-50 lg:hidden 
        ${sidebarOpen ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75" onClick={() => setSidebarOpen(false)} />
        
        <div className="relative flex w-full max-w-xs flex-1 flex-col bg-white dark:bg-gray-900">
          <div className="absolute top-0 right-0 -mr-12 pt-2">
            <button
              type="button"
              className="ml-1 flex h-12 w-12 items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white touch-manipulation"
                onClick={toggleSidebar}
            >
              <span className="sr-only">Close sidebar</span>
              <XMarkIcon className="h-6 w-6 text-white" aria-hidden="true" />
            </button>
          </div>
          
          <div className="flex flex-shrink-0 items-center justify-center px-4 mt-[35px] mb-[20px] select-none">
            <Logo size="lg" className="scale-[1.17] pointer-events-none" />
          </div>
          
          <div className="mt-5 h-0 flex-1 overflow-y-auto">
          <nav className="space-y-1 px-2" role="navigation" aria-label="Main navigation" style={{ animation: 'fadeInUp 0.6s ease-out' }}>
            {navigationItems.map((item, index) => {
              const isActive = pathname === item.href
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  prefetch={true}
                  className={`group relative flex items-center px-3 py-3 text-base font-medium rounded-lg cursor-pointer touch-manipulation min-h-[44px] overflow-hidden transition-all duration-300 ease-out transform hover:scale-[1.02] hover:shadow-md hover:shadow-gray-200/50 dark:hover:shadow-gray-900/20 active:scale-[0.98] active:transition-transform active:duration-150 sidebar-nav-item ${
                    isActive
                      ? 'bg-primary-100 dark:bg-primary-900/50 text-primary-900 dark:text-primary-100 shadow-sm shadow-primary-200/30 dark:shadow-primary-900/20'
                      : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100 active:bg-gray-100 dark:active:bg-gray-700'
                  }`}
                  style={{ 
                    animation: `fadeInUp 0.6s ease-out ${index * 0.1}s both`,
                    animationFillMode: 'both'
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={`Navigate to ${item.name}${isActive ? ' (current page)' : ''}`}
                  onClick={(e) => {
                    setSidebarOpen(false)
                    // Create ripple effect
                    const ripple = document.createElement('span')
                    const rect = e.currentTarget.getBoundingClientRect()
                    const size = Math.max(rect.width, rect.height)
                    const x = e.clientX - rect.left - size / 2
                    const y = e.clientY - rect.top - size / 2
                    
                    ripple.style.cssText = `
                      position: absolute;
                      border-radius: 50%;
                      background: ${isActive ? 'rgba(59, 130, 246, 0.3)' : 'rgba(156, 163, 175, 0.3)'};
                      transform: scale(0);
                      animation: ripple 600ms linear;
                      left: ${x}px;
                      top: ${y}px;
                      width: ${size}px;
                      height: ${size}px;
                      pointer-events: none;
                    `
                    
                    e.currentTarget.appendChild(ripple)
                    
                    setTimeout(() => {
                      ripple.remove()
                    }, 600)
                  }}
                >
                    <item.icon
                      className={`mr-4 h-6 w-6 flex-shrink-0 transition-all duration-300 ${
                        isActive 
                          ? 'text-primary-500 dark:text-primary-400 scale-110' 
                          : 'text-gray-400 dark:text-gray-500 group-hover:text-gray-500 dark:group-hover:text-gray-400 group-hover:scale-105'
                      }`}
                      aria-hidden="true"
                      onAnimationEnd={(e) => {
                        // Add bounce animation on click
                        e.currentTarget.classList.add('icon-bounce')
                        setTimeout(() => {
                          e.currentTarget.classList.remove('icon-bounce')
                        }, 600)
                      }}
                    />
                    <span className="transition-all duration-300 group-hover:translate-x-0.5">
                      {item.name}
                    </span>
                    
                    {/* Active indicator */}
                    {isActive && (
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-primary-500 dark:bg-primary-400 rounded-full animate-pulse shadow-lg shadow-primary-500/50 dark:shadow-primary-400/50" />
                    )}
                  </Link>
                )
              })}
            </nav>
          </div>
          
          {/* Dark Mode Toggle */}
          <div className="px-4 py-3">
            <div className="w-full">
              <DarkModeToggle />
            </div>
          </div>
          
          <div className="flex flex-shrink-0 border-t border-gray-200 dark:border-gray-700 p-4">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                {user?.avatar ? (
                  <Image
                    className="h-8 w-8 rounded-full object-cover"
                    src={user.avatar}
                    alt={user.name || user.username}
                    width={32}
                    height={32}
                    onError={(e) => {
                      console.error('Avatar failed to load:', user.avatar)
                      e.currentTarget.style.display = 'none'
                    }}
                  />
                ) : (
                  <div className="h-8 w-8 bg-gray-300 dark:bg-gray-600 rounded-full flex items-center justify-center">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      {(user?.name || user?.username)?.charAt(0).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{user?.name || user?.username}</p>
                {user?.email && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">{user.email}</p>
                )}
                <button
                  onClick={handleLogout}
                  className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 flex items-center mt-1"
                >
                  <ArrowRightOnRectangleIcon className="h-3 w-3 mr-1" />
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Desktop sidebar: icons only, opening over the page on hover or keyboard focus */}
      <aside className="group/nav hidden lg:flex fixed inset-y-0 left-0 z-40 box-content w-[52px] flex-col overflow-hidden bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 transition-[width,box-shadow] duration-200 ease-out motion-reduce:transition-none hover:w-64 hover:delay-100 hover:shadow-xl has-[:focus-visible]:w-64 has-[:focus-visible]:shadow-xl">
        <div className="relative h-12 mt-[35px] mb-[20px] select-none pointer-events-none">
          <div className={`absolute inset-y-0 left-0 flex w-[52px] items-center justify-center ${collapsedOnly}`}>
            <Logo size="sm" variant="brandmark" className="!h-[22px]" disableLink />
          </div>
          <div className={`absolute inset-y-0 left-0 flex w-64 items-center justify-center ${expandedOnly}`}>
            <Logo size="lg" className="scale-[1.17]" disableLink />
          </div>
        </div>
        <nav className="flex-1 px-2 py-4 space-y-1" role="navigation" aria-label="Main navigation">
          {navigationItems.map((item) => {
            const isActive = pathname === item.href
            return (
              <Link
                key={item.name}
                href={item.href}
                className={`group flex items-center overflow-hidden px-2 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-primary-100 dark:bg-primary-900/50 text-primary-900 dark:text-primary-100'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <item.icon
                  className={`h-5 w-5 flex-shrink-0 ${
                    isActive ? 'text-primary-500 dark:text-primary-400' : 'text-gray-400 dark:text-gray-500 group-hover:text-gray-500 dark:group-hover:text-gray-400'
                  }`}
                  aria-hidden="true"
                />
                <span className={`ml-3 whitespace-nowrap ${expandedOnly}`}>{item.name}</span>
              </Link>
            )
          })}
        </nav>

        {/* Dark Mode Toggle: the current theme's icon when closed, all three choices when open */}
        <div className="relative">
          <div className={`pointer-events-none absolute inset-y-0 left-0 flex w-[52px] items-center justify-center ${collapsedOnly}`} aria-hidden="true">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
              <ThemeIcon className="h-5 w-5" />
            </span>
          </div>
          <div className={`w-64 px-2 py-3 ${expandedOnly} ${clickableWhenExpanded}`}>
            <DarkModeToggle />
          </div>
        </div>

        <div className="border-t border-gray-200 dark:border-gray-700 p-4">
          <div className="flex w-56 items-center">
            <div className="flex-shrink-0">
              {user?.avatar ? (
                <Image
                  className={`${avatarSize} rounded-full object-cover`}
                  src={user.avatar}
                  alt={user.name || user.username}
                  width={32}
                  height={32}
                  onError={(e) => {
                    console.error('Avatar failed to load:', user.avatar)
                    e.currentTarget.style.display = 'none'
                  }}
                />
              ) : (
                <div className={`${avatarSize} bg-gray-300 dark:bg-gray-600 rounded-full flex items-center justify-center`}>
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                    {(user?.name || user?.username)?.charAt(0).toUpperCase()}
                  </span>
                </div>
              )}
            </div>
            <div className={`ml-3 min-w-0 whitespace-nowrap ${expandedOnly}`}>
              <p className="truncate text-sm font-medium text-gray-700 dark:text-gray-300">{user?.name || user?.username}</p>
              {user?.email && (
                <p className="truncate text-xs text-gray-500 dark:text-gray-400">{user.email}</p>
              )}
              <button
                onClick={handleLogout}
                className={`text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 flex items-center mt-1 ${clickableWhenExpanded}`}
              >
                <ArrowRightOnRectangleIcon className="h-3 w-3 mr-1" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:pl-[53px] flex flex-col flex-1">
        {/* Background Analysis Banner - Only show when NOT on dashboard */}
        {analysisProgress && pathname !== '/dashboard' && (
          <div className="sticky top-0 z-20 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-3 shadow-sm animate-slide-down">
            <div className="max-w-7xl mx-auto flex items-center justify-between">
              <div className="flex items-center space-x-4 flex-1">
                <svg className="wave-svg" style={{height: '40px', width: '40px'}} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 38.05">
                  <path className="wave-line wave-line-1" d="M0.91,15L0.78,15A1,1,0,0,0,0,16v6a1,1,0,1,0,2,0s0,0,0,0V16a1,1,0,0,0-1-1H0.91Z"/>
                  <path className="wave-line wave-line-2" d="M6.91,9L6.78,9A1,1,0,0,0,6,10V28a1,1,0,1,0,2,0s0,0,0,0V10A1,1,0,0,0,7,9H6.91Z"/>
                  <path className="wave-line wave-line-3" d="M12.91,0L12.78,0A1,1,0,0,0,12,1V37a1,1,0,1,0,2,0s0,0,0,0V1a1,1,0,0,0-1-1H12.91Z"/>
                  <path className="wave-line wave-line-4" d="M18.91,10l-0.12,0A1,1,0,0,0,18,11V27a1,1,0,1,0,2,0s0,0,0,0V11a1,1,0,0,0-1-1H18.91Z"/>
                  <path className="wave-line wave-line-5" d="M24.91,15l-0.12,0A1,1,0,0,0,24,16v6a1,1,0,0,0,2,0s0,0,0,0V16a1,1,0,0,0-1-1H24.91Z"/>
                  <path className="wave-line wave-line-6" d="M30.91,10l-0.12,0A1,1,0,0,0,30,11V27a1,1,0,1,0,2,0s0,0,0,0V11a1,1,0,0,0-1-1H30.91Z"/>
                  <path className="wave-line wave-line-7" d="M36.91,0L36.78,0A1,1,0,0,0,36,1V37a1,1,0,1,0,2,0s0,0,0,0V1a1,1,0,0,0-1-1H36.91Z"/>
                  <path className="wave-line wave-line-8" d="M42.91,9L42.78,9A1,1,0,0,0,42,10V28a1,1,0,1,0,2,0s0,0,0,0V10a1,1,0,0,0-1-1H42.91Z"/>
                  <path className="wave-line wave-line-9" d="M48.91,15l-0.12,0A1,1,0,0,0,48,16v6a1,1,0,1,0,2,0s0,0,0,0V16a1,1,0,0,0-1-1H48.91Z"/>
                </svg>
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {analysisProgress.total > 0 
                      ? `Processing ${analysisProgress.current} of ${analysisProgress.total} items`
                      : 'Preparing inventory analysis...'}
                  </p>
                  <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mt-1.5 max-w-xs overflow-hidden">
                    <div 
                      className="progress-flow h-2 rounded-full transition-all duration-300"
                      style={{ width: `${analysisProgress.total > 0 ? Math.min(Math.max((analysisProgress.current / analysisProgress.total) * 100, 2), 100) : 25}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="sticky top-0 z-10 lg:hidden pl-1 pt-1 sm:pl-3 sm:pt-3 bg-gray-50 dark:bg-gray-900">
          <button
            type="button"
            className="-ml-0.5 -mt-0.5 h-12 w-12 inline-flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500 touch-manipulation active:bg-gray-100 dark:active:bg-gray-800"
                onClick={toggleSidebar}
          >
            <span className="sr-only">Open sidebar</span>
            <Bars3Icon className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
        <main className="flex-1">
          <div className="py-6">
            <div className={`${wide ? 'max-w-[1600px]' : 'max-w-7xl'} mx-auto px-4 sm:px-6 lg:px-8`}>
              {children}
            </div>
          </div>
        </main>
      </div>
      
      {/* Phones and tablets keep the three pages one tap away */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid h-14 grid-cols-3 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 lg:hidden"
        aria-label="Pages"
      >
        {navigationItems.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.name}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-xs font-medium focus-visible:!-outline-offset-2 ${
                isActive ? 'text-primary-700 dark:text-primary-300' : 'text-gray-600 dark:text-gray-400'
              }`}
            >
              {/* A bar as well as colour marks the current page */}
              {isActive && <span className="absolute left-1/2 top-0 h-0.5 w-12 -translate-x-1/2 rounded-full bg-primary-600 dark:bg-primary-400" />}
              <item.icon className="h-6 w-6" aria-hidden="true" />
              {item.href === '/help' ? 'Help' : item.name}
            </Link>
          )
        })}
      </nav>

      {/* Footer - below sidebar and content, aligned with content area */}
      <div className="lg:pl-[53px]">
        <Footer 
          wide={wide}
          logo={<Logo size="lg" variant="horizontal" className="scale-[1.17] origin-left" />}
          strapline="Keep your Discogs prices in sync with the market"
          homeLink="/dashboard"
          settingsLink={null}
        />
      </div>
    </div>
  )
})