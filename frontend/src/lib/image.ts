export async function prepare(blob: Blob, angle = 0, crop = 0, x = 50, y = 50) {
  if (!blob.size || blob.size > 12 * 1024 * 1024)
    throw Error("Choose a photo under 12 MB.");
  let source = blob;
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (
    String.fromCharCode(...head.slice(4, 8)) === "ftyp" &&
    /hei|mif/i.test(String.fromCharCode(...head.slice(8)))
  ) {
    const { heicTo } = await import("heic-to/csp");
    source = await heicTo({ blob, type: "image/jpeg", quality: 0.92 });
  }
  const img = await createImageBitmap(source, {
    imageOrientation: "from-image",
  });
  try {
    if (img.width * img.height > 50000000)
      throw Error("Choose a smaller photo.");
    const canvas = document.createElement("canvas");
    const w = img.width * (1 - crop / 100),
      h = img.height * (1 - crop / 100);
    const scale = Math.min(1, 1600 / Math.max(w, h)),
      dw = Math.round(w * scale),
      dh = Math.round(h * scale);
    const flip = angle % 180 !== 0;
    canvas.width = flip ? dh : dw;
    canvas.height = flip ? dw : dh;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.drawImage(
      img,
      ((img.width - w) * x) / 100,
      ((img.height - h) * y) / 100,
      w,
      h,
      -dw / 2,
      -dh / 2,
      dw,
      dh,
    );
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    img.close();
  }
}
export async function jpeg(data: string) {
  if (!data.startsWith("data:image/jpeg;base64,")) throw Error("Invalid photo");
  const bytes = Uint8Array.from(
    atob(data.slice(data.indexOf(",") + 1)),
    (char) => char.charCodeAt(0),
  );
  return new Blob([bytes], { type: "image/jpeg" });
}
