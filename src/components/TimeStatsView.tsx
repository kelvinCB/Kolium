import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { TaskTimeStats } from '../types/Task';
import { BarChart } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

interface TimeStatsViewProps {
  showLoadErrors?: boolean;
  // Accepts either a synchronous or asynchronous provider
  getTimeStatistics: (
    period: 'day' | 'week' | 'month' | 'year' | 'custom',
    startDate?: Date,
    endDate?: Date
  ) => TaskTimeStats[] | Promise<TaskTimeStats[]>;
}

export const TimeStatsView: React.FC<TimeStatsViewProps> = ({ getTimeStatistics, showLoadErrors = false }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [stats, setStats] = useState<TaskTimeStats[]>([]);
  const [loadError, setLoadError] = useState('');
  const [isLoading, setLoading] = useState(false);
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [isCustom, setIsCustom] = useState(false);

  useEffect(() => {
    let current = true;
    setStats([]);
    setLoadError('');
    setLoading(true);
    const load = async () => {
      if (isCustom && (!customStart || !customEnd)) { setLoading(false); return; }
      try {
        const readLocalDate = (value: string, end: boolean) => {
          const [y, m, d] = value.split('-').map(Number);
          return new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0);
        };
        const result = isCustom
          ? getTimeStatistics('custom', readLocalDate(customStart, false), readLocalDate(customEnd, true))
          : getTimeStatistics(period);
        if (Array.isArray(result)) {
          if (current) setStats(result);
        } else {
          const response = await result;
          if (current) setStats(response);
        }
      } catch (error) {
        if (current) setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar las estadísticas.');
      } finally {
        if (current) setLoading(false);
      }
    };
    void load();
    return () => { current = false; };
  }, [period, customStart, customEnd, isCustom, getTimeStatistics]);

  // Format time from milliseconds to readable format
  const formatTime = (ms: number): string => {
    const seconds = Math.floor((ms / 1000) % 60);
    const minutes = Math.floor((ms / (1000 * 60)) % 60);
    const hours = Math.floor((ms / (1000 * 60 * 60)));

    return `${hours}h ${minutes}m ${seconds}s`;
  };

  // Calculate percentage for chart
  const calculatePercentage = (timeSpent: number) => {
    const totalTimeSpent = stats.reduce((acc, curr) => acc + curr.timeSpent, 0);
    if (totalTimeSpent === 0) return 0;
    return (timeSpent / totalTimeSpent) * 100;
  };

  return (
    <div className={`h-full overflow-auto ${theme === 'dark' ? 'bg-gray-800' : ''}`}>
      <div className={`rounded-lg shadow-sm p-4 md:p-6 m-4 md:m-6 ${theme === 'dark' ? 'bg-gray-700' : 'bg-white'}`}>
        {/* Header - Desktop */}
        <div className="hidden md:block mb-6">
          <h2 className={`text-xl font-bold text-center mb-4 ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{t('stats_view.title')}</h2>

          <div className="flex justify-center items-center">
            <div className="flex items-center gap-4">
              <div className="flex">
                <button
                  onClick={() => { setPeriod('day'); setIsCustom(false); }}
                  className={`px-3 py-1 text-sm border-t border-b border-l rounded-l-lg ${period === 'day' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
                >
                  {t('stats_view.today')}
                </button>
                <button
                  onClick={() => { setPeriod('week'); setIsCustom(false); }}
                  className={`px-3 py-1 text-sm border-t border-b ${period === 'week' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
                >
                  {t('stats_view.this_week')}
                </button>
                <button
                  onClick={() => { setPeriod('month'); setIsCustom(false); }}
                  className={`px-3 py-1 text-sm border-t border-b ${period === 'month' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
                >
                  {t('stats_view.this_month')}
                </button>
                <button
                  onClick={() => { setPeriod('year'); setIsCustom(false); }}
                  className={`px-3 py-1 text-sm border-t border-b border-r rounded-r-lg ${period === 'year' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
                >
                  {t('stats_view.this_year')}
                </button>
              </div>

              <button
                onClick={() => setIsCustom(!isCustom)}
                className={`px-3 py-1 text-sm rounded-lg border ${isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
              >
                {t('stats_view.custom')}
              </button>
            </div>
          </div>
        </div>

        {/* Header - Mobile */}
        <div className="md:hidden mb-6">
          <h2 className={`text-lg font-bold mb-4 text-center ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{t('stats_view.title')}</h2>

          {/* Mobile Period Buttons - Two rows */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => { setPeriod('day'); setIsCustom(false); }}
                className={`px-3 py-2 text-sm rounded-lg border ${period === 'day' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
              >
                {t('stats_view.today')}
              </button>
              <button
                onClick={() => { setPeriod('week'); setIsCustom(false); }}
                className={`px-3 py-2 text-sm rounded-lg border ${period === 'week' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
              >
                {t('stats_view.this_week')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => { setPeriod('month'); setIsCustom(false); }}
                className={`px-3 py-2 text-sm rounded-lg border ${period === 'month' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
              >
                {t('stats_view.this_month')}
              </button>
              <button
                onClick={() => { setPeriod('year'); setIsCustom(false); }}
                className={`px-3 py-2 text-sm rounded-lg border ${period === 'year' && !isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
              >
                {t('stats_view.this_year')}
              </button>
            </div>
            <button
              onClick={() => setIsCustom(!isCustom)}
              className={`w-full px-3 py-2 text-sm rounded-lg border ${isCustom ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : theme === 'dark' ? 'border-gray-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
            >
              {t('stats_view.custom')} Range
            </button>
          </div>
        </div>

        {isCustom && (
          <div className="mb-6">
            {/* Desktop - Side by side */}
            <div className="hidden md:flex gap-4">
              <div>
                <label className={`block text-sm font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'} mb-1`}>{t('stats_view.start_date')}</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className={`px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${theme === 'dark' ? 'bg-gray-600 text-gray-100 border-gray-500' : 'bg-white text-gray-900 border-gray-300'}`}
                />
              </div>
              <div>
                <label className={`block text-sm font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'} mb-1`}>{t('stats_view.end_date')}</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className={`px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${theme === 'dark' ? 'bg-gray-600 text-gray-100 border-gray-500' : 'bg-white text-gray-900 border-gray-300'}`}
                />
              </div>
            </div>

            {/* Mobile - Side by side if screen is wide enough, otherwise stacked */}
            <div className="md:hidden flex flex-col sm:flex-row gap-4">
              <div className="flex-1">
                <label className={`block text-sm font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'} mb-1`}>{t('stats_view.start_date')}</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${theme === 'dark' ? 'bg-gray-600 text-gray-100 border-gray-500' : 'bg-white text-gray-900 border-gray-300'}`}
                />
              </div>
              <div className="flex-1">
                <label className={`block text-sm font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'} mb-1`}>{t('stats_view.end_date')}</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${theme === 'dark' ? 'bg-gray-600 text-gray-100 border-gray-500' : 'bg-white text-gray-900 border-gray-300'}`}
                />
              </div>
            </div>
          </div>
        )}

        {showLoadErrors && isLoading && <p role="status">Cargando estadísticas…</p>}
        {showLoadErrors && loadError && <p className="mb-6" role="alert">{loadError}</p>}
        {!(showLoadErrors && (loadError || isLoading)) && <div className="mb-6">
          {/* Desktop - Side by side */}
          <div className="hidden md:flex items-center justify-between">
            <h3 className={`text-lg font-medium ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{t('stats_view.total_time')}</h3>
            <span className={`text-2xl font-bold ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{formatTime(stats.reduce((acc, curr) => acc + curr.timeSpent, 0))}</span>
          </div>

          {/* Mobile - Stacked */}
          <div className="md:hidden text-center">
            <h3 className={`text-lg font-medium mb-2 ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{t('stats_view.total_time')}</h3>
            <span className={`text-2xl font-bold ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{formatTime(stats.reduce((acc, curr) => acc + curr.timeSpent, 0))}</span>
          </div>
        </div>}

        {showLoadErrors && (loadError || isLoading) ? null : stats.length > 0 ? (
          <div>
            <h3 className={`text-lg font-medium mb-4 ${theme === 'dark' ? 'text-gray-100' : 'text-gray-800'}`}>{t('stats_view.time_by_task')}</h3>
            <div className="space-y-3 md:space-y-4">
              {stats.map(task => (
                <div key={task.id} className={`p-3 md:p-4 rounded-lg ${theme === 'dark' ? 'bg-gray-600' : 'bg-gray-50'}`}>
                  {/* Desktop - Side by side */}
                  <div className="hidden md:flex justify-between mb-1">
                    <h4 className={`font-medium ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'}`}>{task.title}</h4>
                    <span className={theme === 'dark' ? 'text-gray-200' : ''}>{formatTime(task.timeSpent)}</span>
                  </div>

                  {/* Mobile - Stacked */}
                  <div className="md:hidden mb-2">
                    <h4 className={`font-medium mb-1 ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'}`}>{task.title}</h4>
                    <span className={`text-sm ${theme === 'dark' ? 'text-gray-200' : 'text-gray-600'}`}>{formatTime(task.timeSpent)}</span>
                  </div>

                  <div className={`w-full rounded-full h-2.5 ${theme === 'dark' ? 'bg-gray-700' : 'bg-gray-200'}`}>
                    <div
                      className="bg-indigo-600 h-2.5 rounded-full"
                      style={{ width: `${calculatePercentage(task.timeSpent)}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-center py-10">
            <BarChart size={48} className={`mx-auto mb-4 ${theme === 'dark' ? 'text-gray-500' : 'text-gray-300'}`} />
            <p className={theme === 'dark' ? 'text-gray-300' : 'text-gray-500'}>No time tracking data available for this period.</p>
            <p className={`text-sm ${theme === 'dark' ? 'text-gray-400' : 'text-gray-400'}`}>Start tracking time on your tasks to see statistics here.</p>
          </div>
        )}
      </div>
    </div>
  );
};
