import { readCardsCsv } from "./csv";
import { qc } from "../../services/api";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Pencil,
  Trash2,
  Layers,
  RotateCcw,
  Pause,
  Play,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { useData, save, remove, download } from "../../services/api";
import { Button } from "../../components/ui/button";
import { Icon, Modal, values } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import PracticeSectionNav from "../../components/layout/PracticeSectionNav";
import { motion } from "motion/react";
import { Render } from "../notes/Notes";
import { FlipCard, ProgressRing, SPRING_SNAPPY } from "../../components/ui/Motion";
import { SlidingNumber, StripeGuides } from "../../components/ui/effects";
import { SwipeCardDeck } from "../../components/ui/skiper";
import { NumberFlow } from "../../components/ui/flagship";
import { onTabKeyDown } from "../../lib/tabs";
import { pluralize } from "../../lib/format";
import { studyToday } from "../../lib/date";
import type { CardReview, Deck, Flashcard, Summary } from "../../types";

const REVISION_TABS = ["queue", "decks", "cards", "history"] as const;
type RevisionTab = (typeof REVISION_TABS)[number];

function formatEase(value: number | null | undefined, missing = "—") {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : missing;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  const s = String(value ?? "");
  const formula = /^[=+\-@\t\r]/;
  const safe = formula.test(s) || formula.test(s.trimStart()) || s.startsWith("\n") ? "'" + s : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildCardsCsv(cards: Flashcard[], decks: Deck[]): string {
  const deckMap = new Map(decks.map((d) => [d.id, d.title]));
  const header = [
    "Deck",
    "Type",
    "Front",
    "Back",
    "Due Date",
    "Interval Days",
    "Ease Factor",
    "Repetitions",
    "Suspended",
  ]
    .map(csvCell)
    .join(",");
  const rows = cards.map((c) =>
    [
      deckMap.get(c.deck_id) || "",
      c.kind,
      c.front,
      c.back,
      c.due_date,
      c.interval,
      formatEase(c.ease_factor, ""),
      c.repetitions,
      c.suspended ? "Yes" : "No",
    ]
      .map(csvCell)
      .join(","),
  );
  return [header, ...rows].join("\r\n");
}

export default function Revision() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<RevisionTab>("queue");
  const [csv, setCsv] = useState<ReturnType<typeof readCardsCsv>>([]);
  const [deckFilter, setDeckFilter] = useState("");
  const [search, setSearch] = useState("");
  const [deckEdit, setDeckEdit] = useState<Deck | null>();
  const [cardEdit, setCardEdit] = useState<Flashcard | null>();
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recall, setRecall] = useState({again:0,hard:0,good:0,easy:0});
  const reviewedCount = recall.again + recall.hard + recall.good + recall.easy;
  const [exitDir, setExitDir] = useState<-1 | 1>(-1);
  const [missingDeckNotice, setMissingDeckNotice] = useState<string | null>(null);

  const decks = useData<Deck[]>("decks");
  const rawCards = useData<Flashcard[]>("cards");
  const [visible, setVisible] = useState(50);
  const reviews = useData<CardReview[]>("cards/reviews", tab === "history");
  const requestedDeck = searchParams.get("deck") || "";
  const requestedMode = searchParams.get("mode") || "";

  useEffect(() => {
    setVisible(50);
  }, [tab, deckFilter, search]);

  useEffect(() => {
    if (!decks.data) return;
    if (!requestedDeck && !requestedMode) return;
    if (requestedMode === "due") setTab("queue");
    if (requestedDeck) {
      if (decks.data.some((d) => d.id === requestedDeck)) {
        setDeckFilter(requestedDeck);
        setMissingDeckNotice(null);
      } else {
        setDeckFilter("");
        setMissingDeckNotice("The linked deck could not be found. Showing all decks instead.");
      }
    }
    const next = new URLSearchParams(searchParams);
    next.delete("deck");
    next.delete("mode");
    setSearchParams(next, { replace: true });
  }, [decks.data, requestedDeck, requestedMode, searchParams, setSearchParams]);

  useEffect(() => {
    if (
      decks.data &&
      deckFilter &&
      !decks.data.some((d) => d.id === deckFilter)
    )
      setDeckFilter("");
  }, [decks.data, deckFilter]);
  const history = reviews.data?.filter(
    (r) => !deckFilter || r.deck_id === deckFilter,
  );
  const courses = useData<Summary[]>("courses?sort=name");

  const todayStr = studyToday();
  const q =
    tab === "cards" || tab === "decks" ? search.trim().toLowerCase() : "";
  const allUnfilteredDue = rawCards.data
    ?.filter((c) => !c.suspended && c.due_date <= todayStr)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const allCards = {
    data: rawCards.data?.filter((c) => {
      if (deckFilter && c.deck_id !== deckFilter) return false;
      if (
        tab === "cards" &&
        q &&
        !`${c.front} ${c.back} ${c.kind}`.toLowerCase().includes(q)
      )
        return false;
      return true;
    }),
    error: rawCards.error,
  };
  const totalInDeck =
    rawCards.data?.filter((c) => !deckFilter || c.deck_id === deckFilter)
      .length || 0;
  const due = {
    data: allUnfilteredDue?.filter(
      (c) => !deckFilter || c.deck_id === deckFilter,
    ),
    error: rawCards.error,
  };
  const overdueCount =
    due.data?.filter((c) => c.due_date < todayStr).length || 0;
  const filteredDecks = decks.data?.filter(
    (d) =>
      (!deckFilter || d.id === deckFilter) &&
      (!q ||
        `${d.title} ${d.description || ""} ${d.tags || ""}`
          .toLowerCase()
          .includes(q)),
  );

  const countByDeck = new Map<string, { total: number; due: number }>();
  for (const c of rawCards.data || []) {
    const n = countByDeck.get(c.deck_id) || { total: 0, due: 0 };
    n.total++;
    if (!c.suspended && c.due_date <= todayStr) n.due++;
    countByDeck.set(c.deck_id, n);
  }
  const current = due.data?.[0];
  const size =
    (tab === "cards"
      ? allCards.data
      : tab === "decks"
        ? filteredDecks
        : tab === "history"
          ? history
          : []
    )?.length || 0;
  useEffect(() => {
    setRevealed(false);
    setRecall({again:0,hard:0,good:0,easy:0});
  }, [deckFilter]);

  async function rate(rating: "again" | "hard" | "good" | "easy") {
    if (!current || busy) return;
    setExitDir(rating === "again" ? 1 : -1);
    setBusy(true);
    const out = await save<{ card: Flashcard; review: CardReview }>(
      "cards/" + current.id + "/review",
      { rating },
    );
    setBusy(false);
    if (out) {
      setRevealed(false);
      setRecall(r=>({...r,[rating]:r[rating]+1}));
      toast.success(
        `Scheduled next review in ${out.card.interval} day${out.card.interval === 1 ? "" : "s"}`,
      );
    }
  }

  useEffect(() => {
    if (
      tab !== "queue" ||
      !current ||
      deckEdit !== undefined ||
      cardEdit !== undefined
    )
      return;
    function onKey(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        document.querySelector('[role="dialog"], [role="menu"]')
      )
        return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      )
        return;
      if (e.key === " " && (tag === "BUTTON" || tag === "A")) return;
      if (e.key === " " && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && !busy) {
        if (e.key === "1") void rate("again");
        else if (e.key === "2") void rate("hard");
        else if (e.key === "3") void rate("good");
        else if (e.key === "4") void rate("easy");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, current, revealed, busy, deckEdit, cardEdit]);

  if (!decks.data || !rawCards.data)
    return (
      <ListPageSkeleton kind="revision" error={decks.error || rawCards.error} />
    );
  return (
    <>
      <div className="row wrap">
        <div className="grow">
          <h1>Revision Center</h1>
          <p className="text-sm tabular">
            Spaced repetition · <NumberFlow value={due.data?.length || 0} /> due today
            {overdueCount > 0 ? ` (${overdueCount} overdue)` : ""} ·{" "}
            {pluralize(totalInDeck, "card")} ·{" "}
            {pluralize(decks.data?.length || 0, "deck")}
          </p>
        </div>
        <input
          id="currio-cards-csv-input"
          type="file"
          className="sr-only"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              if (file.size > 2_000_000)
                throw Error("Choose a CSV under 2 MB.");
              setCsv(readCardsCsv(await file.text()));
            } catch (err) {
              toast.error((err as Error).message);
            }
          }}
        />
        <ActionMenu
          label="Import or export flashcards"
          items={[
            {
              label: "Import CSV",
              icon: <Layers />,
              onSelect: () =>
                document.getElementById("currio-cards-csv-input")?.click(),
            },
            {
              label: "Export CSV",
              icon: <Download />,
              disabled: !allCards.data?.length,
              onSelect: () =>
                download(
                  "currio-flashcards.csv",
                  buildCardsCsv(allCards.data || [], decks.data || []),
                ),
            },
          ]}
        />
        {csv.length > 0 && (
          <Modal title="Import cards" lockClose={busy} close={() => setCsv([])}>
            <p>
              {csv.length} cards. Front and back are imported as new study
              material. Existing schedules stay unchanged. Matching pairs in
              this deck are skipped.
            </p>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const deck_id = values(e.currentTarget).deck;
                if (!deck_id || busy) return;
                setBusy(true);
                const known = new Set(
                  rawCards.data
                    ?.filter((c) => c.deck_id === deck_id)
                    .map((c) => JSON.stringify([c.front, c.back])),
                );
                let count = 0;
                const failed = [];
                try {
                  for (const row of csv) {
                    const key = JSON.stringify([row.front, row.back]);
                    if (known.has(key)) continue;
                    if (
                      await save("cards", { ...row, deck_id }, "POST", false)
                    ) {
                      count++;
                      known.add(key);
                    } else {
                      failed.push(...csv.slice(csv.indexOf(row)));
                      break;
                    }
                  }
                  await qc.invalidateQueries({
                    predicate: (q) =>
                      /^(cards|analytics|search)/.test(String(q.queryKey[0])),
                  });
                  setCsv(failed);
                  if (failed.length)
                    toast.error(
                      count +
                        " saved. Retry the remaining " +
                        failed.length +
                        " cards.",
                    );
                  else
                    toast.success(
                      count +
                        " cards imported, " +
                        (csv.length - count) +
                        " skipped.",
                    );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Destination deck
                <select name="deck" required defaultValue={deckFilter}>
                  <option value="">Choose a deck</option>
                  {decks.data.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </label>
              {!decks.data.length && <p>Create a deck before importing.</p>}
              <Button disabled={busy || !decks.data.length}>
                {busy ? "Importing…" : "Import cards"}
              </Button>
            </form>
          </Modal>
        )}
        <Button variant="secondary" onClick={() => setDeckEdit(null)}>
          <Plus />
          New deck
        </Button>
        <Button
          onClick={() => setCardEdit(null)}
          disabled={!decks.data?.length}
        >
          <Plus />
          New flashcard
        </Button>
      </div>

      <PracticeSectionNav />

      {missingDeckNotice && (
        <div className="card row wrap !gap-2" role="status">
          <span className="grow text-sm">{missingDeckNotice}</span>
          <Button variant="ghost" onClick={() => setMissingDeckNotice(null)}>
            Dismiss
          </Button>
        </div>
      )}

      <div className="row wrap">
        <div
          className="currio-seg"
          role="tablist"
          aria-label="Revision views"
          onKeyDown={(e) =>
            onTabKeyDown(e, REVISION_TABS, tab, (next) => {
              setTab(next);
              setSearch("");
            })
          }
        >
          {(
            [
              ["queue", "Due Today"],
              ["decks", "Decks"],
              ["cards", "All Cards"],
              ["history", "Review History"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="currio-seg-btn"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => {
                setTab(id);
                setSearch("");
              }}
            >
              {tab === id && (
                <motion.span
                  layoutId="revision-tab-pill"
                  className="currio-seg-thumb"
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                />
              )}
              <span className="currio-seg-label">{label}</span>
            </button>
          ))}
        </div>
        {(tab === "decks" || tab === "cards") && (
          <input
            type="search"
            className="!w-auto min-w-[180px]"
            aria-label={tab === "decks" ? "Search decks" : "Search flashcards"}
            placeholder={tab === "decks" ? "Search decks…" : "Search cards…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <select
          className="!w-auto"
          aria-label="Filter by deck"
          value={deckFilter}
          onChange={(e) => {
            setDeckFilter(e.target.value);
            setRevealed(false);
          }}
        >
          <option value="">All decks</option>
          {decks.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
      </div>

      {tab === "queue" && (
        <>
          {!due.data ? (
            <ListPageSkeleton kind="revision" section error={due.error} />
          ) : !current ? (
            <div className="card stack items-start">
              <div className="row wrap !gap-4">
                {reviewedCount > 0 ? (
                  <ProgressRing value={100} size={60} stroke={5} label="Review session complete" />
                ) : (
                  <Layers className="w-6 h-6 text-[var(--accent)]" />
                )}
                <div className="stack !gap-1">
                  <h2>
                    {totalInDeck === 0
                      ? "No flashcards yet"
                      : reviewedCount > 0
                        ? "Session complete"
                        : "No cards due today"}
                  </h2>
                  <p>
                    {totalInDeck === 0
                      ? "Create a deck and add Q&A, concept, or code flashcards — or generate cards directly from your notes."
                      : reviewedCount > 0
                        ? `You reviewed ${reviewedCount} card${reviewedCount === 1 ? "" : "s"} in this session. No more cards are due right now.`
                        : "All active flashcards are scheduled for future review dates. Add new cards or switch decks to keep studying."}
                  </p>
                </div>
              </div>
              {reviewedCount>0 && <dl className="study-summary" aria-label="Session ratings">
                {Object.entries(recall).map(([grade,count])=><div key={grade}>
                  <dt>{grade==="hard" ? "Difficult" : grade}</dt><dd>{count}</dd>
                </div>)}
              </dl>}
              <div className="row wrap">
                <Button onClick={() => setDeckEdit(null)}>Create deck</Button>
                {!!decks.data?.length && (
                  <Button variant="secondary" onClick={() => setCardEdit(null)}>
                    Add flashcard
                  </Button>
                )}
                {reviewedCount > 0 && (
                  <Button variant="ghost" onClick={() => setTab("history")}>
                    View review history
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="rev-zen-stage">
              <StripeGuides />
              <div className="flashcard-stage stack">
                <div className="review-count" role="status">{revealed ? "Answer" : "Question"} · Card {reviewedCount + 1} of {reviewedCount + due.data.length}</div>
                <div className="stack !gap-2">
                  <div className="row wrap">
                    <small className="capitalize">
                      {current.kind} ·{" "}
                      {decks.data?.find((d) => d.id === current.deck_id)?.title ||
                        "Deck"}
                    </small>
                    <span className="grow" />
                    <small className="tabular">
                      {reviewedCount > 0 ? `${reviewedCount} reviewed · ` : ""}
                      <SlidingNumber value={due.data.length} /> left · Ease{" "}
                      {formatEase(current.ease_factor)} · Interval{" "}
                      {current.interval == null ? "—" : current.interval+"d"}
                    </small>
                  </div>
                  <progress
                    value={reviewedCount}
                    max={reviewedCount + due.data.length}
                    aria-label="Review session progress"
                  />
                </div>

                <SwipeCardDeck
                  cardKey={current.id}
                  depth={due.data.length}
                  canSwipe={revealed && !busy}
                  exitDir={exitDir}
                  onSwipeLeft={() => void rate("again")}
                  onSwipeRight={() => void rate("good")}
                >
                  <FlipCard
                    flipped={revealed}
                    onToggle={() => setRevealed((v) => !v)}
                    front={
                      <div className="flip-card-surface stack justify-between">
                        <div className="row">
                          <small>Prompt · Front</small>
                          <span className="grow" />
                          <small className="muted">Click or press Space to flip</small>
                        </div>
                        <div className="flip-card-body">
                          {current.kind === "code" ? (
                            <pre className="text-sm font-mono overflow-x-auto p-3 border border-[var(--line)] rounded bg-[var(--side)]">
                              <code>{current.front}</code>
                            </pre>
                          ) : (
                            <Render body={current.front} />
                          )}
                        </div>
                        <small className="muted">Recall the answer before revealing</small>
                      </div>
                    }
                    back={
                      <div className="flip-card-surface flip-card-surface-back stack justify-between">
                        <div className="row">
                          <small className="text-[var(--accent)]">Answer · Back</small>
                          <span className="grow" />
                          <small className="muted">Click to view prompt</small>
                        </div>
                        <div className="flip-card-body">
                          <Render body={current.back} />
                        </div>
                        <small className="muted">Drag right (Good), left (Again), or tap a rating</small>
                      </div>
                    }
                  />
                </SwipeCardDeck>

              {!revealed ? (
                <div className="stack !gap-2">
                  <Button onClick={() => setRevealed(true)}>Show answer</Button>
                  <small className="text-center flex items-center justify-center gap-1.5 flex-wrap">
                    <kbd>Space</kbd> to flip · <kbd>1–4</kbd> to rate recall
                  </small>
                </div>
              ) : (
                <div className="stack !gap-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <Button
                      variant="destructive"
                      className="rev-rate-btn"
                      aria-label="Again (1)"
                      aria-keyshortcuts="1"
                      title="Again — needs immediate review"
                      disabled={busy}
                      onClick={() => void rate("again")}
                    >
                      <RotateCcw aria-hidden="true" />
                      <span>Again</span>
                      <kbd aria-hidden="true">1</kbd>
                    </Button>
                    <Button
                      variant="secondary"
                      className="rev-rate-btn"
                      aria-label="Hard (2)"
                      aria-keyshortcuts="2"
                      title="Hard — difficult recall"
                      disabled={busy}
                      onClick={() => void rate("hard")}
                    >
                      <span>Hard</span>
                      <kbd aria-hidden="true">2</kbd>
                    </Button>
                    <Button
                      className="rev-rate-btn"
                      aria-label="Good (3)"
                      aria-keyshortcuts="3"
                      title="Good — successful recall"
                      disabled={busy}
                      onClick={() => void rate("good")}
                    >
                      <span>Good</span>
                      <kbd aria-hidden="true">3</kbd>
                    </Button>
                    <Button
                      variant="secondary"
                      className="rev-rate-btn"
                      aria-label="Easy (4)"
                      aria-keyshortcuts="4"
                      title="Easy — confident recall"
                      disabled={busy}
                      onClick={() => void rate("easy")}
                    >
                      <span>Easy</span>
                      <kbd aria-hidden="true">4</kbd>
                    </Button>
                  </div>
                </div>
              )}
              </div>
            </div>
          )}
        </>
      )}

      {tab === "decks" && (
        <>
          {!filteredDecks?.length ? (
            <p>
              {decks.data.length
                ? "No decks match your search."
                : "No decks created yet."}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDecks.slice(0, visible).map((d) => {
                const { total: count, due: dueCount } = countByDeck.get(
                  d.id,
                ) || { total: 0, due: 0 };
                return (
                  <div className="card rev-deck-card stack" key={d.id}>
                    <div className="row">
                      <h3 className="grow truncate">{d.title}</h3>
                      <ActionMenu
                        label={"Actions for deck " + d.title}
                        items={[
                          {
                            label: "Review deck",
                            icon: <Play />,
                            onSelect: () => {
                              setDeckFilter(d.id);
                              setTab("queue");
                              setRevealed(false);
                            },
                          },
                          {
                            label: "Edit / rename deck",
                            icon: <Pencil />,
                            onSelect: () => setDeckEdit(d),
                          },
                          {
                            label: "Delete deck",
                            icon: <Trash2 />,
                            destructive: true,
                            separatorBefore: true,
                            onSelect: async () => {
                              await remove("decks/" + d.id, d.title, {
                                title: "Delete deck?",
                                description: `Permanently deletes this deck and its ${count} flashcard${count === 1 ? "" : "s"}. Historical review logs remain preserved.`,
                                confirmLabel: "Delete deck",
                              });
                            },
                          },
                        ]}
                      />
                    </div>
                    {d.description && (
                      <p className="text-sm">{d.description}</p>
                    )}
                    <small className="tabular">
                      {dueCount} due · {count} total
                    </small>
                    {d.tags && <small>{d.tags}</small>}
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setDeckFilter(d.id);
                        setTab("queue");
                        setRevealed(false);
                      }}
                    >
                      Review deck
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "cards" && (
        <>
          {!allCards.data ? (
            <ListPageSkeleton error={allCards.error} />
          ) : !allCards.data.length ? (
            <p>No flashcards in this view.</p>
          ) : (
            <div>
              {allCards.data.slice(0, visible).map((c) => (
                <div className="line row wrap" key={c.id}>
                  <div className="grow min-w-0">
                    <div className="text-sm font-medium truncate">
                      {c.suspended ? "[Suspended] " : ""}
                      {c.front}
                    </div>
                    <small className="tabular">
                      {c.kind} · Due {c.due_date} · Interval {c.interval}d ·
                      Ease {formatEase(c.ease_factor)} · Reps {c.repetitions}
                    </small>
                  </div>
                  <div className="row !gap-0">
                    <Icon title="Edit card" onClick={() => setCardEdit(c)}>
                      <Pencil />
                    </Icon>
                    <ActionMenu
                      label="Actions for flashcard"
                      items={[
                        {
                          label: "Edit card",
                          icon: <Pencil />,
                          onSelect: () => setCardEdit(c),
                        },
                        {
                          label: c.suspended ? "Resume card" : "Suspend card",
                          icon: c.suspended ? <Play /> : <Pause />,
                          onSelect: () =>
                            save(
                              "cards/" + c.id,
                              { suspended: !c.suspended },
                              "PATCH",
                            ),
                        },
                        ...(decks.data && decks.data.length > 1
                          ? decks.data
                              .filter((dk) => dk.id !== c.deck_id)

                              .map((dk, di) => ({
                                label: "Move to " + dk.title,
                                icon: <Layers />,
                                separatorBefore: di === 0,
                                onSelect: async () => {
                                  if (
                                    await save(
                                      "cards/" + c.id,
                                      { deck_id: dk.id },
                                      "PATCH",
                                    )
                                  ) {
                                    toast.success(
                                      `Moved card to “${dk.title}”`,
                                    );
                                  }
                                },
                              }))
                          : []),
                        {
                          label: "Delete card",
                          icon: <Trash2 />,
                          destructive: true,
                          separatorBefore: true,
                          onSelect: async () => {
                            await remove("cards/" + c.id, "flashcard", {
                              title: "Delete flashcard?",
                              description:
                                "Permanently deletes this flashcard. Historical review logs are preserved.",
                              confirmLabel: "Delete card",
                            });
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "history" && (
        <>
          {!history ? (
            <ListPageSkeleton error={reviews.error} />
          ) : !history.length ? (
            <p>No card reviews recorded yet.</p>
          ) : (
            <div>
              {history.slice(0, visible).map((r) => (
                <div className="line row wrap" key={r.id}>
                  <span className="grow text-sm">
                    Rating: <strong className="capitalize">{r.rating}</strong>
                  </span>
                  <small className="tabular">
                    {r.previous_interval}d → {r.new_interval}d · Ease{" "}
                    {formatEase(r.ease_factor)} ·{" "}
                    {new Date(r.reviewed_at).toLocaleString()}
                  </small>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {visible < size && (
        <Button variant="secondary" onClick={() => setVisible((n) => n + 50)}>
          Show more ({visible} of {size})
        </Button>
      )}
      {deckEdit !== undefined && (
        <Modal
          title={deckEdit ? "Edit deck" : "New deck"}
          close={() => setDeckEdit(undefined)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              if (
                await save(
                  deckEdit ? "decks/" + deckEdit.id : "decks",
                  { ...d, course_id: d.course_id || null },
                  deckEdit ? "PATCH" : "POST",
                )
              )
                setDeckEdit(undefined);
            }}
          >
            <label>
              Deck title
              <input name="title" required defaultValue={deckEdit?.title} />
            </label>
            <label>
              Description
              <textarea
                name="description"
                rows={2}
                defaultValue={deckEdit?.description}
              />
            </label>
            <label>
              Course (optional)
              <select name="course_id" defaultValue={deckEdit?.course_id || ""}>
                <option value="">No linked course</option>
                {courses.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tags
              <input
                name="tags"
                defaultValue={deckEdit?.tags}
                placeholder="sql, http, async"
              />
            </label>
            <Button>Save deck</Button>
          </form>
        </Modal>
      )}

      {cardEdit !== undefined && (
        <Modal
          title={cardEdit ? "Edit flashcard" : "New flashcard"}
          close={() => setCardEdit(undefined)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              if (
                await save(
                  cardEdit ? "cards/" + cardEdit.id : "cards",
                  {
                    ...d,
                    deck_id: d.deck_id,
                    suspended: d.suspended === "on",
                  },
                  cardEdit ? "PATCH" : "POST",
                )
              )
                setCardEdit(undefined);
            }}
          >
            <label>
              Deck
              <select
                name="deck_id"
                required
                defaultValue={
                  cardEdit?.deck_id || deckFilter || decks.data?.[0]?.id
                }
              >
                {decks.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Card type
              <select name="kind" defaultValue={cardEdit?.kind || "qa"}>
                <option value="qa">Q&amp;A</option>
                <option value="concept">Concept</option>
                <option value="code">Code</option>
              </select>
            </label>
            <label>
              Front (question or code prompt)
              <textarea
                name="front"
                rows={3}
                required
                defaultValue={cardEdit?.front}
              />
            </label>
            <label>
              Back (answer or explanation)
              <textarea
                name="back"
                rows={4}
                required
                defaultValue={cardEdit?.back}
              />
            </label>
            <label>
              Code language (optional)
              <input
                name="code_language"
                defaultValue={cardEdit?.code_language}
                placeholder="python"
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                name="suspended"
                defaultChecked={cardEdit?.suspended}
              />
              Suspended (exclude from due queue)
            </label>
            <Button>Save flashcard</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
