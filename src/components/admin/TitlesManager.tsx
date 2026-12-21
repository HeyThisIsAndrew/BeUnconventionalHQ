import React, { useMemo, useState } from 'react';
import {
  evaluateTitleAssociation,
  normalizeOverrideStore,
  type AssociationEvidence,
  type TitleDefinition,
  type TitleKind,
  type TitleMatchCandidate,
} from '../../lib/title-matching.ts';
import {
  TITLE_ELIGIBILITY_THRESHOLD,
  applyBulkAssociationDecision,
  computeTitleEligibility,
  detectDuplicateTitles,
  getMissingEditorialFields,
  slugifyTitle,
  suggestNewTitleCandidates,
} from '../../lib/local-cms-store.mjs';

export type TitleRegistryEntry = {
  id: string;
  slug: string;
  displayTitle: string;
  kind: TitleKind;
  releaseYear?: number;
  releaseDate?: string;
  alternateNames?: string[];
  aliases?: string[];
  match?: string;
  artwork?: string;
  intro?: string;
  relatedHubs?: string[];
  relatedEvents?: string[];
  status?: 'draft' | 'approved';
  reviewStatus?: 'draft' | 'eligible' | 'needs-review' | 'approved' | 'rejected';
};

export type TitleRegistryDoc = {
  _comment?: string;
  schemaVersion?: number;
  titles: Record<string, TitleRegistryEntry>;
};

export type TitleOverrideEntry = string | { id: string; reason?: string };

export type TitleOverridesDoc = {
  _comment?: string;
  schemaVersion?: number;
  titles: Record<string, {
    titleHubs?: string[];
    include?: TitleOverrideEntry[];
    exclude?: TitleOverrideEntry[];
  }>;
};

type ContentDoc = {
  _id: string;
  _type: string;
  title?: string;
  description?: string;
  excerpt?: string;
  youtubeId?: string;
  slug?: string | { current?: string };
  tags?: string[];
  youtubeTags?: string[];
  hubs?: string[];
  series?: string;
  editorial?: {
    fycFilm?: string;
    titles?: string[];
    excludeTitles?: string[];
    verifiedTitles?: string[];
    excerpt?: string;
  };
  relatedMedia?: { title: string; mediaType: string }[];
};

type Props = {
  docs: ContentDoc[];
  registry: TitleRegistryDoc;
  overrides: TitleOverridesDoc;
  dirty: boolean;
  saving: boolean;
  statusMessage: { text: string; ok: boolean } | null;
  onChangeRegistry: (next: TitleRegistryDoc) => void;
  onChangeOverrides: (next: TitleOverridesDoc) => void;
  onSave: () => Promise<void>;
};

type SubView = 'directory' | 'pending' | 'suggested' | 'approved';

const inputClass =
  'block w-full rounded-none border-0 py-2 px-3 bg-[#151515] text-white text-sm ring-1 ring-inset ring-white/10 placeholder:text-gray-600 focus:ring-2 focus:outline-none focus:ring-red-500';
const labelClass = 'block text-[11px] font-bold uppercase tracking-widest text-gray-400 mb-1.5';
const btnBase = 'rounded-none px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-40';

export function contentIdFromDoc(doc: ContentDoc): string {
  if (doc.youtubeId && String(doc.youtubeId).trim()) {
    return `video:${String(doc.youtubeId).trim()}`;
  }
  const slug = typeof doc.slug === 'string' ? doc.slug : doc.slug?.current;
  if (doc._type === 'article' && slug && String(slug).trim()) {
    return `article:${String(slug).trim()}`;
  }
  return '';
}

