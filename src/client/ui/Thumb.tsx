// A picture in a list, small: a scene's row, a map to pick, the Library. A big picture is
// never shown from its own file here (thumbs.ts says why): its small one is asked for when the
// row comes on screen, and shown once it's made.
import { useEffect, useRef, useState } from "preact/hooks";
import { needsThumb, thumbs } from "../thumbs";

/**
 * The address to show for a picture in a list: its own when it's small, its small one when
 * it's big (null until that's ready). `wanted` false leaves a big picture alone: nothing is
 * fetched for a row nobody can see.
 */
export function useThumb(url: string | null, width: number | undefined, height: number | undefined, wanted = true): string | null {
  const big = needsThumb(width, height);
  const [, again] = useState(0);
  useEffect(() => {
    if (!url || !big || !wanted) return;
    const tell = () => again((n) => n + 1);
    // Asked for here as well as below: this is what queues it, and what is told when it's made.
    if (thumbs().get(url, width ?? 0, height ?? 0, tell)) tell();
    return () => thumbs().forget(url, tell);
  }, [url, big, wanted, width, height]);
  if (!url) return null;
  if (!big) return url;
  return wanted ? thumbs().get(url, width ?? 0, height ?? 0, () => undefined) : null;
}

/** Whether an element is on screen, or near enough that it soon will be. */
function useOnScreen<T extends Element>(): [{ current: T | null }, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") return void setSeen(true);
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return [ref, seen];
}

/** A picture in a grid of pictures to pick from. Its place is kept while a big one's small picture is made. */
export function Thumb(props: { url: string; width?: number; height?: number; alt: string; draggable?: boolean }) {
  const [ref, seen] = useOnScreen<HTMLImageElement>();
  const src = useThumb(props.url, props.width, props.height, seen);
  // No src yet: the box is there (the grid's own checked background), and the name beneath it.
  return <img ref={ref} src={src ?? undefined} alt={src ? props.alt : ""} loading="lazy" draggable={props.draggable} />;
}

/** A scene's thumbnail in its row: the scene's own colour, with its map small over it once that's ready. */
export function SceneThumb(props: { url: string | null; width?: number; height?: number; background: string }) {
  const [ref, seen] = useOnScreen<HTMLDivElement>();
  const src = useThumb(props.url, props.width, props.height, seen);
  return <div ref={ref} class="scene-thumb" style={{ background: props.background, backgroundImage: src ? `url(${src})` : undefined }} />;
}
