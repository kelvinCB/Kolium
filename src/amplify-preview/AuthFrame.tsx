import { useEffect, useState, type ReactNode } from 'react';
import { LanguageToggle } from '../components/ui/LanguageToggle';
import { ThemeProvider, useTheme } from '../contexts/ThemeContext';
import lightVideo from '../assets/images/login-illustration-light.mp4';
import darkVideo from '../assets/images/login-illustration-dark.mp4';
import lightPoster from '../assets/images/login-illustration-light-poster.jpg';
import darkPoster from '../assets/images/login-illustration-dark-poster.jpg';
import '../i18n';
import '../styles/logoAnimation.css';

function Wordmark({ mobile = false }: { mobile?: boolean }) {
    return <div aria-label="Kolium" data-testid={mobile ? 'app-logo-mobile' : 'app-logo-desktop'}
        className="text-3xl font-bold text-indigo-600 dark:text-indigo-400 mobile-logo-animation light dark:dark">
        {'Kolium'.split('').map((letter, index) => <span aria-hidden="true" className={mobile ? 'motion-reduce:!opacity-100 motion-reduce:animate-none' : 'drop-shadow-md motion-reduce:!opacity-100 motion-reduce:animate-none'} key={index}>{letter}</span>)}
    </div>;
}

function Illustration() {
    const { theme } = useTheme();
    const [display, setDisplay] = useState({ desktop: false, animate: false });
    useEffect(() => {
        if (!window.matchMedia) return;
        const wide = window.matchMedia('(min-width: 1024px)');
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const update = () => setDisplay({ desktop: wide.matches, animate: wide.matches && !motion.matches });
        update();
        wide.addEventListener('change', update);
        motion.addEventListener('change', update);
        return () => {
            wide.removeEventListener('change', update);
            motion.removeEventListener('change', update);
        };
    }, []);
    const poster = theme === 'dark' ? darkPoster : lightPoster;
    return <div className="relative hidden overflow-hidden bg-indigo-600 dark:bg-indigo-900 lg:block lg:w-1/2"
        data-testid="login-illustration">
        <div className="absolute left-12 top-10 z-20"><Wordmark /></div>
        {display.desktop && (display.animate
            ? <video aria-hidden="true" src={theme === 'dark' ? darkVideo : lightVideo} poster={poster}
                autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover object-left opacity-90" />
            : <img alt="" src={poster} className="absolute inset-0 h-full w-full object-cover object-left opacity-90" />)}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-indigo-900/20 to-transparent" />
    </div>;
}

export function AuthFrame({ children, withLanguageToggle = false }: { children: ReactNode; withLanguageToggle?: boolean }) {
    return <ThemeProvider>
        <main className="relative flex min-h-screen min-h-[100svh] bg-gradient-to-br from-indigo-50 via-purple-50 to-blue-100 dark:from-gray-900 dark:via-indigo-900 dark:to-blue-900">
            {withLanguageToggle && <div className="absolute right-4 top-4 z-30"><LanguageToggle /></div>}
            <Illustration />
            <div className="flex w-full flex-col items-center justify-center px-4 pb-8 pt-20 sm:px-6 lg:w-1/2 lg:px-8">
                <div className="w-full max-w-md space-y-6">
                    <div className="mb-8 flex justify-center lg:hidden"><Wordmark mobile /></div>
                    {children}
                </div>
            </div>
        </main>
    </ThemeProvider>;
}