function toCandidate(doc: ContentDoc): TitleMatchCandidate | null {
  const id = contentIdFromDoc(doc);
  if (!id) return null;
  return {
    id,
    slug: typeof doc.slug === 'string' ? doc.slug : doc.slug?.current,
    youtubeId: doc.youtubeId,
    title: doc.title,
    description: doc.description,
    excerpt: doc.excerpt,
    tags: Array.isArray(doc.tags) ? doc.tags : undefined,
    youtubeTags: Array.isArray(doc.youtubeTags) ? doc.youtubeTags : undefined,
    hubs: Array.isArray(doc.hubs) ? doc.hubs : undefined,
    series: doc.series,
    editorial: doc.editorial,
  };
}

export function buildCatalogFromRegistry(
  registry: TitleRegistryDoc,
  overrides: TitleOverridesDoc,
): TitleDefinition[] {
  const normalized = normalizeOverrideStore(overrides as any);
  return Object.values(registry.titles ?? {}).map((entry) => {
    let matchRe: RegExp | undefined;
    if (entry.match) {
      try {
        matchRe = new RegExp(entry.match, 'i');
      } catch {
        matchRe = undefined;
      }
    }
    const mergedHubs = Array.from(
      new Set([...(entry.relatedHubs ?? []), ...(normalized[entry.slug]?.titleHubs ?? [])]),
    );
    return {
      slug: entry.slug,
      title: entry.displayTitle,
      kind: entry.kind,
      match: matchRe,
      aliases: Array.from(new Set([...(entry.aliases ?? []), ...(entry.alternateNames ?? [])])),
      titleHubs: mergedHubs,
      intro: entry.intro,
    };
  });
}

