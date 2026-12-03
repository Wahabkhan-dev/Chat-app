"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { getApiBaseUrl, getToken } from '@/lib/api';

// Must match WIPE_OWNER_USER_ID in Back-End/services/chatWipeService.js (the server enforces it).
export const WIPE_OWNER_USER_ID = '50';

interface WipeSummary {
  rows: { messages: number; reactions: number; deliveries: number; reads: number; tempFiles: number };
  storage: Record<string, { files: number; bytes: number }>;
}

interface WipeResult {
  rows: { messages: number; tempFiles: number };
  storage: Record<string, number>;
  errors: string[];
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

// Plain fetch rather than lib/api's request(): the wipe can outlast its 20 s timeout, and a
// 403 here means "not the owner", not an expired session, so the token must not be cleared.
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `Request failed (${res.status})`);
  return data as T;
}

const ChatStorageWipe: React.FC = () => {
  const [summary, setSummary] = useState<WipeSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [wiping, setWiping] = useState(false);
  const [lastResult, setLastResult] = useState<WipeResult | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      setSummary(await call<WipeSummary>('/maintenance/chat-storage'));
    } catch (err) {
      toast({ title: 'Could not load storage summary', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadSummary(); }, [loadSummary]);

  const handleWipe = async () => {
    setWiping(true);
    try {
      const result = await call<WipeResult>('/maintenance/chat-storage/wipe', {
        method: 'POST',
        body: JSON.stringify({ confirm: confirmText }),
      });
      setLastResult(result);
      setDialogOpen(false);
      setConfirmText('');
      const files = Object.values(result.storage).reduce((a, b) => a + b, 0);
      toast({
        title: 'Chat & storage deleted',
        description: `${result.rows.messages} messages and ${files} files deleted.`,
        variant: result.errors.length ? 'destructive' : undefined,
      });
      void loadSummary();
    } catch (err) {
      toast({ title: 'Delete failed', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setWiping(false);
    }
  };

  const totalFiles = summary ? Object.values(summary.storage).reduce((a, s) => a + s.files, 0) : 0;
  const totalBytes = summary ? Object.values(summary.storage).reduce((a, s) => a + s.bytes, 0) : 0;

  return (
    <div className="bg-card rounded-2xl border border-destructive/40 shadow-sm p-4 md:p-8">
      <div className="flex items-start gap-3 mb-4">
        <TriangleAlert className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
        <div>
          <h3 className="text-xl font-bold font-headline">Delete chat &amp; storage</h3>
          <p className="text-sm text-muted-foreground font-medium leading-relaxed">
            Permanently deletes every message (with reactions, delivery and read receipts), all temp-file
            shares, and all chat files in storage — for everyone. Favourites, avatars, users, groups and
            notifications are kept. This cannot be undone.
          </p>
        </div>
      </div>

      <div className="rounded-xl bg-muted/30 border border-border p-4 mb-4 text-sm">
        {loading && !summary ? (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : summary ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Messages" value={summary.rows.messages.toLocaleString()} />
            <Stat label="Temp shares" value={summary.rows.tempFiles.toLocaleString()} />
            <Stat label="Files" value={totalFiles.toLocaleString()} />
            <Stat label="Storage" value={formatBytes(totalBytes)} />
          </div>
        ) : (
          <span className="text-muted-foreground">Summary unavailable.</span>
        )}
      </div>

      {lastResult && (
        <p className="text-sm text-muted-foreground mb-4">
          Last run: {lastResult.rows.messages} messages, {lastResult.rows.tempFiles} temp shares and{' '}
          {Object.values(lastResult.storage).reduce((a, b) => a + b, 0)} files deleted
          {lastResult.errors.length > 0 && ` — ${lastResult.errors.length} files could not be deleted`}.
        </p>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <Button variant="destructive" className="rounded-xl gap-2" onClick={() => setDialogOpen(true)} disabled={wiping || !summary}>
          <Trash2 className="h-4 w-4" /> Delete chat &amp; storage
        </Button>
        <Button variant="outline" className="rounded-xl gap-2" onClick={() => void loadSummary()} disabled={loading || wiping}>
          <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Refresh counts
        </Button>
      </div>

      <AlertDialog open={dialogOpen} onOpenChange={(open) => { if (!wiping) { setDialogOpen(open); setConfirmText(''); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete all chat &amp; storage?</AlertDialogTitle>
            <AlertDialogDescription>
              {summary
                ? `${summary.rows.messages.toLocaleString()} messages, ${summary.rows.tempFiles} temp shares and ${totalFiles.toLocaleString()} files (${formatBytes(totalBytes)}) will be permanently deleted for everyone.`
                : 'All messages and chat files will be permanently deleted for everyone.'}{' '}
              Type <span className="font-mono font-bold text-foreground">DELETE</span> to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
            autoFocus
            disabled={wiping}
            onKeyDown={(e) => { if (e.key === 'Enter' && confirmText === 'DELETE' && !wiping) void handleWipe(); }}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={wiping}>Cancel</AlertDialogCancel>
            <Button variant="destructive" onClick={() => void handleWipe()} disabled={confirmText !== 'DELETE' || wiping} className="gap-2">
              {wiping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {wiping ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</div>
    <div className="font-mono text-lg font-bold tabular-nums">{value}</div>
  </div>
);

export default ChatStorageWipe;
