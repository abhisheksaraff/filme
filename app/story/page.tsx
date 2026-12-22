// app/story/page.tsx
// A full-screen recap of a day, month or year. Tap the right side to go on, the left to go back. Each slide takes its
// colours from its poster, with cut-out stickers round the edges and soft music chosen for the season or festival.
"use client";

import Icon from "@/components/Icon";
import LoadingOverlay from "@/components/LoadingOverlay";
import ProblemPopup from "@/components/ProblemPopup";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import StoryDesign from "@/components/StoryDesign";
import StoryStickers, { memoriesFor, shuffleWith, stickerCount, stickersFor, type Sticker } from "@/components/StoryStickers";
import { ACCENTS } from "@/components/decor/art";
import { CHARMS } from "@/components/decor/charms";
import { useRequireSession } from "@/hooks/useRequireSession";
import { useStoryMedia } from "@/hooks/useStoryMedia";
import { useStoryMemories } from "@/hooks/useStoryMemories";
import { storyMusicWanted, useStoryMusic } from "@/hooks/useStoryMusic";
import { useStoryTheme } from "@/hooks/useStoryTheme";
import { forgetStory, storyThemeInput } from "@/lib/storyLoaders";
import { gradientFor, gradientFromPicture, type Gradient } from "@/lib/color";
import { moodFor } from "@/lib/domain/storyMood";
import { readCachedAppearance, readCachedMoving } from "@/lib/theme";
import { tmdbImageUrl } from "@/lib/adapters/tmdb/images";
import { headlineOf } from "@/lib/domain/storyText";
import { buildStory, storyTitle, validPeriod, type Slide, type StoryKind } from "@/lib/domain/stories";
import { loadStatRows } from "@/lib/home/rows";
import { homeSnapshot } from "@/lib/home/session";
import { services } from "@/lib/services";
import type { StatRow } from "@/lib/domain/stats";

/** How long a slide stays before the next one. */
const SLIDE_MS = 6000;
/** A finger resting this long pauses the story; anything shorter is a tap. */
const HOLD_MS = 220;

function isKind(value: string | null): value is StoryKind {
  return value === "day" || value === "month" || value === "year";
}

/** Writes text centred, breaking it into lines that fit the width. */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let line = "";
  let top = y;
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, top);
      line = word;
      top += lineHeight;
    } else line = test;
  }
  ctx.fillText(line, x, top);
  return top;
}

