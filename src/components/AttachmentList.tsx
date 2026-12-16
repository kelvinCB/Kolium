import React, { useEffect, useState } from 'react';
import { Attachment } from '../utils/attachmentUtils';
import { FileText, Image, Film, Download, Trash2, ExternalLink } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

const privatePath = (url: string): string | null => {
    const pattern = /^\/api\/upload\/attachments\/[0-9a-f-]{36}\/[0-9]+_[a-zA-Z0-9._-]{1,230}$/i;
    if (pattern.test(url)) return url;
    try {
        // Existing links to this project's Attachments bucket use the same owner-scoped path.
        const configured = new URL(import.meta.env.VITE_SUPABASE_URL);
        const legacy = new URL(url);
        if (legacy.origin !== configured.origin) return null;
        const path = decodeURIComponent(legacy.pathname).replace(/^\/storage\/v1\/object\/public\/Attachments\//, '/api/upload/attachments/');
        return pattern.test(path) ? path : null;
    } catch {
        return null;
    }
};

function PrivateAttachmentActions({ path, name }: { path: string; name: string }) {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState<Blob | null>(null);
    const [previewUrl, setPreviewUrl] = useState('');
    useEffect(() => {
        if (!preview) return;
        const url = URL.createObjectURL(preview);
        setPreviewUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [preview]);
    const open = async (view: boolean) => {
        setPending(true);
        setError('');
        try {
            const { taskService } = await import('../services/taskService');
            const blob = await taskService.downloadPrivateAttachment(path);
            if (view && /^(image\/(png|jpeg|gif|webp)|video\/mp4|audio\/mpeg)$/.test(blob.type)) {
                setPreview(blob);
                return;
            }
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = name;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30_000);
        } catch {
            setError('Could not open this attachment. Check your session and try again.');
        } finally {
            setPending(false);
        }
    };
    return (
        <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={pending} data-testid="attachment-view-link" className="hover:underline" onClick={() => void open(true)}>View</button>
                <button type="button" disabled={pending} data-testid="attachment-download-btn" className="hover:underline" onClick={() => void open(false)}>Download</button>
                {pending && <span role="status">Loading…</span>}
            </div>
            {error && <p role="alert">{error}</p>}
            {preview && previewUrl && (
                preview.type.startsWith('image/') ? <img src={previewUrl} alt={name} className="max-h-40 rounded" /> :
                    preview.type.startsWith('video/') ? <video src={previewUrl} controls className="max-h-40 rounded" /> :
                        <audio src={previewUrl} controls />
            )}
        </div>
    );
}

interface AttachmentListProps {
    attachments: Attachment[];
    readonly?: boolean;
    onDelete?: (index: number) => void;
}

export const AttachmentList: React.FC<AttachmentListProps> = ({
    attachments,
    readonly = false,
    onDelete
}) => {
    const { theme } = useTheme();

    if (attachments.length === 0) return null;

    const getIcon = (type: Attachment['type']) => {
        switch (type) {
            case 'image': return <Image size={20} className="text-purple-500" />;
            case 'video': return <Film size={20} className="text-pink-500" />;
            default: return <FileText size={20} className="text-blue-500" />;
        }
    };

    return (
        <div className="space-y-3">
            {attachments.map((att, index) => {
                const path = privatePath(att.url);
                return (
                <div
                    key={`${att.name}-${index}`}
                    data-testid="attachment-item"
                    className={`group flex items-center p-3 rounded-lg border transition-all duration-200 ${theme === 'dark'
                        ? 'bg-gray-800 border-gray-700 hover:border-gray-600'
                        : 'bg-white border-gray-200 hover:border-indigo-200'
                        }`}
                >
                    {/* Icon / Preview */}
                    <div className={`p-2 rounded-lg mr-3 ${theme === 'dark' ? 'bg-gray-700' : 'bg-gray-50'
                        }`}>
                        {att.type === 'image' && !path ? (
                            <img
                                src={att.url}
                                alt={att.name}
                                className="w-10 h-10 object-cover rounded"
                                onError={(e) => {
                                    // Fallback to icon if load fails
                                    e.currentTarget.style.display = 'none';
                                    e.currentTarget.parentElement?.querySelector('svg')?.classList.remove('hidden');
                                }}
                            />
                        ) : null}
                        {/* Fallback Icon (hidden if image loads successfully) */}
                        <div className={`${att.type === 'image' && !path ? 'hidden' : 'block'}`}>
                            {getIcon(att.type)}
                        </div>
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0 mr-3">
                        <h4 className={`text-sm font-medium truncate ${theme === 'dark' ? 'text-gray-200' : 'text-gray-800'
                            }`}>
                            {att.name}
                        </h4>
                        <div className="flex items-center gap-2 mt-0.5">
                            <span className={`text-xs uppercase tracking-wider ${theme === 'dark' ? 'text-gray-500' : 'text-gray-400'
                                }`}>
                                {att.type}
                            </span>
                            {path ? <PrivateAttachmentActions key={path} path={path} name={att.name} /> : <a
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid="attachment-view-link"
                                className={`text-xs flex items-center gap-1 hover:underline ${theme === 'dark' ? 'text-indigo-400' : 'text-indigo-600'
                                    }`}
                            >
                                View <ExternalLink size={10} />
                            </a>}
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200">
                        {!path && <a
                            href={att.url}
                            download={att.name}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="attachment-download-btn"
                            className={`p-1.5 rounded-md transition-colors ${theme === 'dark' ? 'hover:bg-gray-700 text-gray-400 hover:text-gray-200' : 'hover:bg-gray-100 text-gray-500 hover:text-gray-700'
                                }`}
                            title="Download"
                        >
                            <Download size={16} />
                        </a>}

                        {!readonly && onDelete && (
                            <button
                                type="button"
                                onClick={() => onDelete(index)}
                                data-testid="attachment-delete-btn"
                                className={`p-1.5 rounded-md transition-colors ${theme === 'dark' ? 'hover:bg-red-900/30 text-gray-400 hover:text-red-400' : 'hover:bg-red-50 text-gray-500 hover:text-red-600'
                                    }`}
                                title="Remove attachment"
                            >
                                <Trash2 size={16} />
                            </button>
                        )}
                    </div>
                </div>
                );
            })}
        </div>
    );
};