function parseList(raw: string): string[] {
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function joinList(list?: string[]): string {
  return (list ?? []).join(', ');
}

function selectionKey(titleSlug: string, contentId: string): string {
  return `${titleSlug}::${contentId}`;
}

export function TitleAssociationsDrawerSection({
  doc,
  registry,
  overrides,
  dirty,
  saving,
  onChangeOverrides,
  onSave,
}: {
  doc: ContentDoc;
  registry: TitleRegistryDoc;
  overrides: TitleOverridesDoc;
  dirty: boolean;
  saving: boolean;
  onChangeOverrides: (next: TitleOverridesDoc) => void;
  onSave: () => Promise<void>;
}) {
  const [pickSlug, setPickSlug] = useState('');
  const [reason, setReason] = useState('');

  const contentId = contentIdFromDoc(doc);
  const candidate = useMemo(() => toCandidate(doc), [doc]);
  const catalog = useMemo(() => buildCatalogFromRegistry(registry, overrides), [registry, overrides]);
  const normalizedOverrides = useMemo(() => normalizeOverrideStore(overrides as any), [overrides]);

  const entries = useMemo(() => {
    if (!candidate) return [];
    const results: AssociationEvidence[] = [];
    for (const def of catalog) {
      const ev = evaluateTitleAssociation(def, candidate, catalog, normalizedOverrides);
      if (ev.decision !== 'none') results.push(ev);
    }
    return results.sort((a, b) => a.tier - b.tier || a.matchedTitle.localeCompare(b.matchedTitle));
  }, [candidate, catalog, normalizedOverrides]);

  const sortedRegistryTitles = useMemo(
    () => Object.values(registry.titles ?? {}).sort((a, b) => a.displayTitle.localeCompare(b.displayTitle)),
    [registry],
  );

  if (!contentId) {
    return (
      <div className="mt-6 border border-white/10 bg-[#151515] p-4">
        <h4 className="text-xs font-bold uppercase tracking-widest text-gray-300">Title Associations</h4>
        <p className="mt-1 text-xs text-gray-500">
          Add a slug or YouTube ID first so associations store under a stable ID (article:slug or video:youtubeId).
        </p>
      </div>
    );
  }

  const applyOne = (titleSlug: string, action: 'approve' | 'reject' | 'clear', customReason?: string) => {
    const next = applyBulkAssociationDecision(
      overrides,
      [{ titleSlug, contentId, reason: customReason ?? reason }],
      action,
    );
    onChangeOverrides(next as TitleOverridesDoc);
    if (action === 'approve') setPickSlug('');
    setReason('');
  };

  return (
    <div className="mt-6 border border-white/10 bg-[#151515] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-widest text-white">Title Associations</h4>
          <p className="mt-1 text-[11px] text-gray-400">
            Stored in title-overrides.json under <code className="font-mono text-gray-200">{contentId}</code>. Survives Substack and YouTube syncs.
          </p>
        </div>
        {dirty && (
          <button
            type="button"
            disabled={saving}
            onClick={() => { void onSave(); }}
            className={`${btnBase} bg-red-600 text-white hover:bg-red-500`}
          >
            {saving ? 'Saving...' : 'Save overrides'}
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <p className="text-xs text-gray-500">No automatic or manual title associations yet.</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((ev) => {
            const isExcluded = ev.decision === 'exclude';
            const isReview = ev.decision === 'review';
            const badgeClass = isExcluded
              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
              : isReview
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
            return (
              <li key={ev.matchedTitle} className="border border-white/10 bg-[#111214] p-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-white">{ev.matchedTitleLabel}</span>
                    <span className={`border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}>
                      {ev.decision}
                    </span>
                    <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-mono text-gray-300">
                      tier {ev.tier} / {ev.evidenceSource} / {ev.confidence}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/titles/${ev.matchedTitle}`}
                      target="_blank"
                      rel="noreferrer"
                      className="border border-white/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-300 hover:bg-white/10 hover:text-white"
                    >
                      Preview hub
                    </a>
                    {!isExcluded && ev.overrideState !== 'included' && (
                      <button
                        type="button"
                        onClick={() => applyOne(ev.matchedTitle, 'approve', 'Manually approved in CMS editor drawer.')}
                        className="border border-emerald-500/40 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/20"
                      >
                        Approve
                      </button>
                    )}
                    {!isExcluded && (
                      <button
                        type="button"
                        onClick={() => applyOne(ev.matchedTitle, 'reject', 'Explicitly excluded in CMS editor drawer.')}
                        className="border border-rose-500/40 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-300 hover:bg-rose-500/20"
                      >
                        Exclude
                      </button>
                    )}
                    {ev.overrideState !== 'none' && (
                      <button
                        type="button"
                        onClick={() => applyOne(ev.matchedTitle, 'clear')}
                        className="border border-white/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 hover:bg-white/10 hover:text-white"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-gray-400">{ev.matchReason}</p>
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-2 pt-2 border-t border-white/10 sm:grid-cols-[1fr_1fr_auto_auto]">
        <select
          aria-label="Associate title"
          value={pickSlug}
          onChange={(e) => setPickSlug(e.target.value)}
          className={inputClass}
        >
          <option value="">Select title to associate...</option>
          {sortedRegistryTitles.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.displayTitle} ({t.kind})
            </option>
          ))}
        </select>
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Optional reason..."
          className={inputClass}
        />
        <button
          type="button"
          disabled={!pickSlug}
          onClick={() => applyOne(pickSlug, 'approve')}
          className={`${btnBase} border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20`}
        >
          Include
        </button>
        <button
          type="button"
          disabled={!pickSlug}
          onClick={() => applyOne(pickSlug, 'reject')}
          className={`${btnBase} border border-rose-500/40 text-rose-300 hover:bg-rose-500/20`}
        >
          Exclude
        </button>
      </div>
    </div>
  );
}

export default function TitlesManager({
  docs,
  registry,
  overrides,
  dirty,
  saving,
  statusMessage,
  onChangeRegistry,
  onChangeOverrides,
  onSave,
}: Props) {
  const [subView, setSubView] = useState<SubView>('directory');
  const [query, setQuery] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [selectedPairs, setSelectedPairs] = useState<Set<string>>(new Set());
  const [newTitleName, setNewTitleName] = useState('');
  const [newTitleKind, setNewTitleKind] = useState<TitleKind>('film');

  const catalog = useMemo(() => buildCatalogFromRegistry(registry, overrides), [registry, overrides]);
  const normalizedOverrides = useMemo(() => normalizeOverrideStore(overrides as any), [overrides]);

  const contentIndex = useMemo(() => {
    const map = new Map<string, ContentDoc>();
    for (const doc of docs) {
      const id = contentIdFromDoc(doc);
      if (id) map.set(id, doc);
    }
    return map;
  }, [docs]);

  const { pendingRows, approvedRows, countBySlug } = useMemo(() => {
    const pending: AssociationEvidence[] = [];
    const approved: AssociationEvidence[] = [];
    const counts = new Map<string, number>();

    for (const doc of docs) {
      const candidate = toCandidate(doc);
      if (!candidate) continue;
      for (const def of catalog) {
        const ev = evaluateTitleAssociation(def, candidate, catalog, normalizedOverrides);
        if (ev.decision === 'review') {
          pending.push(ev);
        } else if (ev.decision === 'include') {
          approved.push(ev);
          counts.set(def.slug, (counts.get(def.slug) ?? 0) + 1);
        }
      }
    }

    pending.sort((a, b) => a.matchedTitleLabel.localeCompare(b.matchedTitleLabel) || a.contentId.localeCompare(b.contentId));
    approved.sort((a, b) => a.matchedTitleLabel.localeCompare(b.matchedTitleLabel) || a.tier - b.tier || a.contentId.localeCompare(b.contentId));
    return { pendingRows: pending, approvedRows: approved, countBySlug: counts };
  }, [docs, catalog, normalizedOverrides]);

  const duplicates = useMemo(() => detectDuplicateTitles(registry.titles ?? {}), [registry]);
  const duplicateSlugs = useMemo(() => {
    const set = new Set<string>();
    for (const d of duplicates) {
      set.add(d.aSlug);
      set.add(d.bSlug);
    }
    return set;
  }, [duplicates]);

  const suggestedCandidates = useMemo(
    () => suggestNewTitleCandidates(docs, registry.titles ?? {}, TITLE_ELIGIBILITY_THRESHOLD),
    [docs, registry],
  );

  const directoryEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(registry.titles ?? {})
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.displayTitle.toLowerCase().includes(q) ||
          entry.slug.toLowerCase().includes(q) ||
          entry.kind.toLowerCase().includes(q) ||
          (entry.aliases ?? []).some((a) => a.toLowerCase().includes(q)) ||
          (entry.alternateNames ?? []).some((a) => a.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.displayTitle.localeCompare(b.displayTitle));
  }, [registry, query]);

  const activeEntry = selectedSlug ? registry.titles?.[selectedSlug] ?? null : null;

  const updateEntry = (slug: string, patch: Partial<TitleRegistryEntry>) => {
    const current = registry.titles[slug];
    if (!current) return;
    const next: TitleRegistryEntry = { ...current, ...patch };
    if (next.releaseYear !== undefined && !Number.isFinite(next.releaseYear)) delete next.releaseYear;
    if (next.releaseDate === '') delete next.releaseDate;
    if (next.artwork === '') delete next.artwork;
    if (next.intro === '') delete next.intro;
    if (next.match === '') delete next.match;
    onChangeRegistry({
      ...registry,
      titles: {
        ...registry.titles,
        [slug]: next,
      },
    });
  };

  const createDraftTitle = (displayTitle: string, kind: TitleKind, customSlug?: string) => {
    const trimmed = displayTitle.trim();
    const slug = slugifyTitle(customSlug || trimmed);
    if (!trimmed || !slug) return;
    if (registry.titles[slug]) {
      setSelectedSlug(slug);
      setSubView('directory');
      return;
    }
    const entry: TitleRegistryEntry = {
      id: `title:${slug}`,
      slug,
      displayTitle: trimmed,
      kind,
      alternateNames: [],
      aliases: [],
      relatedHubs: [],
      relatedEvents: [],
      status: 'draft',
      reviewStatus: 'needs-review',
    };
    onChangeRegistry({
      ...registry,
      titles: {
        ...registry.titles,
        [slug]: entry,
      },
    });
    setSelectedSlug(slug);
    setSubView('directory');
    setNewTitleName('');
  };

  const togglePair = (titleSlug: string, contentId: string) => {
    const key = selectionKey(titleSlug, contentId);
    setSelectedPairs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const runBulk = (action: 'approve' | 'reject' | 'clear', rows: AssociationEvidence[], customSelections?: Array<{ titleSlug: string; contentId: string }>) => {
    const targets = customSelections ?? rows
      .filter((r) => selectedPairs.has(selectionKey(r.matchedTitle, r.contentId)))
      .map((r) => ({ titleSlug: r.matchedTitle, contentId: r.contentId }));
    if (targets.length === 0) return;
    const reason = action === 'approve'
      ? 'Approved in Titles review queue.'
      : action === 'reject'
        ? 'Rejected in Titles review queue.'
        : '';
    const next = applyBulkAssociationDecision(overrides, targets, action, reason);
    onChangeOverrides(next as TitleOverridesDoc);
    setSelectedPairs(new Set());
  };

  const titleLabel = (contentId: string) => contentIndex.get(contentId)?.title || contentId;

  const qLower = query.trim().toLowerCase();
  const visiblePending = pendingRows.filter((ev) => {
    if (!qLower) return true;
    return (
      ev.matchedTitleLabel.toLowerCase().includes(qLower) ||
      ev.contentId.toLowerCase().includes(qLower) ||
      titleLabel(ev.contentId).toLowerCase().includes(qLower) ||
      ev.matchReason.toLowerCase().includes(qLower)
    );
  });
  const visibleApproved = approvedRows.filter((ev) => {
    if (!qLower) return true;
    return (
      ev.matchedTitleLabel.toLowerCase().includes(qLower) ||
      ev.contentId.toLowerCase().includes(qLower) ||
      titleLabel(ev.contentId).toLowerCase().includes(qLower) ||
      ev.evidenceSource.toLowerCase().includes(qLower)
    );
  });

  const activeRows = subView === 'pending' ? visiblePending : visibleApproved;

  return (
    <div className="flex w-full flex-col gap-5 border border-white/10 bg-[#111214] p-6 lg:min-h-[75vh] lg:flex-1 rounded-none">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-lg font-black uppercase tracking-widest text-white">Titles Registry &amp; Review</h2>
          <p className="mt-1 text-xs text-gray-400">
            Dev-only editorial workspace for title-registry.json and title-overrides.json. Draft titles with {TITLE_ELIGIBILITY_THRESHOLD}+ qualifying pieces are flagged Eligible for Review and never auto-published.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Unsaved changes</span>}
          <button
            type="button"
            disabled={saving}
            onClick={() => { void onSave(); }}
            className={`${btnBase} bg-red-600 text-white hover:bg-red-500 px-4 py-2`}
          >
            {saving ? 'Saving...' : 'Save title data'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className={`border px-3 py-2 text-xs font-medium ${statusMessage.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-300'}`}>
          {statusMessage.text}
        </div>
      )}

      {duplicates.length > 0 && (
        <div className="border border-amber-500/40 bg-amber-500/10 p-3">
          <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
            Duplicate Title Alerts ({duplicates.length})
          </div>
          <ul className="mt-1 space-y-1 text-xs text-amber-100/90">
            {duplicates.map((d) => (
              <li key={`${d.aSlug}-${d.bSlug}`}>
                <button
                  type="button"
                  onClick={() => { setSelectedSlug(d.aSlug); setSubView('directory'); }}
                  className="underline hover:text-white"
                >
                  {d.aSlug}
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => { setSelectedSlug(d.bSlug); setSubView('directory'); }}
                  className="underline hover:text-white"
                >
                  {d.bSlug}
                </button>
                : {d.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap border border-white/10">
          {([
            ['directory', `Directory (${Object.keys(registry.titles ?? {}).length})`],
            ['pending', `Pending (${pendingRows.length})`],
            ['suggested', `Suggested (${suggestedCandidates.length})`],
            ['approved', `Approved (${approvedRows.length})`],
          ] as [SubView, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => { setSubView(id); setSelectedPairs(new Set()); }}
              className={`rounded-none px-3 py-2 text-xs font-bold uppercase tracking-wider border-r border-white/10 last:border-r-0 ${
                subView === id ? 'bg-red-600 text-white' : 'bg-[#151515] text-gray-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search titles, aliases, or content IDs..."
          className={`${inputClass} max-w-xs`}
        />
      </div>

      {subView === 'directory' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 border border-white/10 bg-[#151515] p-3 sm:grid-cols-[1fr_110px_auto]">
              <input
                type="text"
                value={newTitleName}
                onChange={(e) => setNewTitleName(e.target.value)}
                placeholder="Add draft title (display name only)..."
                className={inputClass}
              />
              <select
                aria-label="New title kind"
                value={newTitleKind}
                onChange={(e) => setNewTitleKind(e.target.value as TitleKind)}
                className={inputClass}
              >
                <option value="film">Film</option>
                <option value="tv">TV</option>
                <option value="game">Game</option>
              </select>
              <button
                type="button"
                disabled={!newTitleName.trim()}
                onClick={() => createDraftTitle(newTitleName, newTitleKind)}
                className={`${btnBase} bg-white/10 text-white hover:bg-white/20`}
              >
                Add Draft
              </button>
            </div>

            <div className="border border-white/10 divide-y divide-white/10 max-h-[55vh] overflow-y-auto">
              {directoryEntries.map((entry) => {
                const count = countBySlug.get(entry.slug) ?? 0;
                const eligibility = computeTitleEligibility(count, entry.status);
                const missing = getMissingEditorialFields(entry);
                const isDup = duplicateSlugs.has(entry.slug);
                return (
                  <div
                    key={entry.slug}
                    className={`p-3 flex flex-col gap-2 cursor-pointer ${
                      selectedSlug === entry.slug ? 'bg-white/[0.06] border-l-2 border-l-red-500' : 'hover:bg-white/[0.03]'
                    }`}
                    onClick={() => setSelectedSlug(entry.slug)}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-white">{entry.displayTitle}</span>
                        <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gray-300">
                          {entry.kind}
                        </span>
                        <span className={`border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          eligibility.status === 'approved'
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : eligibility.eligibleForReview
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                              : 'border-white/10 bg-white/5 text-gray-400'
                        }`}>
                          {eligibility.reviewLabel}
                        </span>
                        {isDup && (
                          <span className="border border-amber-500/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                            Possible duplicate
                          </span>
                        )}
                      </div>
                      <a
                        href={`/titles/${entry.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="border border-white/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-300 hover:bg-white/10 hover:text-white"
                      >
                        Preview hub
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
                      <span className="font-mono">{entry.slug}</span>
                      <span>{count} matched</span>
                      {missing.length > 0 ? (
                        <span className="text-amber-300/90">Missing optional: {missing.join(', ')}</span>
                      ) : (
                        <span className="text-emerald-400">All editorial fields set</span>
                      )}
                    </div>
                  </div>
                );
              })}
              {directoryEntries.length === 0 && (
                <div className="p-6 text-center text-xs text-gray-500">No titles match your search.</div>
              )}
            </div>
          </div>

          <div className="border border-white/10 bg-[#151515] p-4">
            {!activeEntry ? (
              <div className="flex h-full min-h-[200px] items-center justify-center text-xs text-gray-500">
                Select a title to inspect or update optional editorial fields.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <div className="text-xs font-mono text-gray-400">{activeEntry.id}</div>
                    <h3 className="text-base font-black text-white">{activeEntry.displayTitle}</h3>
                  </div>
                  <a
                    href={`/titles/${activeEntry.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="border border-white/10 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-200 hover:bg-white/10"
                  >
                    Open /titles/{activeEntry.slug}
                  </a>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Display Title</label>
                    <input
                      type="text"
                      value={activeEntry.displayTitle}
                      onChange={(e) => updateEntry(activeEntry.slug, { displayTitle: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Kind</label>
                    <select
                      value={activeEntry.kind}
                      onChange={(e) => updateEntry(activeEntry.slug, { kind: e.target.value as TitleKind })}
                      className={inputClass}
                    >
                      <option value="film">Film</option>
                      <option value="tv">TV</option>
                      <option value="game">Game</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Status</label>
                    <select
                      value={activeEntry.status ?? 'draft'}
                      onChange={(e) => {
                        const status = e.target.value as 'draft' | 'approved';
                        updateEntry(activeEntry.slug, {
                          status,
                          reviewStatus: status === 'approved' ? 'approved' : 'needs-review',
                        });
                      }}
                      className={inputClass}
                    >
                      <option value="draft">Draft (review only)</option>
                      <option value="approved">Approved</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Release Year (optional)</label>
                    <input
                      type="number"
                      min={1888}
                      max={2100}
                      value={activeEntry.releaseYear ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        updateEntry(activeEntry.slug, { releaseYear: raw ? Number(raw) : undefined });
                      }}
                      placeholder="Leave blank if unverified"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Release Date (optional)</label>
                    <input
                      type="date"
                      value={activeEntry.releaseDate ?? ''}
                      onChange={(e) => updateEntry(activeEntry.slug, { releaseDate: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Artwork URL or Ref (optional)</label>
                    <input
                      type="text"
                      value={activeEntry.artwork ?? ''}
                      onChange={(e) => updateEntry(activeEntry.slug, { artwork: e.target.value })}
                      placeholder="https://... or image-..."
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>One-line Intro (optional)</label>
                  <textarea
                    rows={2}
                    value={activeEntry.intro ?? ''}
                    onChange={(e) => updateEntry(activeEntry.slug, { intro: e.target.value })}
                    placeholder="Short editorial intro when ready. Leave blank until written."
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Alternate Names (comma separated)</label>
                    <input
                      type="text"
                      value={joinList(activeEntry.alternateNames)}
                      onChange={(e) => updateEntry(activeEntry.slug, { alternateNames: parseList(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Aliases (comma separated)</label>
                    <input
                      type="text"
                      value={joinList(activeEntry.aliases)}
                      onChange={(e) => updateEntry(activeEntry.slug, { aliases: parseList(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Related Hubs (slugs)</label>
                    <input
                      type="text"
                      value={joinList(activeEntry.relatedHubs)}
                      onChange={(e) => updateEntry(activeEntry.slug, { relatedHubs: parseList(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Related Events (slugs)</label>
                    <input
                      type="text"
                      value={joinList(activeEntry.relatedEvents)}
                      onChange={(e) => updateEntry(activeEntry.slug, { relatedEvents: parseList(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {(subView === 'pending' || subView === 'approved') && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-[#151515] p-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (selectedPairs.size === activeRows.length && activeRows.length > 0) {
                    setSelectedPairs(new Set());
                  } else {
                    setSelectedPairs(new Set(activeRows.map((r) => selectionKey(r.matchedTitle, r.contentId))));
                  }
                }}
                className={`${btnBase} border border-white/10 text-gray-300 hover:bg-white/10`}
              >
                {selectedPairs.size === activeRows.length && activeRows.length > 0 ? 'Clear selection' : 'Select all'}
              </button>
              <span className="text-xs text-gray-400">{selectedPairs.size} selected</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedPairs.size === 0}
                onClick={() => runBulk('approve', activeRows)}
                className={`${btnBase} border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25`}
              >
                Bulk Approve
              </button>
              <button
                type="button"
                disabled={selectedPairs.size === 0}
                onClick={() => runBulk('reject', activeRows)}
                className={`${btnBase} border border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25`}
              >
                Bulk Reject
              </button>
            </div>
          </div>

          <div className="border border-white/10 divide-y divide-white/10 max-h-[55vh] overflow-y-auto">
            {activeRows.map((ev) => {
              const key = selectionKey(ev.matchedTitle, ev.contentId);
              const checked = selectedPairs.has(key);
              return (
                <div key={key} className="p-3 flex flex-col gap-2 hover:bg-white/[0.02]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label className="flex items-start gap-3 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePair(ev.matchedTitle, ev.contentId)}
                        className="mt-1 rounded-none"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{ev.matchedTitleLabel}</span>
                          <span className="text-xs text-gray-400">from</span>
                          <span className="text-sm text-gray-200 truncate">{titleLabel(ev.contentId)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-gray-300">{ev.contentId}</span>
                          <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-gray-300">tier {ev.tier}</span>
                          <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-gray-300">{ev.evidenceSource}</span>
                          <span className={`border px-1.5 py-0.5 uppercase ${
                            ev.confidence === 'override'
                              ? 'border-emerald-500/40 text-emerald-300'
                              : ev.confidence === 'review'
                                ? 'border-amber-500/40 text-amber-300'
                                : 'border-white/10 text-gray-300'
                          }`}>
                            {ev.confidence}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400">{ev.matchReason}</p>
                      </div>
                    </label>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={`/titles/${ev.matchedTitle}`}
                        target="_blank"
                        rel="noreferrer"
                        className="border border-white/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-300 hover:bg-white/10"
                      >
                        Preview hub
                      </a>
                      {ev.overrideState !== 'included' && (
                        <button
                          type="button"
                          onClick={() => runBulk('approve', activeRows, [{ titleSlug: ev.matchedTitle, contentId: ev.contentId }])}
                          className="border border-emerald-500/40 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/20"
                        >
                          Approve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => runBulk('reject', activeRows, [{ titleSlug: ev.matchedTitle, contentId: ev.contentId }])}
                        className="border border-rose-500/40 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-300 hover:bg-rose-500/20"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {activeRows.length === 0 && (
              <div className="p-6 text-center text-xs text-gray-500">
                {subView === 'pending'
                  ? 'No uncertain associations awaiting review.'
                  : 'No approved associations match your filter.'}
              </div>
            )}
          </div>
        </div>
      )}

      {subView === 'suggested' && (
        <div className="border border-white/10 divide-y divide-white/10 max-h-[55vh] overflow-y-auto">
          {suggestedCandidates.map((cand) => (
            <div key={cand.slug} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-white">{cand.displayTitle}</span>
                  <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gray-300">
                    {cand.kind}
                  </span>
                  <span className={`border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    cand.eligibleForReview
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-gray-400'
                  }`}>
                    {cand.reviewLabel}
                  </span>
                  <span className="border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-mono text-gray-400">
                    draft only
                  </span>
                </div>
                <p className="text-xs text-gray-400">
                  {cand.count} qualifying pieces from {cand.sources.join(', ')}: {cand.contentIds.slice(0, 4).join(', ')}
                  {cand.contentIds.length > 4 ? ` (+${cand.contentIds.length - 4} more)` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => createDraftTitle(cand.displayTitle, cand.kind, cand.slug)}
                className={`${btnBase} border border-white/20 text-white hover:bg-white/10`}
              >
                Create Draft Entry
              </button>
            </div>
          ))}
          {suggestedCandidates.length === 0 && (
            <div className="p-6 text-center text-xs text-gray-500">
              No suggested new titles found from series, fycFilm, or relatedMedia signals yet.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
