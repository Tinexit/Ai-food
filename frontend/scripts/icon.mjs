import sharp from 'sharp'
import {readFileSync} from 'node:fs'
const body=readFileSync('src/components/Pixel.tsx','utf8')
const rows=[...body.split('nori:')[1].split(']')[0].matchAll(/['"]([xgldwps ]+)['"]/g)].map(m=>m[1])
const colors={x:'#193f32',g:'#70b944',l:'#b8e968',d:'#358259',w:'#fffdf5',p:'#ff9890'}
if(rows.length!==16) throw Error('Sprite format changed')
for(const n of [192,512]){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="'+n+'" height="'+n+'" shape-rendering="crispEdges"><rect width="20" height="20" fill="#fff7e6"/>'+rows.map((row,y)=>[...row].map((c,x)=>c===' '?'':'<rect x="'+(x+2)+'" y="'+(y+2)+'" width="1" height="1" fill="'+colors[c]+'"/>').join('')).join('')+'</svg>'
 await sharp(Buffer.from(svg)).png().toFile('public/nori-'+n+'.png')
}
