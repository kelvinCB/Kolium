import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Preview, type PreviewApi } from '../../amplify-preview/Preview';
import * as csv from '../../amplify-preview/taskCsv';

vi.mock('react-i18next', async (importOriginal) => {    const real = await importOriginal<typeof import('react-i18next')>();
    const {default: translations} = await import('../../locales/en.json');
    const account: Record<string,string> = translations.account;
    return {...real,useTranslation:()=>({t:(key:string)=>key.startsWith('account.') ? account[key.slice(8)]??key : key})};
});

const owner = { id: 'owner-A', email: 'owner@example.invalid' };
const fake = (getOwner: () => typeof owner) => ({
    getUser: vi.fn(async () => getOwner()), list: vi.fn(async () => []),
    profile:{load:vi.fn(async () => null)},
    exportBoardCsv: vi.fn(async () => 'title\nFixture'),
} as unknown as PreviewApi);

it('downloads the filtered selection from the signed-in account menu', async () => {
    const download = vi.spyOn(csv, 'downloadTasksCsv').mockImplementation(() => {});
    const api = fake(() => owner);
    render(<Preview api={api} board={(_revision, _saved, controls) => controls.renderAccount?.(['42'])} />);
    fireEvent.click(await screen.findByTestId('account-menu-button'));
    fireEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(screen.getByText(/may omit parent tasks|puede excluir tareas padre/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /filtered report|informe filtrado/i }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('title\nFixture'));
    expect(api.exportBoardCsv).toHaveBeenCalledWith('owner-A', ['42']);
    download.mockRestore();
});

it('does not download when the current account changes before download', async () => {
    const download = vi.spyOn(csv, 'downloadTasksCsv').mockImplementation(() => {});
    let current = owner;
    const api = fake(() => current);
    render(<Preview api={api} board={(_revision, _saved, controls) => controls.renderAccount?.(['42'])} />);
    fireEvent.click(await screen.findByTestId('account-menu-button'));
    current = {...owner, id:'owner-B'};
    fireEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(screen.getByText(/may omit parent tasks|puede excluir tareas padre/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /filtered report|informe filtrado/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La sesión cambió.');
    expect(download).not.toHaveBeenCalled();
    download.mockRestore();
});

it('requires an explicit complete-board selection and does not use the current filter', async () => {
    const download = vi.spyOn(csv, 'downloadTasksCsv').mockImplementation(() => {});
    const api = fake(() => owner);
    render(<Preview api={api} board={(_revision, _saved, controls) => controls.renderAccount?.(['42'])} />);
    fireEvent.click(await screen.findByTestId('account-menu-button'));
    fireEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(api.exportBoardCsv).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /board for reimport|tablero para reimportar/i }));
    await waitFor(() => expect(download).toHaveBeenCalled());
    expect(api.exportBoardCsv).toHaveBeenCalledWith('owner-A', 'complete');
    download.mockRestore();
});
