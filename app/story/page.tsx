// app/story/page.tsx
// A full-screen recap of a day, month or year. Tap the right side to go on, the left to go back. Each story has one look, whose
// moving background changes with every slide, and each screen says one short thing.
"use client";

import Icon from "@/components/Icon";
import LoadingOverlay from "@/components/LoadingOverlay";
import ProblemPopup from "@/components/ProblemPopup";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import StoryBackground from "@/components/StoryBackground";
import StoryPictures from "@/components/StoryPictures";
import StoryWords from "@/components/StoryWords";
import { ACCENTS } from "@/components/decor/art";
import { CHARMS } from "@/components/decor/charms";
import { useRequireSession } from "@/hooks/useRequireSession";
import { useStoryMedia } from "@/hooks/useStoryMedia";
import { knownMemories } from "@/hooks/useStoryMemories";
import { storyMusicWanted, useStoryMusic } from "@/hooks/useStoryMusic";
import { useStoryTheme } from "@/hooks/useStoryTheme";
import { storyThemeInput } from "@/lib/storyLoaders";
import { factSource, noteFact } from "@/lib/domain/publicFacts";
import { StoryClock } from "@/lib/story/clock";
import { extrasFor } from "@/lib/story/extras";
import { scenesFor } from "@/lib/story/layout";
import { pageMs, pagesOf } from "@/lib/story/pages";
import { readyPictures, type StoryPictures as Pictures } from "@/lib/story/ready";
import { savePicture } from "@/lib/story/savePicture";
import { moodFor } from "@/lib/domain/storyMood";
import { isFaithful, remarkOf } from "@/lib/domain/storyText";
import { devLog, logging } from "@/lib/devLog";
import { readCachedAppearance, readCachedMoving } from "@/lib/theme";
import { openLook, restartLook } from "@/lib/storyLook";
import { loadStorySlides } from "@/lib/storySlides";
import { storyTitle, validPeriod, type Slide, type StoryKind } from "@/lib/domain/stories";
import { loadStatRows } from "@/lib/home/rows";
import { homeSnapshot } from "@/lib/home/session";
import { services } from "@/lib/services";
import type { StatRow } from "@/lib/domain/stats";

/** A finger resting this long pauses the story; anything shorter is a tap. */
const HOLD_MS = 220;
/** A finger must travel this far down, in pixels, before the story follows it; an ordinary tap wobbles by less. */
const PULL_FROM = 14;
/** How long the words wait for the pictures to arrive, and when only the words change. */
const WORDS_WAIT = 400;
const WORDS_WAIT_SAME = 40;

/** With more screens than this the bars along the top become one. */
const MANY_PAGES = 40;

function isKind(value: string | null): value is StoryKind {
  return value === "day" || value === "month" || value === "year";
}

/** Works that may be used without naming their maker. */
const noCreditNeeded = (license: string) => /\b(CC0|PDM)\b/i.test(license);

