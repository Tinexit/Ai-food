// Each row represents a row of square pixels. Reuse the sprites at integer scales.
const ink: Record<string, string> = {
  x: "#193f32",
  g: "#70b944",
  l: "#b8e968",
  d: "#358259",
  w: "#fffdf5",
  s: "#fed7a0",
  o: "#f9913e",
  r: "#e95a55",
  b: "#9f3940",
  p: "#ff9890",
  m: "#8d633d",
  t: "#5ab9dc",
  a: "#aff1ff",
  u: "#7c70ac",
  y: "#ffce50",
};
const sprites = {
  nori: [
    "        xxx     ",
    "   xxx xllgx    ",
    "  xllgxlgdx     ",
    "   xggxdxx      ",
    "    xxxxxxx     ",
    "  xxlggggggxx   ",
    " xlglwwwwwwlgx  ",
    " xlgwwwwwwwwgx  ",
    "xlgwwxwwwwxwwdx ",
    "xggwwxwwwwxwwdx ",
    "xggppwwxxwwppdx ",
    " xgdwwwwwwwwdx  ",
    "  xxgdddddgxx   ",
    "   xxxxxxxx     ",
    "   xdx  xdx     ",
    "    x    x      ",
  ],
  apple: [
    "         xx     ",
    "    xxx xmx     ",
    "   xllgxmx      ",
    "    xxgxx       ",
    "   xxxxx xxx    ",
    "  xrrrrxxrrrxx  ",
    " xrpwrrrrrrrrx  ",
    " xrwrrrrrrrrrbx ",
    " xrrrrrrrrrrrbx ",
    " xrrrrrrrrrrrbx ",
    " xrrrrrrrrrrbbx ",
    "  xrrrrrrrrbbx  ",
    "  xbrrrrrrrbbx  ",
    "   xbbbrbbbbx   ",
    "    xxx xxx     ",
  ],
  bowl: [
    "       xxx  xx  ",
    "   xx xwwxxxggx ",
    "  xggxwwwwwxlgx ",
    " xglxwwyywwwxdx ",
    "  xxxwwyywwwxxx ",
    " xrrrxwwwwwxggx ",
    "xorrroxwwwxgllgx",
    "xxxxxxxxxxxxxxxx",
    "xwwwwwwwwwwwwwwx",
    " xssssssssssssx ",
    " xwggggggggggsx ",
    "  xwsssssssssx  ",
    "   xxwwssssxx   ",
    "     xxxxxx     ",
  ],
  book: [
    "    xxxxxxxxxx  ",
    "   xwwwwwwwwwx  ",
    "  xxxxxxxxxxxx  ",
    " xgoooooooooxx  ",
    " xgoowwwwwooxx  ",
    " xgoowwwwwooxx  ",
    " xgoooooooooxx  ",
    " xgoooooooooxx  ",
    " xgoooooooooxx  ",
    " xgoooooooooxx  ",
    " xgoyyyyyyyoxx  ",
    " xxxxxxxxxxxwx  ",
    " xwwwwwwwwwwxx  ",
    "  xxxxxxxxxxx   ",
  ],
  water: [
    "  xxxxxxxxxxxx  ",
    "  xwwwwwwwwwwx  ",
    "  xwawwwwwwwwx  ",
    "  xwawwwwaatwx  ",
    "  xwattaaaatwx  ",
    "  xwattwwtatwx  ",
    "   xwtaaaatwx   ",
    "   xwaaaaatwx   ",
    "   xwaaaattwx   ",
    "   xwatatttwx   ",
    "   xwttttttwx   ",
    "    xwwwwwwx    ",
    "    xxxxxxxx    ",
  ],
  heart: [
    " xx  xx ",
    "xrrxxrrx",
    "xrprrrrx",
    "xrrrrrrx",
    " xrrrrx ",
    "  xrrx  ",
    "   xx   ",
  ],
  carrot: [
    "          xx  x ",
    "          xgxxgx",
    "          xgggx ",
    "       xxxgggxxx",
    "      xooyxgxggx",
    "     xoyoooxxxx ",
    "    xoyooyoox   ",
    "    xooyooox    ",
    "   xoyoooox     ",
    "  xoyoooxx      ",
    "  xoooox        ",
    " xoooxx         ",
    " xxxx           ",
  ],
};
export function Pixel({
  name = "nori",
  size = 48,
}: {
  name?: keyof typeof sprites;
  size?: number;
}) {
  const rows = sprites[name],
    paths: Record<string, string> = {};
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (ink[c]) paths[c] = (paths[c] || "") + "M" + x + " " + y + "h1v1h-1Z";
    }),
  );
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={"0 0 " + rows[0].length + " " + rows.length}
      shapeRendering="crispEdges"
    >
      {Object.entries(paths).map(([key, d]) => (
        <path key={key} fill={ink[key]} d={d} />
      ))}
    </svg>
  );
}
