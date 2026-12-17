import { useState } from 'react';
import { MicIcon, PlayIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { api, ApiError } from '@/api/client';
import type { VoiceNote } from '@/api/schema';
import { cn } from '@/lib/utils';

/*
 * Recordings a student spoke an answer with. The text GIV sees came from the student's phone or browser speech
 * recognition and the student may have edited it, so officers can play the recording to check. Each listen is logged on the server
 * (admin:openVoiceNote). The link is only fetched when the officer presses Listen.
 */

const duration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function VoiceRecordings({ notes, what = 'this answer', className }: { notes?: VoiceNote[]; what?: string; className?: string }) {
  if (!notes?.length) return null;
  return (
    <div className={cn('mt-3 rounded-lg border border-dashed p-3', className)}>
      <p className="flex items-center gap-2 text-sm font-medium">
        <MicIcon aria-hidden className="size-4 text-primary" />
        Spoken by the student
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {notes.some((n) => n.transcript !== undefined)
          ? 'The text was picked up automatically as they spoke. Listen to check, in case any words came out wrong.'
          : 'Listen to hear exactly what they said.'}
      </p>
      <ul className="mt-2 space-y-2">
        {notes.map((n, i) => (
          <Recording key={n.id} note={n} label={`Recording ${notes.length > 1 ? `${i + 1} ` : ''}for ${what}, ${duration(n.durationMs)}`} />
        ))}
      </ul>
    </div>
  );
}

function Recording({ note, label }: { note: VoiceNote; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const listen = async () => {
    setLoading(true);
    setError('');
    try {
      setUrl(await api.openVoiceNote(note.id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not play that recording. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <li className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {url ? (
          <audio controls autoPlay src={url} aria-label={label} className="h-9 max-w-full" />
        ) : (
          <Button variant="outline" size="sm" onClick={() => void listen()} disabled={loading}>
            {loading ? <Spinner /> : <PlayIcon aria-hidden />} Listen
            <span className="sr-only"> to {label}</span>
          </Button>
        )}
        <span className="text-muted-foreground tabular-nums">{duration(note.durationMs)}</span>
      </div>
      {note.transcript === undefined ? (
        <p className="mt-1 text-xs text-muted-foreground">Their device didn't turn this recording into words; the student typed the text themselves.</p>
      ) : (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">What their device heard</summary>
          <p className="mt-1 rounded-md bg-muted/50 p-2 whitespace-pre-line">{note.transcript}</p>
        </details>
      )}
      {error && (
        <p role="alert" className="mt-1 text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