function StoryView() {
  const ready = useRequireSession();
  const router = useRouter();
  const params = useSearchParams();
  const kind = params.get("kind");
  const period = params.get("period") ?? "";
  const valid = isKind(kind) && validPeriod(kind, period);

  const [slides, setSlides] = useState<Slide[] | null>(null);
  // Your viewings, for telling the AI what the story is about.
  const [rows, setRows] = useState<StatRow[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  /** How far a downward swipe has pulled the story, in pixels; it closes once pulled far enough. */
  const [pull, setPull] = useState(0);
  // Set once the loading circle has closed completely, so the story never appears over a half-filled circle.
  const [revealed, setRevealed] = useState(false);
  const [pulling, setPulling] = useState(false);
  /** False until the first tap on the "Tap to play" screen, which lets the phone start the sound; with the music off there is no need for it. */
  const [started, setStarted] = useState(() => params.get("go") === "1" || !storyMusicWanted());
  const [animate] = useState(() => readCachedAppearance().animationsEnabled);
  /** A story keeps its number, so its backgrounds, layouts and stickers are the same every time and on every device. */
  const [seed, setSeed] = useState(1);
  /** Moves the background and the pictures, together. */
  const [clock] = useState(() => new StoryClock());
  /** The map's place, the person's photo and the posters, fetched before the story opens. */
  const [pictures, setPictures] = useState<Pictures | null>(null);

  const mood = useMemo(() => {
    if (!valid) return null;
    return isKind(kind) ? moodFor(kind, period, readCachedMoving()) : null;
  }, [valid, kind, period]);
  const storyKey = valid ? `${kind}:${period}` : null;
  // What the AI is told: the story's own headlines, once they are known. The searches wait for its answer.
  const themeInput = useMemo(
    () =>
      slides && mood ? isKind(kind) ? storyThemeInput(rows, slides, mood, kind, period) : null : null,
    [rows, slides, mood, kind, period],
  );
  const themeState = useStoryTheme(storyKey, themeInput);
  const media = useStoryMedia(storyKey, mood, themeState.theme, themeState.fromAi);
  const music = useStoryMusic(media.tracks);
  /** A festival's own drawn charms, for its slides where the AI chose nothing. */
  const charms = useMemo(() => (mood?.holiday ? CHARMS[mood.holiday.slug] ?? [] : []).filter((n) => n !== "icon" && ACCENTS[n]), [mood]);

  useEffect(() => {
    if (!ready || !valid) return;
    let cancelled = false;
    Promise.all([loadStatRows(), openLook(`${kind}:${period}`)]).then(([res, look]) => {
      if (cancelled) return;
      if (!res.ok) return setProblem(res.error);
      setRows(res.value);
      setSeed(look.seed);
      if (isKind(kind)) void loadStorySlides(res.value, kind, period, look).then((built) => {
        if (!cancelled) setSlides(built);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [ready, valid, kind, period]);

  const posterOf = useMemo(() => {
    const byId = new Map(rows.map((row) => [row.id, row.posterPath]));
    return (id: string) => byId.get(id) ?? null;
  }, [rows]);
  useEffect(() => {
    if (!slides) return;
    let cancelled = false;
    void readyPictures(slides, posterOf).then((got) => {
      if (!cancelled) setPictures(got);
    });
    return () => {
      cancelled = true;
    };
  }, [slides, posterOf]);

  const theme = themeState.theme;
  const style = themeState.style;
  const pages = useMemo(() => (slides && theme ? pagesOf(slides, theme.lines, theme.remarks) : []), [slides, theme]);
  // Which of the AI's sentences and remarks were turned down, for developer mode.
  useEffect(() => {
    if (!slides || !theme || !logging("storyAi")) return;
    for (const slide of slides) {
      const line = slide.topic ? theme.lines[slide.topic] : undefined;
      if (line && !isFaithful(line, slide)) devLog("storyAi", `wording turned down: "${line}"`, `shown instead: "${slide.say}"`);
      const remark = slide.topic ? theme.remarks?.[slide.topic] : undefined;
      if (remark && !remarkOf(slide, theme.remarks ?? {})) devLog("storyAi", `remark turned down: "${remark}"`, `the card says: "${slide.say}"`);
    }
  }, [slides, theme]);
  const scenes = useMemo(
    () => (style && pictures ? scenesFor({ pages, style, seed, posterOf, hasMap: (name) => name in pictures.points }) : []),
    [pages, style, seed, posterOf, pictures],
  );

  /** The stories still to play in a replay, as "kind:period" pairs. */
  const queue = (params.get("q") ?? "").split(",").filter(Boolean);

  function close() {
    if (window.history.length > 1) router.back();
    else router.push("/home/");
  }

  /** Counts taps so a tap starts the slide's time again. */
  const [taps, setTaps] = useState(0);
  const lastIndex = Math.max(0, pages.length - 1);
  /** Everything it needs is here. */
  const loaded = [theme !== null, media.ready, pictures !== null];
  const opened = loaded.every(Boolean);
  /** The story is on screen and going, not still behind its loading circle. */
  const running = started && revealed && opened;
  const slideMs = pages[index] ? pageMs(pages[index]) : 0;
  /** Paused with the button, until it is pressed again or you move to another slide. */
  const [paused, setPaused] = useState(false);
  /** Paused by a finger resting on the story, until it is lifted. */
  const [held, setHeld] = useState(false);
  const still = paused || held;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The tap that ends a hold is not a tap on the story. */
  const skipClick = useRef(false);
  /** What is left of the current slide's time, so a pause goes on from where it stopped. */
  const time = useRef({ slide: "", left: 0 });
  // Goes on by itself; stops on the last slide.
  useEffect(() => {
    if (!running || index >= lastIndex || still) return;
    const slideKey = `${index}-${taps}`;
    if (time.current.slide !== slideKey) time.current = { slide: slideKey, left: slideMs };
    const from = Date.now();
    const timer = setTimeout(() => setIndex((i) => Math.min(i + 1, lastIndex)), time.current.left);
    return () => {
      clearTimeout(timer);
      if (time.current.slide === slideKey) time.current.left = Math.max(0, time.current.left - (Date.now() - from));
    };
  }, [running, index, lastIndex, taps, still, slideMs]);
  // The pictures move while the story waits for its first tap too, and stop while it is paused or closed.
  useEffect(() => {
    clock.run(animate && revealed && opened && !still);
    return () => clock.run(false);
  }, [clock, animate, revealed, opened, still]);
  // The music stops and goes on with the story.
  const holdMusic = music.hold;
  useEffect(() => holdMusic(still), [holdMusic, still]);

  // A fun fact counts as seen once it is on screen, so the next story picks another.
  const factNow = running && pages[index]?.fun ? pages[index].slide.fun?.id : undefined;
  useEffect(() => {
    if (factNow) noteFact(factNow);
  }, [factNow]);

  /** Starts counting towards a hold, except on buttons that do something of their own. */
  function press(target: EventTarget) {
    skipClick.current = false;
    if (!started || (target as Element).closest?.("[data-nohold]")) return;
    holdTimer.current = setTimeout(() => {
      skipClick.current = true;
      setHeld(true);
    }, HOLD_MS);
  }

  function release() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHeld(false);
  }

  // Reaching the last slide counts as watching it to the end: it leaves the row under the search and joins the replay circle.
  const finishedMark = useRef<string | null>(null);
  useEffect(() => {
    if (!running || !isKind(kind) || index < lastIndex || finishedMark.current === `${kind}:${period}`) return;
    finishedMark.current = `${kind}:${period}`;
    const at = new Date().toISOString();
    homeSnapshot.stories = homeSnapshot.stories.map((s) => (s.kind === kind && s.period === period && !s.seen ? { ...s, seen: true, finishedAt: at } : s));
    void services.storyViews.markFinished(kind, period);
  }, [running, kind, period, index, lastIndex]);

  function step(by: 1 | -1) {
    if (pages.length === 0) return;
    setPaused(false);
    const next = index + by;
    if (next >= pages.length) {
      // A replay goes straight on to the next story; the tap that began it already allows sound.
      const [following, ...rest] = queue;
      const [k, p] = (following ?? "").split(":");
      if (following && isKind(k ?? null) && p && validPeriod(k as StoryKind, p)) return router.replace(`/story/?kind=${k}&period=${p}&go=1${rest.length ? `&q=${rest.join(",")}` : ""}`);
      return close();
    }
    setIndex(Math.max(0, next));
  }

  // On a computer: the arrows go back and on like a tap on either side, and the space bar pauses and plays.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const space = e.key === " ";
      if ((!by && !space) || e.altKey || e.ctrlKey || e.metaKey || !opened || !revealed) return;
      // The space bar would also press whichever button was clicked last.
      e.preventDefault();
      if (e.type === "keyup" || e.repeat) return;
      music.touch();
      if (!started) return setStarted(true);
      if (space) return setPaused((p) => !p);
      setTaps((n) => n + 1);
      step(by as 1 | -1);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  });

  if (!ready) return null;
  if (!valid) return <main className="p-6 text-sm">That story does not exist.</main>;

  const empty = slides !== null && slides.length === 0;
  const live = opened && revealed;
  const page = pages[index];
  const scene = page ? scenes[page.scene] : undefined;
  const last = index === lastIndex;
  const light = scene ? scene.view.style.ink[scene.view.variant] === "light" : true;
  const picksFor = (topic: string | undefined) => (topic ? theme?.picks[topic] : undefined);
  /** The same picture and background as the screen before, so only the words change. */
  const same = index > 0 && pages[index - 1]?.scene === page?.scene;

  // Whatever is on screen from Openverse is credited on the last screen, unless its licence asks for no credit.
  const credits = [
    ...(music.playing ? [music.playing.credit] : []),
    ...media.stickers.map((m) => m.credit),
  ].filter((c) => !noCreditNeeded(c.license)).map((c) => `${c.title}${c.creator ? ` by ${c.creator}` : ""}, ${c.license}`);
  // And so is whoever counted the averages in a fun fact.
  for (const p of pages) {
    const source = p.fun && p.slide.fun ? factSource(p.slide.fun.id) : null;
    if (source && !credits.includes(source)) credits.push(source);
  }

  function save(button: Element) {
    if (!page || !scene || !pictures) return;
    const { slide } = page;
    const memories = knownMemories(slide.sessionIds?.length ? slide.sessionIds : slides?.[0]?.sessionIds);
    const words = button.closest("main")?.querySelector(".font-serif");
    void savePicture({
      page, scene, time: clock.now, name: `filme-${period}-${index + 1}.png`,
      faces: pictures.faces,
      extras: extrasFor({ picks: picksFor(slide.topic), found: media.stickers, charms, memories, layout: scene.layout, panel: scene.kind === "panel", crowded: scene.crowded, seed: scene.seed }),
      person: slide.design?.type === "person" ? { name: slide.design.name, photo: pictures.faces[slide.design.name] ?? null } : undefined,
      font: { serif: words ? getComputedStyle(words).fontFamily : "serif", plain: getComputedStyle(button).fontFamily },
    });
  }

  /** Dragging down pulls the story along and closes it when it has gone far enough. */
  const pullStart = (e: React.TouchEvent) => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const pullMove = (e: React.TouchEvent) => {
    const from = touchStart.current;
    if (!from) return;
    const dx = Math.abs(e.touches[0].clientX - from.x), dy = e.touches[0].clientY - from.y;
    // A moving finger is a swipe, not a hold.
    if (Math.hypot(dx, dy) > 10 && !held && holdTimer.current) clearTimeout(holdTimer.current);
    // Only a clear, mostly downward drag counts; the first few pixels are left out so it does not jump.
    if (dy > PULL_FROM && dy > dx) {
      setPulling(true);
      setPull(dy - PULL_FROM);
    }
  };
  /** Ends a drag; true when it was one to the side. */
  const pullEnd = (e: React.TouchEvent, sideways: ((by: 1 | -1) => void) | null) => {
    const from = touchStart.current;
    touchStart.current = null;
    setPulling(false);
    if (from === null) return;
    const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
    if (dy > 120 && dy > Math.abs(dx)) return close();
    setPull(0);
    if (sideways && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) sideways(dx < 0 ? 1 : -1);
  };
  const moved = { transform: pull > 0 ? `translateY(${pull}px)` : undefined, transition: pulling ? "none" : "transform 200ms ease-out" };

  return (
    <>
      {(opened || problem || empty) && (
        <main
          className={`fixed inset-0 flex select-none justify-center bg-black [-webkit-touch-callout:none] ${still ? "story-still" : ""} ${animate ? "story-moving" : ""}`}
          style={moved}
          onClickCapture={(e) => {
            if (!skipClick.current) return;
            skipClick.current = false;
            e.stopPropagation();
          }}
          onClick={() => { music.touch(); if (!paused) setTaps((n) => n + 1); }}
          onPointerDown={(e) => press(e.target)}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
          onContextMenu={(e) => e.preventDefault()}
          onTouchStart={pullStart}
          onTouchMove={pullMove}
          onTouchEnd={(e) => pullEnd(e, step)}
        >
          {/* As wide as a phone at most, so a story looks the same on a computer. */}
          <div className="story-frame relative h-full w-full max-w-[62dvh] overflow-hidden"
            style={{ color: light ? "#ffffff" : "#17131c", "--ink": light ? "#ffffff" : "#17131c", "--paper": light ? "#17131c" : "#ffffff", "--panel": light ? "rgba(14,11,20,0.74)" : "rgba(255,255,255,0.88)" } as CSSProperties}>
            {scene && <StoryBackground view={scene.view} clock={clock} animate={animate} />}

            {/* This slide's pictures and, unseen, the next one's, so they are loaded by the time it comes. */}
            {page && slides && pictures && (
              <div className="story-stage">
                {[page.scene, page.scene + 1].filter((n) => scenes[n]).map((n) => (
                  <StoryPictures key={n} slide={slides[n]} scene={scenes[n]} active={live && n === page.scene} clock={clock} animate={animate} ready={pictures}
                    picks={picksFor(slides[n].topic)} found={media.stickers} charms={charms} fallbackSessions={slides[0]?.sessionIds} />
                ))}
              </div>
            )}
            <div aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-[15%] ${light ? "bg-[linear-gradient(rgba(0,0,0,0.5)_30%,transparent)]" : "bg-[linear-gradient(rgba(255,255,255,0.62)_30%,transparent)]"}`} />

            <button type="button" aria-label="Previous" className="absolute inset-y-0 left-0 z-10 w-1/3" onClick={() => step(-1)} />
            <button type="button" aria-label="Next" className="absolute inset-y-0 right-0 z-10 w-2/3" onClick={() => step(1)} />

            {/* The bars, title and buttons appear once the story is started. */}
            <div className={`relative z-20 flex gap-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] ${started ? "" : "invisible"}`}>
              {pages.length > MANY_PAGES ? (
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-current/30"><div className="h-full bg-current" style={{ width: `${((index + 1) / pages.length) * 100}%` }} /></div>
              ) : pages.map((_, i) => (
                <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-current/30">
                  {i < index || (i === index && started && (!animate || last)) ? (
                    <div className="h-full w-full bg-current" />
                  ) : i === index && started ? (
                    <div key={`${index}-${taps}`} className="h-full bg-current" style={{ animation: `story-fill ${slideMs}ms linear forwards`, animationPlayState: still || !live ? "paused" : "running" }} />
                  ) : null}
                </div>
              ))}
            </div>
            <div data-nohold className={`relative z-20 flex items-center justify-between px-4 py-3 text-sm ${started ? "" : "invisible"}`}>
              <span className="min-w-0 truncate opacity-85">{isKind(kind) ? storyTitle(kind, period) : ""}{mood?.holiday ? ` · ${mood.holiday.name}` : ""}</span>
              <span className="flex shrink-0 items-center gap-3 opacity-85">
                <button type="button" aria-label={paused ? "Play the story" : "Pause the story"} onClick={(e) => { e.stopPropagation(); setPaused((p) => !p); }} className="px-2">
                  <Icon name={paused ? "play" : "pause"} size={22} />
                </button>
                {music.available && (
                  <button type="button" aria-pressed={music.on} aria-label={music.on ? "Turn the music off" : "Turn the music on"} onClick={(e) => { e.stopPropagation(); music.toggle(); }} className="px-2">
                    <Icon name={music.on ? "sound" : "mute"} size={22} />
                  </button>
                )}
                {/* Throws away this story's saved look, stickers and music and builds them again. */}
                <button type="button" aria-label="Make this story again" onClick={(e) => { e.stopPropagation(); if (storyKey) void restartLook(storyKey).then(() => window.location.reload()); }} className="px-2"><Icon name="refresh" size={22} /></button>
                <button type="button" aria-label="Save as picture" onClick={(e) => { e.stopPropagation(); save(e.currentTarget); }} className="px-2"><Icon name="download" size={22} /></button>
                <button type="button" aria-label="Close" onClick={(e) => { e.stopPropagation(); close(); }} className="px-2"><Icon name="close" size={22} /></button>
              </span>
            </div>

            <ProblemPopup message={problem} onClose={() => setProblem(null)} />
            {empty && <p className="absolute inset-x-8 top-1/2 text-center opacity-75">Nothing to show for this one yet.</p>}

            {page && scene && live && (
              <div className="story-stage z-20">
                <StoryWords key={index} page={page} layout={scene.layout} look={animate ? scene.view.style.words : null} wait={same ? WORDS_WAIT_SAME : WORDS_WAIT}
                  framed={scene.view.style.framed?.includes(scene.view.variant) ?? false} />
              </div>
            )}
            {last && live && credits.length > 0 && (
              <p className="pointer-events-none absolute inset-x-4 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mx-auto w-fit rounded-lg bg-[var(--panel)] px-2 py-1 text-center text-[10px] leading-snug opacity-80">{credits.join(" · ")}</p>
            )}

            {page && !started && (
              // Its own top layer over the whole story. The tap lets the phone play sound and reaches the page's own tap handler, which starts the music.
              <button type="button" aria-label="Tap to play" onClick={() => setStarted(true)} className="absolute inset-0 z-30 flex justify-center bg-black/20 pt-[44.5cqh] backdrop-blur-[9px]">
                <span className="font-serif text-2xl text-white [text-shadow:0_0_12px_rgba(0,0,0,0.6)]">Tap to play</span>
              </button>
            )}
          </div>
        </main>
      )}

      {!live && !problem && !empty && (
        // Pulling down closes the story while it loads, as it does once it is open. Touches on the overlay reach this wrapper through
        // React. The wrapper has no layer of its own, as that would put it over the circle, which is drawn at the end of the page.
        <div onTouchStart={pullStart} onTouchMove={pullMove} onTouchEnd={(e) => pullEnd(e, null)}>
          <div aria-hidden className="frosted fixed inset-0" style={moved} />
          <LoadingOverlay offsetY={pull} active={!opened} onDone={() => setRevealed(true)} progress={loaded.filter(Boolean).length / loaded.length} />
          <button type="button" aria-label="Close" onClick={close} className="fixed right-4 top-[max(1rem,env(safe-area-inset-top))] z-[60] p-2 text-white"><Icon name="close" size={22} /></button>
        </div>
      )}
    </>
  );
}

/** Each story in a replay starts fresh, so the page is keyed by which story it is. */
function KeyedStory() {
  const params = useSearchParams();
  return <StoryView key={`${params.get("kind")}:${params.get("period")}`} />;
}

export default function StoryPage() {
  return (
    <Suspense>
      <KeyedStory />
    </Suspense>
  );
}
