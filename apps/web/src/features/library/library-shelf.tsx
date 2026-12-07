import type { LibraryBook } from '@usmle/core';
import { BookOpen, Download, FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  contentOf,
  downloadLibraryBook,
  flatten,
  importBook,
  libraryBookTitle,
  listLibraryBooks,
  refreshBookTopics,
} from '@/lib/book';
import type { Book } from '@/lib/db';

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

export function LibraryShelf({ books, onOpen }: { books: Book[]; onOpen: (book: Book) => void }) {
  const [catalog, setCatalog] = useState<LibraryBook[]>();
  const [catalogError, setCatalogError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry reloads the catalog from its unchanged URL.
  useEffect(() => {
    const controller = new AbortController();
    listLibraryBooks(controller.signal).then(setCatalog, () => {
      if (!controller.signal.aborted) setCatalogError(true);
    });
    return () => controller.abort();
  }, [retry]);

  const listed = new Map((catalog ?? []).map(book => [book.sourceSha256, book]));
  const installed = new Map(books.map(book => [book.id, book]));
  const entries = [
    ...(catalog ?? []).map(book => ({ id: book.sourceSha256, hosted: book, local: installed.get(book.sourceSha256) })),
    ...books.filter(book => !listed.has(book.id)).map(local => ({ id: local.id, hosted: undefined, local })),
  ];

  const download = async (book: LibraryBook) => {
    const { id } = book;
    setErrors(state => ({ ...state, [id]: '' }));
    setProgress(state => ({ ...state, [id]: 0 }));
    try {
      await downloadLibraryBook(book, bytes => setProgress(state => ({ ...state, [id]: bytes })));
    } catch (error) {
      setErrors(state => ({ ...state, [id]: error instanceof Error ? error.message : 'Could not download the book.' }));
    } finally {
      setProgress(state => {
        const { [id]: _, ...rest } = state;
        return rest;
      });
    }
  };

  return (
    <section className="mx-auto max-w-5xl space-y-5 text-[#3c4a57]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Medical Library</h2>
        <ImportBook onOpen={onOpen} />
      </header>
      {catalogError && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border bg-white p-4 text-sm">
          Book downloads are temporarily unavailable.
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCatalogError(false);
              setRetry(r => r + 1);
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {!catalog && !catalogError && (
        <p role="status" className="text-sm">
          Loading books…
        </p>
      )}
      {catalog && !entries.length && (
        <p className="rounded-md border bg-white p-5 text-sm">No books are available yet. You can add a PDF from your device.</p>
      )}
      <ul className="grid gap-4 md:grid-cols-2">
        {entries.map(({ id, hosted, local }) => {
          const title = hosted ? libraryBookTitle(hosted) : (local?.name.replace(/\.pdf$/i, '') ?? '');
          const bytes = hosted ? progress[hosted.id] : undefined;
          const pending = bytes !== undefined;
          const error = hosted && errors[hosted.id];
          return (
            <li key={id} className="min-w-0 space-y-3 rounded-lg border bg-white p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <BookOpen className="mt-1 size-5 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0">
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {local ? 'On this device' : megabytes(hosted?.size ?? 0)} · {local?.pages ?? hosted?.pages} pages
                  </p>
                </div>
              </div>
              {local ? (
                <ReadingProgress book={local} />
              ) : pending && hosted ? (
                <div role="status" className="space-y-1 text-sm">
                  <p>
                    {bytes === hosted.size ? 'Verifying download…' : `Downloading ${Math.floor((bytes / hosted.size) * 100)}%`}
                  </p>
                  <progress
                    className="block h-2 w-full accent-primary"
                    aria-label={`Download progress for ${title}`}
                    value={bytes}
                    max={hosted.size}
                  />
                </div>
              ) : null}
              {error && (
                <p role="alert" className="text-sm text-incorrect">
                  {error}
                </p>
              )}
              {local ? (
                <Button
                  onClick={async () => {
                    const selected = hosted ? await refreshBookTopics(hosted, local).catch(() => local) : local;
                    onOpen(selected);
                  }}
                >
                  Open
                </Button>
              ) : hosted ? (
                <Button onClick={() => void download(hosted)} disabled={pending}>
                  <Download /> {error ? 'Retry download' : 'Download'}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReadingProgress({ book }: { book: Book }) {
  const reached = new Set(book.read ?? []);
  const topics = contentOf(book.toc).flatMap(subject => flatten(subject.node.children));
  const read = topics.filter(({ node }) => reached.has(node.page)).length;
  return topics.length ? (
    <div className="space-y-1 text-sm">
      <p>
        {read} of {topics.length} topics read
      </p>
      <progress className="block h-2 w-full accent-primary" aria-label="Reading progress" value={read} max={topics.length} />
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">
      {reached.size} of {book.pages} pages read
    </p>
  );
}

function ImportBook({ onOpen }: { onOpen: (book: Book) => void }) {
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  return (
    <div>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-white px-4 py-2 text-sm font-medium focus-within:ring-2">
        <FolderOpen className="size-4" /> {step || 'Add my PDF'}
        <input
          type="file"
          accept="application/pdf"
          className="sr-only"
          disabled={!!step}
          onChange={async e => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file) return;
            setError('');
            try {
              onOpen(await importBook(file, setStep));
            } catch {
              setError('That file could not be opened as a book.');
            } finally {
              setStep('');
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-incorrect">
          {error}
        </p>
      )}
    </div>
  );
}
