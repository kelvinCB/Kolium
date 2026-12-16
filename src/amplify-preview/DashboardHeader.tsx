import { useState, type ReactNode } from 'react';
import { Clock, Filter, LayoutGrid, Moon, Plus, Search, Sun, TreePine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ProgressIcon } from '../components/ProgressIcon';
import { LanguageToggle } from '../components/ui/LanguageToggle';
import { useTheme } from '../contexts/ThemeContext';
import type { Task } from '../types/Task';

export type DashboardView = 'board' | 'tree' | 'stats';
export function DashboardHeader({ account, openCreateForm, searchTerm, handleSearchChange, status, setStatus, view, setView }:{
    account: ReactNode; openCreateForm: () => void; searchTerm: string; handleSearchChange: (value:string)=>void;
    status: Task['status']|''; setStatus:(value:Task['status']|'')=>void;
    view:DashboardView; setView:(value:DashboardView)=>void;
}) {
    const { t } = useTranslation();
    const { theme, toggleTheme } = useTheme();
    const [showFilters, setShowFilters] = useState(false);
    const filter = {status, searchTerm};
    const setFilter=(value:{status?:Task['status']})=>setStatus(value.status??'');
    const setSearchTerm=handleSearchChange;
    return <>
      <header className={`bg-white border-b border-gray-200 shadow-sm ${theme === 'dark' ? 'dark:bg-gray-800 dark:text-white dark:border-gray-700' : ''}`}>
        <div className="px-4 sm:px-6 lg:px-8">
          {/* Desktop Header - Original Design */}
          <div className="hidden lg:flex items-center justify-between h-16">
            <div className="flex shrink-0 items-center gap-3 mr-4">
              <div className={`shrink-0 mobile-icon-animation`}>
                <img
                  src="/favicon.png"
                  alt="Kolium Logo"
                  className="w-10 h-10 rounded-lg object-contain"
                />
              </div>
              <div className="whitespace-nowrap">
                <h1 className={`text-xl font-bold ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'} mobile-logo-animation ${theme}`}>
                  {'Kolium'.split('').map((letter, index) => (
                    <span key={index}>{letter}</span>
                  ))}
                </h1>
                <p className={`text-sm ${theme === 'dark' ? 'text-gray-300' : 'text-gray-600'}`}>{t('app.subtitle')}</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row flex-1 gap-3 sm:gap-3">
              {/* Search area */}
              <div className="flex-1 flex justify-end items-center">
                <div className="relative w-60 sm:w-80 lg:w-60 min-[1330px]:w-80">
                  <Search className={`absolute left-3 top-1/2 transform -translate-y-1/2 ${theme === 'dark' ? 'text-gray-300' : 'text-gray-400'} w-4 h-4`} />
                  <input
                    type="search"
                  aria-label={t('common.search')}
                    placeholder={t('common.search')}
                    value={searchTerm}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    className={`pl-10 pr-4 py-2 w-full border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors duration-200 ${theme === 'dark' ? 'dark:bg-gray-800 dark:text-gray-100 dark:border-gray-700 dark:focus:ring-yellow-500' : ''}`}
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 sm:gap-4">
                <button
                  data-testid="add-task-button" aria-label={t('tasks.new_task')}
                  onClick={openCreateForm}
                  className={`flex items-center gap-2 px-5 py-2.5 ${theme === 'dark' ? 'bg-yellow-500 hover:bg-yellow-600 text-gray-900' : 'bg-indigo-600 hover:bg-indigo-700 text-white'} rounded-lg transition-colors duration-200 text-base font-medium shadow-sm`}
                >
                  <Plus size={18} />
                  <span className="hidden min-[1330px]:inline">{t('tasks.new_task')}</span>
                </button>
                {/* View Toggle */}
                <div className={`flex items-center space-x-2 p-1 rounded-lg ${theme === 'dark' ? 'bg-gradient-to-r from-gray-900 to-gray-800 border border-gray-700' : 'bg-gradient-to-r from-blue-50 to-indigo-50 border border-indigo-100'} shadow-sm`}>
                  <button
                    onClick={() => setView('tree')}
                    data-testid="tree-view-toggle"
                    title={t('nav.tree_view')} aria-label={t('nav.tree_view')} aria-pressed={view === 'tree'}
                    className={`
                      flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200
                      ${view === 'tree'
                        ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                        : (theme === 'dark' ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-200')}
                    `}
                  >
                    <TreePine size={18} />
                    <span className="hidden min-[1330px]:inline">{t('nav.tree_view')}</span>
                  </button>
                  <button
                    onClick={() => setView('board')}
                    data-testid="board-view-toggle"
                    title={t('nav.board_view')} aria-label={t('nav.board_view')} aria-pressed={view === 'board'}
                    className={`
                      flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200
                      ${view === 'board'
                        ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                        : (theme === 'dark' ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-200')}
                    `}
                  >
                    <LayoutGrid size={18} />
                    <span className="hidden min-[1330px]:inline">{t('nav.board_view')}</span>
                  </button>
                  <button
                    onClick={() => setView('stats')}
                    data-testid="stats-view-toggle"
                    title={t('nav.stats_view')} aria-label={t('nav.stats_view')} aria-pressed={view === 'stats'}
                    className={`
                      flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200
                      ${view === 'stats'
                        ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                        : (theme === 'dark' ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-200')}
                    `}
                  >
                    <Clock size={18} />
                    <span className="hidden min-[1330px]:inline">{t('nav.stats_view')}</span>
                  </button>
                </div>
              </div>

              {/* Account Menu - At the far right */}
              <div className="flex items-center ml-3">
                {account}
              </div>
            </div>
          </div>

          {/* Mobile Header - Three Level Design */}
          <div data-testid="mobile-header" className="lg:hidden">
            {/* Level 1: Logo and App Name */}
            <div className="flex items-center justify-center py-3">
              <div className="flex items-center gap-3">
                <div className={`p-2 ${theme === 'dark' ? 'bg-gray-700' : 'bg-indigo-100'} rounded-lg mobile-icon-animation`}>
                  <ProgressIcon
                    size={20}
                    className={`${theme === 'dark' ? 'text-yellow-400' : 'text-indigo-600'}`}
                    progress={75}
                  />
                </div>
                <h1 className={`text-lg font-bold ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'} mobile-logo-animation ${theme}`}>
                  {'Kolium'.split('').map((letter, index) => (
                    <span key={index}>{letter}</span>
                  ))}
                </h1>
              </div>
            </div>

            {/* Level 2: Search, Add Task, and View Buttons */}
            <div className="flex items-center gap-2 py-3 border-b border-gray-200 dark:border-gray-700">
              {/* Search */}
              <div className="flex-1 min-w-0 max-w-[140px] sm:max-w-none relative">
                <Search className={`absolute left-2.5 top-1/2 transform -translate-y-1/2 ${theme === 'dark' ? 'text-gray-300' : 'text-gray-400'} w-3.5 h-3.5`} />
                <input
                  type="search"
                  aria-label={t('common.search')}
                  placeholder={t('common.search')}
                  value={searchTerm}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  className={`pl-8 pr-2 py-1.5 w-full text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors duration-200 ${theme === 'dark' ? 'dark:bg-gray-800 dark:text-gray-100 dark:border-gray-700 dark:focus:ring-yellow-500' : ''}`}
                />
              </div>

              {/* Account Menu removed from here - moved to burger menu area */}

              {/* Add Task Button */}
              <button
                onClick={openCreateForm}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 ${theme === 'dark' ? 'bg-yellow-500 hover:bg-yellow-600 text-gray-900' : 'bg-indigo-600 hover:bg-indigo-700 text-white'} rounded-lg transition-colors duration-200 text-sm font-medium shadow-sm min-w-[40px] whitespace-nowrap`}
                data-testid="add-task-mobile-button" aria-label={t('tasks.new_task')}
              >
                <Plus size={18} />
                <span className="hidden min-[400px]:inline">{t('common.create')}</span>
              </button>

              {/* View Toggle Buttons with Background */}
              <div className={`flex items-center gap-0.5 p-1 rounded-lg ${theme === 'dark' ? 'bg-gradient-to-r from-gray-900 to-gray-800 border border-gray-700' : 'bg-gradient-to-r from-blue-50 to-indigo-50 border border-indigo-100'} shadow-sm`}>
                <button
                  onClick={() => setView('tree')}
                  data-testid="tree-view-toggle-mobile"
                  title={t('nav.tree_view')} aria-label={t('nav.tree_view')} aria-pressed={view === 'tree'}
                  className={`p-2 rounded-lg transition-colors duration-200 ${view === 'tree'
                    ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                    : (theme === 'dark' ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-200')
                    }`}
                >
                  <TreePine size={16} />
                </button>
                <button
                  onClick={() => setView('board')}
                  data-testid="board-view-toggle-mobile"
                  title={t('nav.board_view')} aria-label={t('nav.board_view')} aria-pressed={view === 'board'}
                  className={`p-2 rounded-lg transition-colors duration-200 ${view === 'board'
                    ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                    : (theme === 'dark' ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-200')
                    }`}
                >
                  <LayoutGrid size={16} />
                </button>
                <button
                  onClick={() => setView('stats')}
                  data-testid="stats-view-toggle-mobile"
                  title={t('nav.stats_view')} aria-label={t('nav.stats_view')} aria-pressed={view === 'stats'}
                  className={`p-2 rounded-lg transition-colors duration-200 ${view === 'stats'
                    ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                    : (theme === 'dark' ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-200')
                    }`}
                >
                  <Clock size={16} />
                </button>
              </div>
            </div>

            {/* Level 3: Theme Toggle, Filters, Account Menu and Burger Menu */}
            <div className="py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
                  {/* Language Toggle */}
                  <LanguageToggle />

                  {/* Theme Toggle */}
                  <button
                    onClick={toggleTheme}
                    className={`p-2 rounded-lg transition-colors duration-200 ${theme === 'dark'
                      ? 'bg-gray-700 hover:bg-gray-600 text-yellow-400'
                      : 'bg-gray-200 hover:bg-gray-300 text-gray-800'
                      }`}
                    title="Toggle Dark Mode"
                  >
                    {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
                  </button>

                  {/* Filters Button */}
                  <button
                    onClick={() => setShowFilters(!showFilters)}
                    className={`p-2 rounded-lg transition-colors duration-200 ${showFilters
                      ? (theme === 'dark' ? 'bg-gray-700 text-yellow-400' : 'bg-indigo-100 text-indigo-700')
                      : (theme === 'dark' ? 'text-gray-400 hover:bg-gray-700' : 'text-gray-400 hover:bg-gray-200')
                      }`}
                    title={t('common.filter')}
                    aria-label={t('common.filter')}
                  >
                    <Filter size={16} />
                  </button>

                  {/* Account Menu removed from here - moved to replace burger menu */}

                  {/* Inline Filters when active */}
                  {showFilters && (
                    <>
                      <div className="flex items-center gap-1">
                        <label className={`text-sm font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'}`}>
                          {t('tasks.status')}:
                        </label>
                        <select
                          value={filter.status || ''}
                          onChange={(e) => setFilter({ ...filter, status: e.target.value as Task['status'] || undefined })}
                          className={`px-3 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-transparent transition-colors duration-200 text-center ${theme === 'dark' ? 'dark:bg-gray-800 dark:text-gray-100 dark:border-gray-700 dark:focus:ring-yellow-500' : ''}`}
                          style={{ minWidth: '90px' }}
                        >
                          <option value="" className="text-center">{t('tasks.all_status')}</option>
                          <option value="Open" className="text-center">{t('tasks.status_open')}</option>
                          <option value="In Progress" className="text-center">{t('tasks.status_in_progress')}</option>
                          <option value="Review" className="text-center">{t('tasks.status_review')}</option>
                          <option value="Done" className="text-center">{t('tasks.status_done')}</option>
                        </select>
                      </div>

                      {/* Clear Filters */}
                      {(filter.status || filter.searchTerm) && (
                        <button
                          onClick={() => {
                            setFilter({});
                            setSearchTerm('');
                          }}
                          className={`px-2 py-1 text-xs ${theme === 'dark' ? 'text-gray-300 hover:text-gray-100' : 'text-gray-600 hover:text-gray-800'} hover:bg-gray-100 rounded transition-colors duration-200 ${theme === 'dark' ? 'dark:hover:bg-gray-700' : ''}`}
                        >
                          {t('common.clear_filters', {defaultValue:'Clear filters'})}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Account Menu - Replaced Burger Menu */}
                {account}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1">
        {/* Filters Section - Desktop Only */}
        <div className={`hidden lg:block bg-white border-b border-gray-200 px-4 sm:px-6 lg:px-8 py-4 ${theme === 'dark' ? 'dark:bg-gray-800 dark:text-gray-100 dark:border-gray-700' : ''}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center flex-wrap gap-4">
              <div className="flex items-center gap-3">
                <h3 className={`font-medium ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'}`}>{t('common.filter')}</h3>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`p-1 ${theme === 'dark' ? 'text-gray-400 hover:text-gray-300' : 'text-gray-400 hover:text-gray-600'} hover:bg-gray-100 rounded transition-colors duration-200 ${theme === 'dark' ? 'dark:hover:bg-gray-700' : ''}`}
                  title={t('common.filter')}
                  aria-label={t('common.filter')}
                >
                  <Filter size={16} />
                </button>
              </div>

              {showFilters && (
                <>
                  <div className="flex items-center gap-2">
                    <label className={`text-sm font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'}`}>
                      {t('tasks.status')}:
                    </label>
                    <select
                      value={filter.status || ''}
                      onChange={(e) => setFilter({ ...filter, status: e.target.value as Task['status'] || undefined })}
                      className={`px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-colors duration-200 ${theme === 'dark' ? 'dark:bg-gray-800 dark:text-gray-100 dark:border-gray-700 dark:focus:ring-yellow-500' : ''}`}
                    >
                      <option value="">{t('tasks.all_status')}</option>
                      <option value="Open">{t('tasks.status_open')}</option>
                      <option value="In Progress">{t('tasks.status_in_progress')}</option>
                      <option value="Review">{t('tasks.status_review')}</option>
                      <option value="Done">{t('tasks.status_done')}</option>
                    </select>
                  </div>

                  {/* Clear Filters */}
                  {(filter.status || filter.searchTerm) && (
                    <button
                      onClick={() => {
                        setFilter({});
                        setSearchTerm('');
                      }}
                      className={`px-3 py-2 text-sm ${theme === 'dark' ? 'text-gray-300 hover:text-gray-100' : 'text-gray-600 hover:text-gray-800'} hover:bg-gray-100 rounded-lg transition-colors duration-200 ${theme === 'dark' ? 'dark:hover:bg-gray-700' : ''}`}
                    >
                      {t('common.clear_filters', {defaultValue:'Clear filters'})}
                    </button>
                  )}
                </>
              )}
            </div>
            {/* Theme Toggle & Language */}
            <div className="flex items-center gap-2">
              <LanguageToggle />
              <button
                onClick={toggleTheme}
                className={`flex items-center gap-2 px-3 py-2 ${theme === 'dark' ? 'bg-gray-700 hover:bg-gray-600 text-yellow-400' : 'bg-gray-200 hover:bg-gray-300 text-gray-800'} rounded-lg transition-colors duration-200`}
                title="Toggle Dark Mode"
              >
                {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
                <span className="hidden sm:inline">{theme === 'light' ? t('theme.dark') : t('theme.light')}</span>
              </button>
            </div>
          </div>
        </div>

    </div>
    </>;
}
