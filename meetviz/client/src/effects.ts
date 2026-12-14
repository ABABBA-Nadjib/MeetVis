import { FilesetResolver, ImageSegmenter, FaceLandmarker } from "@mediapipe/tasks-vision";

export interface EffectOptions { bg: "none" | "blur" | "color" | "image"; color: string; image: string; eye: boolean }

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const SEG = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const FACE = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
// Eye-opening contours (MediaPipe Face Mesh indices) and iris rings (refined landmarks 468-477)
const EYES = [
  { ring: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], iris: 468, r4: [469, 470, 471, 472] },
  { ring: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], iris: 473, r4: [474, 475, 476, 477] },
];

type Models = { seg: ImageSegmenter; face: FaceLandmarker };
let modelsP: Promise<Models> | null = null;
function loadModels(): Promise<Models> {
  if (!modelsP) {
    modelsP = (async () => {
      const fs = await FilesetResolver.forVisionTasks(WASM);
      const make = async (delegate: "GPU" | "CPU"): Promise<Models> => ({
        seg: await ImageSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: SEG, delegate }, runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false }),
        face: await FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: FACE, delegate }, runningMode: "VIDEO", numFaces: 1 }),
      });
      try { return await make("GPU"); } catch { return await make("CPU"); }
    })().catch((e) => { modelsP = null; throw e; });
  }
  return modelsP;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mk = () => document.createElement("canvas");

/** LiveKit track processor: camera -> canvas (background removal + eye contact) -> published track. */
export class Effects {
  name = "meetviz-effects";
  options: EffectOptions = { bg: "none", color: "#1e3a8a", image: "", eye: false };
  processedTrack?: MediaStreamTrack;
  private video = document.createElement("video");
  private out = mk(); private person = mk(); private maskC = mk(); private tmp = mk(); private patch = mk();
  private running = false; private models?: Models; private last = 0; private n = 0; private face: any;
  private bgImg?: HTMLImageElement; private bgSrc = ""; private inv = false; private hasMask = false; private lastStatus = "";

  constructor(private status: (s: string) => void) { this.video.muted = true; this.video.playsInline = true; }

  async init(opts: any) { await this.start(opts.track); }
  async restart(opts: any) { this.stop(); await this.start(opts.track); }
  async destroy() { this.stop(); }

  private async start(track: MediaStreamTrack) {
    this.video.srcObject = new MediaStream([track]);
    await this.video.play();
    const s = track.getSettings();
    const w = this.video.videoWidth || s.width || 640, h = this.video.videoHeight || s.height || 480;
    for (const c of [this.out, this.person, this.tmp]) { c.width = w; c.height = h; }
    this.processedTrack = this.out.captureStream(30).getVideoTracks()[0];
    this.running = true; this.hasMask = false;
    this.setStatus("Loading AI models…");
    loadModels().then((m) => { this.models = m; this.setStatus("Active"); })
      .catch(() => this.setStatus("Models failed to load. Internet access is required."));
    this.loop();
  }
  private stop() { this.running = false; this.processedTrack?.stop(); this.video.srcObject = null; }
  private setStatus(s: string) { if (s !== this.lastStatus) { this.lastStatus = s; this.status(s); } }

  private loop = () => {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const now = performance.now();
    if (now - this.last < 40 || this.video.readyState < 2) return; // ~24 fps cap
    this.last = now;
    try { this.render(now); } catch { /* keep stream alive */ }
  };

  private render(now: number) {
    const { video: v, out, person } = this;
    const w = out.width, h = out.height, o = this.options, m = this.models;
    const ctx = out.getContext("2d")!, pc = person.getContext("2d")!;
    pc.clearRect(0, 0, w, h); pc.drawImage(v, 0, 0, w, h);

    if (m && o.eye) {
      if (this.n++ % 2 === 0) this.face = m.face.detectForVideo(v, now);
      const ok = this.fixEyes(pc, w, h);
      this.setStatus(ok ? "Active · face detected" : "Active · no face found");
    }
    if (m && o.bg !== "none") {
      m.seg.segmentForVideo(v, now, (res) => {
        const mask = res.confidenceMasks?.[0]; if (!mask) return;
        this.paintMask(mask.getAsFloat32Array(), mask.width, mask.height);
      });
    }
    if (o.bg === "none" || !this.hasMask) { ctx.drawImage(person, 0, 0); return; }

    this.paintBackground(ctx, w, h);
    const tc = this.tmp.getContext("2d")!;
    tc.globalCompositeOperation = "source-over"; tc.clearRect(0, 0, w, h);
    tc.drawImage(person, 0, 0);
    tc.globalCompositeOperation = "destination-in"; tc.drawImage(this.maskC, 0, 0, w, h);
    tc.globalCompositeOperation = "source-over";
    ctx.drawImage(this.tmp, 0, 0);
  }

