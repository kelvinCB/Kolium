import { lazy, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { Preview } from './Preview';
import { createPreviewApi } from './client';
import { ParityBoard } from './ParityBoard';
import { PasswordRecoveryPage } from './PasswordRecoveryPage';
import { ProductionRegister } from './ProductionRegister';
import { recoveryRouteFromURL } from './recoveryLocation';
import type { KoliumSocialProvider } from './socialSignIn';

const LegacyPricing = lazy(() => import('./LegacyPricing').then(m => ({ default: m.LegacyPricing })));
const root = createRoot(document.getElementById('root')!);
try {
    const landingURL = new URL(window.location.href);
    const production = import.meta.env.KOLIUM_AMPLIFY_PRIVATE_PRODUCTION === true;
    const recoveryRoute = production ? recoveryRouteFromURL(landingURL) : undefined;
    if (recoveryRoute?.page === 'reset' && recoveryRoute.cleanPath) {
        window.history.replaceState(null, '', recoveryRoute.cleanPath);
    }
    const accountLinkingEnabled = import.meta.env.KOLIUM_AMPLIFY_ACCOUNT_LINKING === true;
    const api = createPreviewApi(import.meta.env.AMPLIFY_BACKEND_URL, import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
    const board = import.meta.env.KOLIUM_AMPLIFY_UI_PARITY ? (revision: string, onTitleSaved: (id: string, title: string) => void, controls: {account: ReactNode; openCreate: () => void}) =>
        <ParityBoard key={revision} api={api} onTitleSaved={onTitleSaved} production={production} controls={controls} /> : undefined;
    const socialProviders: KoliumSocialProvider[] = [];
    if (import.meta.env.KOLIUM_AMPLIFY_GOOGLE_LOGIN) socialProviders.push('google');
    if (import.meta.env.KOLIUM_AMPLIFY_GITHUB_LOGIN) socialProviders.push('github');
    const registration = (production || import.meta.env.KOLIUM_AMPLIFY_MCP) && landingURL.pathname.replace(/\/+$/, '') === '/register';
    root.render(production && landingURL.pathname === '/pricing' && !recoveryRoute ?
        <Suspense fallback={<main role="status">Cargando…</main>}><LegacyPricing /></Suspense> : recoveryRoute ? <PasswordRecoveryPage api={api.recovery} route={recoveryRoute} /> :
        registration ? <ProductionRegister providers={socialProviders} begin={api.beginSocialSignIn} register={api.register} /> : <Preview api={api} board={board} socialProviders={socialProviders}
        accountLinkingEnabled={accountLinkingEnabled}
        openConnections={accountLinkingEnabled && landingURL.searchParams.get('profile') === 'connections'}
        landingErrorCode={landingURL.searchParams.get('error')}
        productionLogin={production} />);
} catch {
    root.render(<main><h1>Kolium</h1><p role="alert">No se pudo cargar Kolium. Intenta recargar la página.</p></main>);
}
