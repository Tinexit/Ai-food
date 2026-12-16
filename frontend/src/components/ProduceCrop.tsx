"use client";
import { useState } from "react";
import Image from "next/image";
import { plate, type Food } from "@/lib/nutrition";
import { jpeg } from "@/lib/image";
import { useStore } from "./Workspace";

export function ProduceCrop({
  food,
  change,
}: {
  food: Food;
  change: (f: Food) => void;
}) {
  const {
    draft: { photo },
    message,
  } = useStore();
  const [working, wait] = useState(false),
    [map, heat] = useState<{ src: string; method?: string }>();
  const name = food.name.toLowerCase(),
    points = food.polygon;
  if (
    !photo ||
    !points?.length ||
    !["apple", "banana", "orange"].includes(name)
  )
    return null;
  async function analyze() {
    if (
      !photo ||
      !points ||
      !confirm(
        "Is this region a single raw " +
          name +
          "? Only confirm if you can see the fruit clearly.",
      )
    )
      return;
    wait(true);
    try {
      const image = await createImageBitmap(await jpeg(photo));
      const xs = points.map((p) => p[0]),
        ys = points.map((p) => p[1]),
        x = Math.min(...xs),
        y = Math.min(...ys);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(...xs) - x;
      canvas.height = Math.max(...ys) - y;
      canvas.getContext("2d")!.drawImage(image, -x, -y);
      image.close();
      const res = await fetch(
        "/api/analyze?mode=freshness&provider=local&produce=" + name,
        {
          method: "POST",
          body: await jpeg(canvas.toDataURL("image/jpeg", 0.92)),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        message(data.message);
        return;
      }
      const result = plate.parse(data),
        item = result.items[0];
      change({
        ...food,
        freshness: item.freshness,
        freshConfidence: item.freshConfidence,
      });
      if (result.heat) heat({ src: result.heat, method: result.method });
    } catch {
      message("Could not inspect the region. Try a close-up instead.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {!food.freshness && (
        <button className="chip" disabled={working} onClick={analyze}>
          {working ? "Inspecting…" : "Inspect raw " + name}
        </button>
      )}
      {map && (
        <details>
          <summary>{map.method} · Model influence</summary>
          <Image
            unoptimized
            alt="Model influence on crop"
            width={320}
            height={320}
            src={map.src}
          />
        </details>
      )}
    </>
  );
}
