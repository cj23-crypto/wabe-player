// Lectura ligera de etiquetas (MP3/ID3v2, FLAC, M4A/MP4) sin dependencias.
const fs = require("fs");
const path = require("path");

const MAX = 12 * 1024 * 1024; // tope de lectura por bloque de etiquetas

function read(fd, pos, len) {
  const b = Buffer.alloc(Math.max(0, Math.min(len, MAX)));
  const n = fs.readSync(fd, b, 0, b.length, pos);
  return b.subarray(0, n);
}
const picture = (mime, data) =>
  data.length ? `data:${mime || "image/jpeg"};base64,${data.toString("base64")}` : null;
const syncsafe = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];

// Fin de una cadena terminada en nulo (1 byte, o 2 en UTF-16)
function nul(b, start, wide) {
  for (let i = start; i < b.length; i += wide ? 2 : 1)
    if (b[i] === 0 && (!wide || b[i + 1] === 0)) return i;
  return b.length;
}
function text(b) {
  const enc = b[0];
  let d = b.subarray(1), s;
  if (enc === 1 || enc === 2) {
    let be = enc === 2;
    if (d[0] === 0xfe && d[1] === 0xff) { be = true; d = d.subarray(2); }
    else if (d[0] === 0xff && d[1] === 0xfe) { d = d.subarray(2); }
    d = Buffer.from(d.subarray(0, d.length - (d.length % 2)));
    if (be) d.swap16();
    s = d.toString("utf16le");
  } else s = d.toString(enc === 3 ? "utf8" : "latin1");
  return s.split("\0")[0].trim();
}

function id3(fd, head) {
  const ver = head[3];
  if (ver !== 3 && ver !== 4) return {};
  const tag = read(fd, 10, syncsafe(head, 6));
  const out = {};
  let o = head[5] & 0x40 ? (ver === 4 ? syncsafe(tag, 0) : tag.readUInt32BE(0) + 4) : 0;
  while (o + 10 <= tag.length && tag[o]) {
    const id = tag.toString("latin1", o, o + 4);
    const size = ver === 4 ? syncsafe(tag, o + 4) : tag.readUInt32BE(o + 4);
    const body = tag.subarray(o + 10, o + 10 + size);
    o += 10 + size;
    if (!size) continue;
    if (id === "TIT2") out.title = text(body);
    else if (id === "TPE1") out.artist = text(body);
    else if (id === "TALB") out.album = text(body);
    else if (id === "APIC") {
      const wide = body[0] === 1 || body[0] === 2;
      const mimeEnd = nul(body, 1, false);
      const descEnd = nul(body, mimeEnd + 2, wide);
      out.cover = picture(body.toString("latin1", 1, mimeEnd), body.subarray(descEnd + (wide ? 2 : 1)));
    }
  }
  return out;
}

function flac(fd) {
  const out = {};
  let pos = 4, last = false;
  while (!last) {
    const h = read(fd, pos, 4);
    if (h.length < 4) break;
    last = !!(h[0] & 0x80);
    const type = h[0] & 0x7f, len = h.readUIntBE(1, 3);
    if (type === 4) {
      const b = read(fd, pos + 4, len);
      let o = 4 + b.readUInt32LE(0);
      const count = b.readUInt32LE(o); o += 4;
      for (let i = 0; i < count && o + 4 <= b.length; i++) {
        const l = b.readUInt32LE(o); o += 4;
        const [k, ...v] = b.toString("utf8", o, o + l).split("="); o += l;
        const key = k.toLowerCase();
        if (["title", "artist", "album"].includes(key)) out[key] = v.join("=");
      }
    } else if (type === 6) {
      const b = read(fd, pos + 4, len);
      let o = 4;
      const ml = b.readUInt32BE(o); o += 4;
      const mime = b.toString("latin1", o, o + ml); o += ml;
      o += 4 + b.readUInt32BE(o) + 16;
      const dl = b.readUInt32BE(o); o += 4;
      out.cover = picture(mime, b.subarray(o, o + dl));
    }
    pos += 4 + len;
  }
  return out;
}

function mp4(fd, size) {
  const out = {};
  const keys = { "\u00a9nam": "title", "\u00a9ART": "artist", "\u00a9alb": "album", covr: "cover" };
  const walk = (start, end) => {
    let pos = start;
    while (pos + 8 <= end) {
      const h = read(fd, pos, 16);
      let len = h.readUInt32BE(0), hl = 8;
      const type = h.toString("latin1", 4, 8);
      if (len === 1) { len = Number(h.readBigUInt64BE(8)); hl = 16; }
      else if (len === 0) len = end - pos;
      if (len < hl) break;
      if (["moov", "udta", "ilst"].includes(type)) walk(pos + hl, pos + len);
      else if (type === "meta") walk(pos + hl + 4, pos + len);
      else if (keys[type]) {
        const d = read(fd, pos + hl, len - hl);
        if (d.length > 16 && d.toString("latin1", 4, 8) === "data") {
          const val = d.subarray(16, d.readUInt32BE(0));
          out[keys[type]] = type === "covr"
            ? picture(d.readUInt32BE(8) === 14 ? "image/png" : "image/jpeg", val)
            : val.toString("utf8");
        }
      }
      pos += len;
    }
  };
  walk(0, size);
  return out;
}

function folderCover(file) {
  const dir = path.dirname(file);
  for (const name of ["cover.jpg", "folder.jpg", "cover.png", "folder.png"]) {
    try {
      const p = path.join(dir, name);
      if (fs.statSync(p).size <= MAX)
        return picture(name.endsWith("png") ? "image/png" : "image/jpeg", fs.readFileSync(p));
    } catch {}
  }
  return null;
}

// "Canción.jpg" junto a "Canción.mp4"
function ownCover(file) {
  const base = file.slice(0, file.length - path.extname(file).length);
  for (const ext of [".jpg", ".jpeg", ".png"]) {
    try {
      if (fs.statSync(base + ext).size <= MAX)
        return picture(ext === ".png" ? "image/png" : "image/jpeg", fs.readFileSync(base + ext));
    } catch {}
  }
  return null;
}

function readMetadata(file) {
  let out = {}, fd;
  try {
    fd = fs.openSync(file, "r");
    const head = read(fd, 0, 12);
    if (head.toString("latin1", 0, 3) === "ID3") out = id3(fd, head);
    else if (head.toString("latin1", 0, 4) === "fLaC") out = flac(fd);
    else if (head.toString("latin1", 4, 8) === "ftyp") out = mp4(fd, fs.fstatSync(fd).size);
  } catch { /* etiquetas dañadas: se usa el nombre del archivo */ }
  finally { if (fd !== undefined) fs.closeSync(fd); }
  out.cover = ownCover(file) || out.cover || folderCover(file);
  return out;
}

module.exports = { readMetadata };