  private paintMask(d: Float32Array, mw: number, mh: number) {
    const at = (x: number, y: number) => d[Math.floor(y * (mh - 1)) * mw + Math.floor(x * (mw - 1))];
    // The person is normally near the centre; use that to detect mask polarity (person vs background).
    const c = (at(.5, .5) + at(.5, .62) + at(.42, .55) + at(.58, .55)) / 4;
    const e = (at(.04, .04) + at(.96, .04) + at(.04, .96) + at(.96, .96)) / 4;
    if (Math.abs(c - e) > 0.3) this.inv = c < e;
    const mc = this.maskC; if (mc.width !== mw || mc.height !== mh) { mc.width = mw; mc.height = mh; }
    const mctx = mc.getContext("2d")!, img = mctx.createImageData(mw, mh);
    for (let i = 0; i < d.length; i++) {
      const p = this.inv ? 1 - d[i] : d[i];
      img.data[i * 4 + 3] = clamp((p - 0.3) / 0.4, 0, 1) * 255; // soft threshold for clean edges
    }
    mctx.putImageData(img, 0, 0); this.hasMask = true;
  }

  private paintBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const o = this.options;
    ctx.globalCompositeOperation = "source-over";
    if (o.bg === "blur") { ctx.filter = "blur(14px)"; ctx.drawImage(this.video, -20, -20, w + 40, h + 40); ctx.filter = "none"; return; }
    if (o.bg === "image" && o.image) {
      if (this.bgSrc !== o.image) { this.bgSrc = o.image; this.bgImg = new Image(); this.bgImg.src = o.image; }
      const im = this.bgImg;
      if (im && im.complete && im.naturalWidth) {
        const s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
        const iw = im.naturalWidth * s, ih = im.naturalHeight * s;
        ctx.drawImage(im, (w - iw) / 2, (h - ih) / 2, iw, ih); return;
      }
    }
    ctx.fillStyle = o.bg === "color" ? o.color : "#0f172a"; ctx.fillRect(0, 0, w, h);
  }

  /** Estimates gaze from iris position inside the eye opening and moves the iris toward the eye centre. */
  private fixEyes(pc: CanvasRenderingContext2D, w: number, h: number): boolean {
    const lm = this.face?.faceLandmarks?.[0];
    if (!lm || lm.length < 478) return false;
    const P = (i: number) => ({ x: lm[i].x * w, y: lm[i].y * h });
    for (const eye of EYES) {
      const poly = eye.ring.map(P), xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const ew = maxX - minX, eh = maxY - minY;
      if (ew < 12 || eh < 3) continue; // eye too small or closed (blink)
      const ic = P(eye.iris);
      const r = eye.r4.reduce((s, i) => s + Math.hypot(P(i).x - ic.x, P(i).y - ic.y), 0) / 4;
      let dx = (minX + maxX) / 2 - ic.x, dy = (minY + maxY) / 2 - ic.y;
      if (Math.hypot(dx, dy) < r * 0.3) continue; // already looking near the camera
      dx = clamp(dx * 0.85, -ew * 0.2, ew * 0.2); dy = clamp(dy * 0.6, -eh * 0.2, eh * 0.2);

      // sclera colour = mean of the brightest quarter of pixels inside the eye box
      const img = pc.getImageData(Math.floor(minX), Math.floor(minY), Math.ceil(ew), Math.ceil(eh)).data;
      const lum: number[] = []; for (let i = 0; i < img.length; i += 4) lum.push(img[i] * .3 + img[i + 1] * .59 + img[i + 2] * .11);
      const thr = [...lum].sort((a, b) => a - b)[Math.floor(lum.length * 0.75)];
      let R = 0, G = 0, B = 0, k = 0;
      for (let i = 0; i < lum.length; i++) if (lum[i] >= thr) { R += img[i * 4]; G += img[i * 4 + 1]; B += img[i * 4 + 2]; k++; }
      if (!k) continue;

      // 1) copy a soft-edged iris disc
      const size = Math.ceil(r * 2.8), pt = this.patch; pt.width = pt.height = size;
      const px = pt.getContext("2d")!; px.clearRect(0, 0, size, size);
      px.globalCompositeOperation = "source-over";
      px.drawImage(this.person, ic.x - size / 2, ic.y - size / 2, size, size, 0, 0, size, size);
      const g = px.createRadialGradient(size / 2, size / 2, r * 0.8, size / 2, size / 2, size / 2);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      px.globalCompositeOperation = "destination-in"; px.fillStyle = g; px.fillRect(0, 0, size, size);

      // 2) inside the eye opening only: paint sclera over the old iris, then draw the iris at its corrected position
      pc.save(); pc.beginPath(); poly.forEach((p, i) => (i ? pc.lineTo(p.x, p.y) : pc.moveTo(p.x, p.y))); pc.closePath(); pc.clip();
      pc.fillStyle = "rgb(" + Math.round(R / k) + "," + Math.round(G / k) + "," + Math.round(B / k) + ")";
      pc.beginPath(); pc.arc(ic.x, ic.y, r * 1.12, 0, Math.PI * 2); pc.fill();
      pc.drawImage(pt, ic.x + dx - size / 2, ic.y + dy - size / 2);
      pc.restore();
    }
    return true;
  }
}
