import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardDialog } from './DashboardDialog';

export function TaskCsvExportDialog({ close, submit }: {
    close: () => void;
    submit: (mode: 'filtered' | 'complete') => Promise<void>;
}) {
    const {t} = useTranslation();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const locked = useRef(false);

    async function choose(mode: 'filtered' | 'complete') {
        if (locked.current) return;
        locked.current = true;
        setBusy(true); setError('');
        try { await submit(mode); close(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : t('account.csv_export_error')); }
        finally { locked.current = false; setBusy(false); }
    }

    return <DashboardDialog title={t('account.export_tasks')} close={()=>{if(!locked.current) close();}}>
        <div className="space-y-5 p-6">
            <section className="space-y-2">
                <button type="button" disabled={busy} onClick={()=>void choose('filtered')}
                    className="rounded border px-3 py-2 disabled:opacity-50">{t('account.csv_export_filtered')}</button>
                <p className="text-sm">{t('account.csv_export_filtered_desc')}</p>
            </section>
            <section className="space-y-2">
                <button type="button" disabled={busy} onClick={()=>void choose('complete')}
                    className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50">{t('account.csv_export_complete')}</button>
                <p className="text-sm">{t('account.csv_export_complete_desc')}</p>
            </section>
            {busy && <p role="status">{t('account.csv_export_preparing')}</p>}
            {error && <p role="alert">{error}</p>}
        </div>
    </DashboardDialog>;
}
