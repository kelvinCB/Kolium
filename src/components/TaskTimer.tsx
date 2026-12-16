import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, Clock } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

import { playNotificationSound } from '../utils/audioUtils';

interface TaskTimerProps {
  taskId: string;
  isActive: boolean;
  elapsedTime: number; // in milliseconds
  onStart: (taskId: string) => void;
  onPause: (taskId: string) => void;
  compact?: boolean;
  disabled?: boolean;
  authoritative?: boolean;
  busy?: boolean;
}

const MAX_TIMER_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hours

const formatTime = (ms: number): string => {
  const seconds = Math.floor((ms / 1000) % 60);
  const minutes = Math.floor((ms / (1000 * 60)) % 60);
  const hours = Math.floor((ms / (1000 * 60 * 60)));

  return [
    hours.toString().padStart(2, '0'),
    minutes.toString().padStart(2, '0'),
    seconds.toString().padStart(2, '0'),
  ].join(':');
};

export const TaskTimer: React.FC<TaskTimerProps> = ({
  taskId,
  isActive,
  elapsedTime,
  onStart,
  onPause,
  compact = false,
  disabled = false,
  authoritative = false,
  busy = false
}) => {
  const { theme } = useTheme();
  const [currentTime, setCurrentTime] = useState(() => elapsedTime);
  const currentTimeRef = useRef(0);
  const elapsedTimeRef = useRef(elapsedTime);
  const onPauseRef = useRef(onPause);
  const taskIdRef = useRef(taskId);
  const lastNotificationTimeRef = useRef(0);

  useEffect(() => {
    elapsedTimeRef.current = elapsedTime;
  }, [elapsedTime]);

  useEffect(() => {
    onPauseRef.current = onPause;
  }, [onPause]);

  useEffect(() => {
    taskIdRef.current = taskId;
  }, [taskId]);

  // Intentionally keep taskId out of the interval effect deps.
  // We read taskId from taskIdRef.current inside the interval callback
  // to avoid restarting the timer when taskId changes without unmounting.

  // Keep display synchronized with external elapsed time updates.
  useEffect(() => {
    setCurrentTime(prev => {
      const next = Math.max(prev, elapsedTime);
      currentTimeRef.current = next;
      return next;
    });
  }, [elapsedTime]);

  // Tick only while active.
  useEffect(() => {
    if (authoritative || !isActive || disabled) return;

    // New active session: initialize notification throttle baseline.
    if (lastNotificationTimeRef.current === 0) {
      lastNotificationTimeRef.current = Date.now();
    }

    const interval = window.setInterval(() => {
      setCurrentTime(prevTime => {
        const nextTime = prevTime + 1000;
        const sessionDuration = Math.max(0, nextTime - elapsedTimeRef.current);

        // Check if we reached the 8-hour limit for this session
        if (sessionDuration >= MAX_TIMER_DURATION_MS) {
          const cappedTime = elapsedTimeRef.current + MAX_TIMER_DURATION_MS;
          currentTimeRef.current = cappedTime;
          window.clearInterval(interval);
          onPauseRef.current(taskIdRef.current);
          return cappedTime;
        }

        // Check if we should play a sound (every 10 minutes)
        const tenMinutesInMs = 10 * 60 * 1000;
        const previousMinutes = Math.floor(prevTime / tenMinutesInMs);
        const currentMinutes = Math.floor(nextTime / tenMinutesInMs);

        if (currentMinutes > previousMinutes) {
          const now = Date.now();
          if (now - lastNotificationTimeRef.current > 9 * 60 * 1000) {
            playNotificationSound();
            lastNotificationTimeRef.current = now;
          }
        }

        currentTimeRef.current = nextTime;
        return nextTime;
      });
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [isActive, disabled, authoritative]);

  // When inactive, keep latest authoritative elapsed time to avoid display jumps.
  useEffect(() => {
    if (isActive && !disabled) return;

    setCurrentTime(prev => {
      const next = Math.max(prev, elapsedTimeRef.current);
      currentTimeRef.current = next;
      return next;
    });

    // Reset throttle baseline between active sessions.
    lastNotificationTimeRef.current = 0;
  }, [isActive, disabled]);

  // Format time more compactly for mobile
  const formatTimeCompact = (ms: number): string => {
    const seconds = Math.floor((ms / 1000) % 60);
    const minutes = Math.floor((ms / (1000 * 60)) % 60);
    const hours = Math.floor((ms / (1000 * 60 * 60)));

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const displayed = authoritative ? elapsedTime : currentTime;
  return (
    <div className={`timer-component flex items-center gap-1 text-sm ${compact ? 'text-xs' : ''}`} data-testid="task-timer">
      <Clock className={`${compact ? "w-2.5 h-2.5" : "w-3 h-3 sm:w-4 sm:h-4"} ${theme === 'dark' ? 'text-gray-300' : 'text-gray-500'}`} />
      <span className={`font-mono text-xs sm:text-sm ${isActive && !disabled
        ? (theme === 'dark' ? 'text-green-400 font-bold' : 'text-green-600 font-bold')
        : (theme === 'dark' ? 'text-gray-300' : 'text-gray-600')
        }`} data-testid="elapsed-time">
        {compact ? (
          <span>{formatTimeCompact(displayed)}</span>
        ) : (
          <>
            <span className="hidden sm:inline">{formatTime(displayed)}</span>
            <span className="sm:hidden">{formatTimeCompact(displayed)}</span>
          </>
        )}
      </span>
      {!disabled && (
        isActive ? (
          <button
            type="button" disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              onPause(taskId);
            }}
            className={`${compact ? 'p-0.5' : 'p-0.5 sm:p-1'} ${theme === 'dark'
              ? 'text-orange-400 hover:text-orange-300 hover:bg-gray-700'
              : 'text-orange-500 hover:text-orange-700 hover:bg-orange-50'} rounded transition-all`}
            title="Pause timer"
            data-testid="pause-timer"
          >
            <Pause className={compact ? "w-2.5 h-2.5" : "w-3 h-3 sm:w-4 sm:h-4"} />
          </button>
        ) : (
          <button
            type="button" disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              onStart(taskId);
            }}
            className={`${compact ? 'p-0.5' : 'p-0.5 sm:p-1'} ${theme === 'dark'
              ? 'text-green-400 hover:text-green-300 hover:bg-gray-700'
              : 'text-green-500 hover:text-green-700 hover:bg-green-50'} rounded transition-all`}
            title="Start timer"
            data-testid="start-timer"
          >
            <Play className={compact ? "w-2.5 h-2.5" : "w-3 h-3 sm:w-4 sm:h-4"} />
          </button>
        )
      )}
    </div>
  );
};
