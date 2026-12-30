import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { makeHeroImage } from "@/features/heroImage/makeHeroImage";

type Download = { size: number; name: string; url: string };

/** Puts a product's own pixels on the locked studio background. Nothing is uploaded or saved. */
export default function HeroImage() {
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [cutout, setCutout] = useState<File | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const current = useRef(0);

  useEffect(() => {
    const url = photo?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo]);

  useEffect(
    () => () => {
      for (const { url } of downloads) URL.revokeObjectURL(url);
    },
    [downloads],
  );

  // A result must never be shown beside a different pair of files.
  const startOver = () => {
    current.current += 1;
    setWorking(false);
    setProblem(null);
    setDownloads([]);
  };

  const make = async () => {
    if (!photo || !cutout) return;
    startOver();
    const request = current.current;
    setWorking(true);
    const result = await makeHeroImage(photo.file, cutout);
    if (request !== current.current) return;
    setWorking(false);
    if (result.ok === false) setProblem(result.problem);
    else {
      setDownloads(
        result.files.map(({ size, file }) => ({
          size,
          name: file.name,
          url: URL.createObjectURL(file),
        })),
      );
    }
  };

  const master = downloads.at(0);
  const missing = photo
    ? cutout
      ? null
      : "the cut-out of this photo"
    : cutout
      ? "the original photo"
      : "the original photo and its cut-out";
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Hero image</h1>
        <p className="text-sm text-muted-foreground">
          Your product pixels on the studio background. No AI, and nothing is uploaded.
        </p>
        <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">
          Trial: the shadow is estimated and the standard's acceptance checks have not been run. Do
          not publish these images yet.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="hero-photo">1. Original photo</Label>
        <Input
          id="hero-photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            startOver();
            setPhoto(file ? { file, url: URL.createObjectURL(file) } : null);
          }}
        />
        <p className="text-xs text-muted-foreground">
          The camera file itself, with the product at least 2,460 pixels across.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="hero-cutout">2. Cut-out of the same photo</Label>
        <Input
          id="hero-cutout"
          type="file"
          accept="image/png,image/webp"
          onChange={(event) => {
            startOver();
            setCutout(event.target.files?.[0] ?? null);
          }}
        />
        <p className="text-xs text-muted-foreground">
          A PNG with the background removed, at the same pixel size. Only its outline is used.
        </p>
      </div>
      <Button type="button" disabled={!photo || !cutout || working} onClick={() => void make()}>
        {working && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {working ? "Making… this can take a minute" : "Make hero image"}
      </Button>
      {missing && (
        <p role="status" className="text-sm text-muted-foreground">
          {`To start, choose ${missing}.`}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {photo && master && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <figure>
              <img
                src={encodeURI(photo.url)}
                alt="Original"
                className="w-full rounded-md object-contain"
              />
              <figcaption>Original</figcaption>
            </figure>
            <figure>
              <img src={master.url} alt="Hero" className="w-full rounded-md object-contain" />
              <figcaption>Hero image. Check the outline and the shadow at full size.</figcaption>
            </figure>
          </div>
          <div className="flex flex-wrap gap-2">
            {downloads.map(({ size, name, url }) => (
              <Button key={size} variant="outline" size="sm" asChild>
                <a href={url} download={name}>
                  Download {size} px
                </a>
              </Button>
            ))}
          </div>
        </div>
      )}
      <Link to="/media" className="text-sm underline">
        Back to Media Library
      </Link>
    </div>
  );
}