/** The key part of a sentence: huge when short, stepping down so a long film title stays within three lines. */
const keySize = (text: string) => (text.length > 26 ? "text-3xl" : text.length > 12 ? "text-4xl" : "text-6xl");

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
  /** Each poster's main colour as a gradient, filled in as the pictures are read. */
  const [grads, setGrads] = useState<Record<string, Gradient>>({});
  const [animate] = useState(() => readCachedAppearance().animationsEnabled);
  /** New each time the story opens, so the stickers are picked and placed differently every time. */
  const [seed] = useState(() => Math.floor(Math.random() * 1_000_000_000));
  /** The poster tapped on each quiz slide, by slide number. */
  const [picks, setPicks] = useState<Record<number, number>>({});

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
  const media = useStoryMedia(storyKey, mood, themeState.theme);
  const music = useStoryMusic(media.tracks);
  // Real cut-outs when enough were found; otherwise a festival's own drawn charms.
  const pool: Sticker[] = useMemo(() => {
    if (media.stickers.length >= 2) return shuffleWith(media.stickers.map((m): Sticker => ({ kind: "picture", url: m.url })), seed);
    return (mood?.holiday ? CHARMS[mood.holiday.slug] ?? [] : []).filter((n) => n !== "icon" && ACCENTS[n]).map((name) => ({ kind: "charm", name }));
  }, [media.stickers, mood, seed]);

  useEffect(() => {
    if (!ready || !valid) return;
    let cancelled = false;
    loadStatRows().then((res) => {
      if (cancelled) return;
      if (!res.ok) return setProblem(res.error);
      setRows(res.value);
      if (isKind(kind)) setSlides(buildStory(res.value, kind, period));
    });
    return () => {
      cancelled = true;
    };
  }, [ready, valid, kind, period]);

  useEffect(() => {
    let cancelled = false;
    for (const path of new Set((slides ?? []).map((x) => x.posterPath).filter((x): x is string => x !== null))) {
      const url = tmdbImageUrl(path, "w185");
      if (!url) continue;
      gradientFromPicture(url).then((g) => {
        if (!cancelled && g) setGrads((prev) => (prev[path] ? prev : { ...prev, [path]: g }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [slides]);

  const slideNow = slides?.[index];
  const memories = useStoryMemories(slideNow?.sessionIds?.length ? slideNow.sessionIds : slides?.[0]?.sessionIds, slideNow?.heading ?? "story");

  /** The stories still to play in a replay, as "kind:period" pairs. */
  const queue = (params.get("q") ?? "").split(",").filter(Boolean);

  function close() {
    if (window.history.length > 1) router.back();
    else router.push("/home/");
  }

  /** Counts taps so a tap starts the slide's time again. */
  const [taps, setTaps] = useState(0);
  const lastIndex = slides ? slides.length - 1 : 0;
  /** The story is on screen and going, not still behind its loading circle. */
  const running = started && revealed && themeState.theme !== null && media.ready;
  // A quiz waits for its answer before the story goes on.
  const waiting = slides?.[index]?.design?.type === "quiz" && picks[index] === undefined;
  /** Paused with the button, until it is pressed again or you move to another slide. */
  const [paused, setPaused] = useState(false);
  /** Paused by a finger resting on the story, until it is lifted. */
  const [held, setHeld] = useState(false);
  const still = paused || held;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The tap that ends a hold is not a tap on the story. */
  const skipClick = useRef(false);
  /** What is left of the current slide's time, so a pause goes on from where it stopped. */
  const time = useRef({ slide: "", left: SLIDE_MS });
  // Goes on by itself; stops on the last slide.
  useEffect(() => {
    if (!slides || !running || index >= lastIndex || waiting || still) return;
    const slideKey = `${index}-${taps}`;
    if (time.current.slide !== slideKey) time.current = { slide: slideKey, left: SLIDE_MS };
    const from = Date.now();
    const timer = setTimeout(() => setIndex((i) => Math.min(i + 1, lastIndex)), time.current.left);
    return () => {
      clearTimeout(timer);
      if (time.current.slide === slideKey) time.current.left = Math.max(0, time.current.left - (Date.now() - from));
    };
  }, [slides, running, index, lastIndex, taps, waiting, still]);
  // The music stops and goes on with the story.
  const holdMusic = music.hold;
  useEffect(() => holdMusic(still), [holdMusic, still]);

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
    if (!slides || !running || !isKind(kind) || index < lastIndex || finishedMark.current === `${kind}:${period}`) return;
    finishedMark.current = `${kind}:${period}`;
    const at = new Date().toISOString();
    homeSnapshot.stories = homeSnapshot.stories.map((s) => (s.kind === kind && s.period === period && !s.seen ? { ...s, seen: true, finishedAt: at } : s));
    void services.storyViews.markFinished(kind, period);
  }, [slides, running, kind, period, index, lastIndex]);

  function step(by: 1 | -1) {
    if (!slides) return;
    setPaused(false);
    const next = index + by;
    if (next >= slides.length) {
      // A replay goes straight on to the next story; the tap that began it already allows sound.
      const [following, ...rest] = queue;
      const [k, p] = (following ?? "").split(":");
      if (following && isKind(k ?? null) && p && validPeriod(k as StoryKind, p)) return router.replace(`/story/?kind=${k}&period=${p}&go=1${rest.length ? `&q=${rest.join(",")}` : ""}`);
      return close();
    }
    setIndex(Math.max(0, next));
  }

  /** Draws the current slide onto a canvas and downloads it as a PNG. */
  async function savePicture() {
    if (!slide || !words) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const back = ctx.createLinearGradient(0, 0, 400, 1920);
    back.addColorStop(0, grad.from);
    back.addColorStop(1, grad.to);
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, 1080, 1920);
    // Stickers: only pictures that were checked as readable are drawn, so the canvas stays exportable.
    for (const { sticker, slot } of stickersFor(pool, index, seed, stickerCount(memoriesFor(memories, index).length > 0))) {
      if (sticker.kind !== "picture") continue;
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = sticker.url;
        await img.decode();
        const w = slot.size * 1080;
        const h = (img.height / img.width) * w;
        ctx.save();
        ctx.translate(slot.x * 1080, slot.y * 1920);
        ctx.rotate((slot.rot * Math.PI) / 180);
        ctx.shadowColor = "rgba(0,0,0,0.35)";
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 10;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
      } catch {
        // A sticker that fails to load is just left out of the picture.
      }
    }
    // The slide's own stubs and photos, laid the same way as on screen; any that cannot be read are left out.
    for (const { memory, slot } of memoriesFor(memories, index)) {
      // The file itself is fetched through the server, since the store's links can be shown but not copied into a picture.
      const file = await services.images.file(memory.id);
      if (!file.ok) continue;
      const address = URL.createObjectURL(file.value);
      try {
        const img = new Image();
        img.src = address;
        await img.decode();
        const w = slot.size * 1080;
        ctx.save();
        ctx.translate(slot.x * 1080, slot.y * 1920);
        ctx.rotate((slot.rot * Math.PI) / 180);
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = 30;
        ctx.shadowOffsetY = 14;
        if (memory.kind === "photo") {
          const frame = 16;
          const pw = w - frame * 2;
          const ph = pw * 1.25;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(-w / 2, -(ph + frame * 3.5) / 2, w, ph + frame * 3.5);
          ctx.shadowColor = "transparent";
          ctx.drawImage(img, -w / 2 + frame, -(ph + frame * 3.5) / 2 + frame, pw, ph);
        } else {
          ctx.drawImage(img, -w / 2, -((img.height / img.width) * w) / 2, w, (img.height / img.width) * w);
        }
        ctx.restore();
      } catch {
        // Left out of the picture.
      } finally {
        URL.revokeObjectURL(address);
      }
    }
    // The same order as on screen: the picture, the sentence with its key part large, then the small fact.
    ctx.textAlign = "center";
    let textTop = 820;
    if (slide.design?.type === "summary") {
      // The summary card: a soft panel with the top titles and one line for the rest.
      const card = slide.design;
      const fit = (text: string, width: number) => {
        let cut = text;
        while (ctx.measureText(cut).width > width && cut.length > 4) cut = cut.slice(0, -2);
        return cut === text ? text : `${cut.trimEnd()}…`;
      };
      ctx.fillStyle = "#00000040";
      ctx.beginPath();
      ctx.roundRect(140, 480, 800, 180 + card.top.length * 90, 60);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "500 52px sans-serif";
      card.top.forEach((t, i) => ctx.fillText(fit(t, 700), 540, 590 + i * 90));
      ctx.fillStyle = "#ffffffb3";
      ctx.font = "38px sans-serif";
      ctx.fillText(fit(card.details.join(" · "), 700), 540, 600 + card.top.length * 90);
      textTop = 1120;
    } else if (poster) {
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = poster;
        await img.decode();
        const w = 520;
        const h = (img.height / img.width) * w;
        ctx.drawImage(img, 280, 340, w, h);
        textTop = 340 + h + 140;
      } catch {
        // Without the poster the text is simply placed higher.
      }
    }
    let below = textTop;
    if (words.before) {
      ctx.fillStyle = "#ffffffd9";
      ctx.font = "400 56px serif";
      below = wrap(ctx, words.before, 540, below, 860, 70) + 130;
    }
    const keyPx = words.key.length > 26 ? 76 : words.key.length > 12 ? 100 : 150;
    ctx.fillStyle = "#ffffff";
    ctx.font = `400 ${keyPx}px serif`;
    below = wrap(ctx, words.key, 540, below + (keyPx > 100 ? 20 : 0), 920, keyPx * 1.1) + 95;
    if (words.after) {
      ctx.fillStyle = "#ffffffd9";
      ctx.font = "400 56px serif";
      below = wrap(ctx, words.after, 540, below, 860, 70) + 95;
    }
    if (slide.fact) {
      ctx.fillStyle = "#ffffffa6";
      ctx.font = "38px sans-serif";
      wrap(ctx, slide.fact, 540, below, 860, 52);
    }
    ctx.fillStyle = "#ffffff66";
    ctx.font = "36px sans-serif";
    ctx.fillText("filmè", 540, 1820);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `filme-${period}-${index + 1}.png`;
      link.click();
      URL.revokeObjectURL(link.href);
    }, "image/png");
  }

  if (!ready) return null;
  if (!valid) return <main className="p-6 text-sm">That story does not exist.</main>;

  // The story opens only once its AI theme, pictures and first track are ready.
  const opened = themeState.theme !== null && media.ready;
  const empty = slides !== null && slides.length === 0;
  if (!problem && !empty && !(opened && revealed)) {
    if (themeState.done && themeState.theme === null) {
      return (
        <main className="fixed inset-0 flex flex-col items-center justify-center gap-5 bg-neutral-950 px-8 text-center text-white">
          <p className="font-serif text-2xl">We couldn&apos;t make this story right now.</p>
          <div className="flex gap-3">
            <button type="button" onClick={themeState.retry} className="rounded-full bg-white px-5 py-2 text-sm font-medium text-neutral-950">Try again</button>
            <button type="button" onClick={close} className="rounded-full border border-white/40 px-5 py-2 text-sm">Close</button>
          </div>
        </main>
      );
    }
    return (
      // Pulling down closes the story while it loads, as it does once it is open. Touches on the overlay reach this wrapper through React.
      <div
        onTouchStart={(e) => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchMove={(e) => {
          const start = touchStart.current;
          if (!start) return;
          const dy = e.touches[0].clientY - start.y;
          if (dy > 0 && dy > Math.abs(e.touches[0].clientX - start.x)) {
            setPulling(true);
            setPull(dy);
          }
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          setPulling(false);
          if (start === null) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (dy > 120 && dy > Math.abs(dx)) return close();
          setPull(0);
        }}
      >
        {/* Nothing of the story is ready to show, so the overlay blurs the story's own colours. */}
        <div aria-hidden className="fixed inset-0" style={{ background: `linear-gradient(160deg, ${gradientFor(mood?.hue ?? 220).from}, ${gradientFor(mood?.hue ?? 220).to})`, transform: pull > 0 ? `translateY(${pull}px)` : undefined, transition: pulling ? "none" : "transform 200ms ease-out" }} />
        <LoadingOverlay offsetY={pull} active={!opened} onDone={() => setRevealed(true)} progress={((themeState.theme !== null ? 1 : 0) + (media.ready ? 1 : 0)) / 2} />
        <button type="button" aria-label="Close" onClick={close} className="fixed right-4 top-[max(1rem,env(safe-area-inset-top))] z-[60] p-2 text-white"><Icon name="close" size={22} /></button>
      </div>
    );
  }

  const slide = slides?.[index];
  const poster = tmdbImageUrl(slide?.posterPath, "w342");
  const grad = (slide?.posterPath ? grads[slide.posterPath] : undefined) ?? gradientFor((mood?.hue ?? 220) + index * 28);
  const last = slides !== null && index === slides.length - 1;
  const words = slide ? headlineOf(slide, themeState.theme?.lines) : null;
  // Whatever is on screen from Openverse is credited on the last slide, unless its licence asks for no credit.
  const credits = [
    ...(music.playing ? [music.playing.credit] : []),
    ...(pool.length > 0 && pool[0].kind === "picture" ? media.stickers.map((m) => m.credit) : []),
  ].filter((c) => !noCreditNeeded(c.license)).map((c) => `${c.title}${c.creator ? ` by ${c.creator}` : ""}, ${c.license}`);

  return (
    <main
      className="fixed inset-0 flex select-none flex-col text-white [-webkit-touch-callout:none]"
      style={{ background: `linear-gradient(160deg, ${grad.from}, ${grad.to})`, transform: pull > 0 ? `translateY(${pull}px)` : undefined, transition: pulling ? "none" : "transform 200ms ease-out" }}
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
      onTouchStart={(e) => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchMove={(e) => {
        const start = touchStart.current;
        if (!start) return;
        const dy = e.touches[0].clientY - start.y;
        // A moving finger is a swipe, not a hold.
        if (Math.hypot(dy, e.touches[0].clientX - start.x) > 10 && !held && holdTimer.current) clearTimeout(holdTimer.current);
        // Only a mostly downward drag pulls the story along.
        if (dy > 0 && dy > Math.abs(e.touches[0].clientX - start.x)) {
          setPulling(true);
          setPull(dy);
        }
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        touchStart.current = null;
        setPulling(false);
        if (start === null) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (dy > 120 && dy > Math.abs(dx)) return close();
        setPull(0);
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
      }}
    >
      {/* The wall of posters goes under everything, so your tickets and the stickers lie on top of it. */}
      {slide?.design?.type === "busy" && (
        <div key={index} className="absolute inset-0 isolate"><StoryDesign design={slide.design} animate={animate} memories={memories} /></div>
      )}
      {/* The tickets slide has its own spiral of them. */}
      <StoryStickers pool={pool} index={index} seed={seed} animate={animate} memories={slide?.design?.type === "tickets" ? [] : memories} />
      {/* The bars, title and buttons appear once the story is started; until then they only keep their place. */}
      <div className={`relative z-10 flex gap-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] ${started ? "" : "invisible"}`}>
        {slides?.map((_, i) => (
          <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
            {i < index || (i === index && started && !waiting && (!animate || last)) ? (
              <div className="h-full w-full bg-white" />
            ) : i === index && started && !waiting ? (
              <div key={`${index}-${taps}`} className="h-full bg-white" style={{ animation: `story-fill ${SLIDE_MS}ms linear forwards`, animationPlayState: still ? "paused" : "running" }} />
            ) : null}
          </div>
        ))}
      </div>
      <div data-nohold className={`relative z-50 flex items-center justify-between px-4 py-3 text-sm text-white/70 ${started ? "" : "invisible"}`}>
        <span>{isKind(kind) ? storyTitle(kind, period) : ""}{mood?.holiday ? ` · ${mood.holiday.name}` : ""}</span>
        <span className="flex items-center gap-3">
          {started && (
            <button type="button" aria-label={paused ? "Play the story" : "Pause the story"}
              onClick={(e) => { e.stopPropagation(); setPaused((p) => !p); }} className="relative z-10 px-2">
              <Icon name={paused ? "play" : "pause"} size={22} />
            </button>
          )}
          {music.available && (
            <button type="button" aria-pressed={music.on} aria-label={music.on ? "Turn the music off" : "Turn the music on"}
              onClick={(e) => { e.stopPropagation(); music.toggle(); }} className="relative z-10 px-2">
              <Icon name={music.on ? "sound" : "mute"} size={22} />
            </button>
          )}
          {/* Throws away this story's saved look, stickers and music and builds them again. */}
          <button type="button" aria-label="Make this story again" onClick={(e) => { e.stopPropagation(); if (!storyKey) return; forgetStory(storyKey); window.location.reload(); }} className="relative z-10 px-2"><Icon name="refresh" size={22} /></button>
          <button type="button" aria-label="Save as picture" onClick={savePicture} className="relative z-10 px-2"><Icon name="download" size={22} /></button>
          <button type="button" aria-label="Close" onClick={close} className="relative z-10 px-2"><Icon name="close" size={22} /></button>
        </span>
      </div>

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <button type="button" aria-label="Previous" className="absolute inset-y-0 left-0 w-1/3" onClick={() => step(-1)} />
        <button type="button" aria-label="Next" className="absolute inset-y-0 right-0 w-2/3" onClick={() => step(1)} />

        <ProblemPopup message={problem} onClose={() => setProblem(null)} />
        {slides && slides.length === 0 && <p className="text-white/70">Nothing to show for this one yet.</p>}
        {!slides && !problem && <p className="text-white/70">Loading…</p>}

        {slide && (
          <>
            {slide.design && slide.design.type !== "busy" ? (
              <StoryDesign design={slide.design} animate={animate} memories={memories} picked={picks[index] ?? null}
                onPick={(i) => { setPicks((p) => ({ ...p, [index]: i })); setTaps((n) => n + 1); music.touch(); }} />
            ) : !slide.design && poster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" className="w-40 rounded-xl shadow-lg" />
            )}
            {/* One sentence said to you, with its key part huge so it is read first. */}
            {words && (
              <p className="pointer-events-none max-w-sm text-balance font-serif text-xl leading-snug text-white/85 [text-shadow:0_1px_10px_rgba(0,0,0,0.35)]">
                {words.before && <span className="block">{words.before}</span>}
                <span className={`my-1 line-clamp-3 block leading-[1.08] text-white ${keySize(words.key)}`}>{words.key}</span>
                {words.after && <span className="block">{words.after}</span>}
              </p>
            )}
            {slide.fact && <p className="pointer-events-none max-w-xs text-sm text-white/65 [text-shadow:0_1px_8px_rgba(0,0,0,0.35)]">{slide.fact}</p>}
            {last && credits.length > 0 && (
              <p className="absolute inset-x-6 bottom-4 text-[10px] leading-snug text-white/45">{credits.join(" · ")}</p>
            )}
          </>
        )}
      </div>
      {slide && !started && (
        // Its own top layer over the whole story, so nothing drawn on a slide can sit above it. The tap lets the phone play sound and reaches the page's own tap handler, which starts the music.
        <button type="button" aria-label="Tap to play" onClick={() => setStarted(true)} className="absolute inset-0 z-40 flex items-center justify-center bg-black/35 backdrop-blur-2xl">
          <span className="font-serif text-4xl text-white">Tap to play</span>
        </button>
      )}
    </main>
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
