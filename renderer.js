// 1080x1920 60fps Single-Language (PT or EN) HTML5 Canvas Renderer
// Fixed preset: spacious top margin for Instagram title, falling list, yellow accent, final zoom on totals
import { formatDuration } from "./csv-parser.js?v=4";

const MONTHS_PT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ACCENT_YELLOW = "#FFE046";

const LABELS = {
  pt: {
    cols: ["DATA", "DISTÂNCIA", "TEMPO"],
    totals: ["Treinos", "Distância", "Tempo"],
    emptyHint: "Importe um arquivo CSV para visualizar",
    decimal: ",",
    months: MONTHS_PT,
  },
  en: {
    cols: ["DATE", "DISTANCE", "TIME"],
    totals: ["Runs", "Distance", "Time"],
    emptyHint: "Select a CSV file to preview",
    decimal: ".",
    months: MONTHS_EN,
  },
};

function smoothstep5(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export class WorkoutVideoRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });

    // Generous top margin (0 .. 430px clear) so creators can place native Instagram/TikTok titles at the top
    this.vpTop = 480;
    this.vpBottom = 1190;
    this.vpHeight = this.vpBottom - this.vpTop; // 710px
    this.vpCanvas = document.createElement("canvas");
    this.vpCanvas.width = 1080;
    this.vpCanvas.height = this.vpHeight;
    this.vpCtx = this.vpCanvas.getContext("2d");

    this.runs = [];
    this.cumKm = [0];
    this.cumSec = [0];
  }

  setRuns(runs) {
    this.runs = runs || [];
    this.cumKm = [0];
    this.cumSec = [0];
    for (const r of this.runs) {
      this.cumKm.push(this.cumKm[this.cumKm.length - 1] + r.dist);
      this.cumSec.push(this.cumSec[this.cumSec.length - 1] + r.sec);
    }
  }

  getTotalDuration(config) {
    const scrollDur = Number(config.scrollDuration) || 20;
    const introPad = 0.45;
    const zoomHold = 5.0;
    return introPad + scrollDur + zoomHold;
  }

  renderFrame(t, config, bgVideoEl = null, isPreviewEmpty = false) {
    const ctx = this.ctx;
    const W = 1080;
    const H = 1920;
    const nRuns = this.runs.length;
    const langKey = config.lang === "en" ? "en" : "pt";
    const L = LABELS[langKey];

    const scrollDur = Number(config.scrollDuration) || 20;
    const tScrollStart = 0.45;
    const tScrollEnd = tScrollStart + scrollDur;
    const tZoomStart = tScrollEnd;
    const tZoomEnd = tZoomStart + 1.45;

    const introOp = t < 0.45 ? Math.min(1, t / 0.45) : 1;
    const z = smoothstep5((t - tZoomStart) / (tZoomEnd - tZoomStart));
    const upperOp = introOp * (1 - smoothstep5((t - (tZoomStart - 0.2)) / 0.6));
    const listOp = introOp * (1 - smoothstep5((t - (tZoomStart - 0.3)) / 0.55));

    const useShadow = config.bgMode === "video";

    // 1. Background
    if (config.bgMode === "green") {
      ctx.fillStyle = "#00B140";
      ctx.fillRect(0, 0, W, H);
    } else if (config.bgMode === "video" && bgVideoEl && bgVideoEl.readyState >= 2 && bgVideoEl.videoWidth > 0) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, W, H);
      const vw = bgVideoEl.videoWidth;
      const vh = bgVideoEl.videoHeight;
      const scale = Math.max(W / vw, H / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(bgVideoEl, (W - dw) / 2, (H - dh) / 2, dw, dh);

      const dimBase = (Number(config.videoDim) || 28) / 100;
      const extraFocus = z * 0.16;
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.82, dimBase + extraFocus)})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, W, H);
    }

    if (nRuns === 0 && isPreviewEmpty) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `400 32px "Roboto", "Segoe UI", sans-serif`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.fillText(L.emptyHint, 540, 960);
      ctx.restore();
      return;
    }

    const applyShadow = (blur = 12, offsetY = 3, alpha = 0.78) => {
      if (useShadow) {
        ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
        ctx.shadowBlur = blur;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = offsetY;
      } else {
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
    };

    // 2. Column Headers (positioned at y=435 leaving top ~405px free for Instagram title)
    if (upperOp > 0.004) {
      ctx.save();
      ctx.globalAlpha = upperOp;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      applyShadow(12, 3, 0.8);

      const xs = [215, 540, 865];
      ctx.font = `700 24px "Roboto", "Segoe UI", sans-serif`;
      ctx.fillStyle = ACCENT_YELLOW;
      for (let i = 0; i < 3; i++) {
        ctx.fillText(L.cols[i], xs[i], 435);
      }

      applyShadow(0, 0, 0);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(105, 468);
      ctx.lineTo(975, 468);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Falling Workout Rows
    const rowH = 100;
    let uSum = 0;

    if (nRuns > 0) {
      let uRaw = 0;
      if (t <= tScrollStart) uRaw = 0;
      else if (t >= tScrollEnd) uRaw = 1;
      else {
        const u = (t - tScrollStart) / scrollDur;
        uRaw = 0.88 * u + 0.12 * (u * u * (3 - 2 * u));
      }

      const vpH = this.vpHeight;
      const yAbsorbLocal = vpH - 65;
      const headStart = 36;
      const headEnd = yAbsorbLocal + (nRuns - 0.5) * rowH;
      const headLocalY = headStart + uRaw * (headEnd - headStart);

      uSum = Math.max(0, Math.min(nRuns, (headLocalY - (yAbsorbLocal - 0.5 * rowH)) / rowH));

      if (listOp > 0.004 && t >= 0.15) {
        this._drawViewportRows(headLocalY, rowH, L.months, L.decimal, useShadow);
        ctx.save();
        ctx.globalAlpha = listOp;
        ctx.drawImage(this.vpCanvas, 0, this.vpTop);
        ctx.restore();
      }
    }

    // 4. Totals Counter + Final Centered Zoom (always active)
    const runsDone = Math.min(nRuns, Math.floor(uSum + 1e-6));
    const frac = Math.max(0, uSum - runsDone);
    const curKm =
      nRuns === 0
        ? 0
        : runsDone >= nRuns
          ? this.cumKm[nRuns]
          : this.cumKm[runsDone] + frac * this.runs[runsDone].dist;
    const curSec =
      nRuns === 0
        ? 0
        : runsDone >= nRuns
          ? this.cumSec[nRuns]
          : this.cumSec[runsDone] + frac * this.runs[runsDone].sec;

    const progress01 = nRuns > 0 ? Math.min(1, uSum / nRuns) : 0;
    const scaleBase = 0.68 + 0.36 * z;
    const centerY = 1365 + (980 - 1365) * z;

    ctx.save();
    ctx.globalAlpha = introOp;
    ctx.translate(540, centerY);
    ctx.scale(scaleBase, scaleBase);
    ctx.translate(-540, -150);

    // Progress bar
    applyShadow(0, 0, 0);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.26)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(88, 24);
    ctx.lineTo(992, 24);
    ctx.stroke();

    if (progress01 > 0.002) {
      ctx.strokeStyle = ACCENT_YELLOW;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(88, 24);
      ctx.lineTo(88 + (992 - 88) * progress01, 24);
      ctx.stroke();
    }

    applyShadow(14, 4, 0.85);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const kmFormatted = curKm.toFixed(1).replace(".", L.decimal) + " km";
    const timeFormatted = formatDuration(curSec, true);

    const totalsCols = [
      { x: 152, label: L.totals[0], val: String(runsDone) },
      { x: 472, label: L.totals[1], val: kmFormatted },
      { x: 855, label: L.totals[2], val: timeFormatted },
    ];

    for (const col of totalsCols) {
      ctx.font = `600 32px "Roboto", "Segoe UI", sans-serif`;
      ctx.fillStyle = ACCENT_YELLOW;
      ctx.fillText(col.label, col.x, 90);

      ctx.font = `italic 900 72px "Roboto", "Segoe UI", sans-serif`;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(col.val, col.x, 182);
    }

    applyShadow(0, 0, 0);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.30)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(88, 264);
    ctx.lineTo(992, 264);
    ctx.stroke();

    ctx.restore();
  }

  _drawViewportRows(headLocalY, rowH, monthNames, decimalSep, useShadow) {
    const vctx = this.vpCtx;
    const vpH = this.vpHeight;
    vctx.clearRect(0, 0, 1080, vpH);

    const iStart = Math.max(0, Math.floor((headLocalY - (vpH + rowH)) / rowH));
    const iEnd = Math.min(this.runs.length - 1, Math.ceil((headLocalY + rowH) / rowH));

    vctx.save();
    vctx.textAlign = "center";
    vctx.textBaseline = "middle";

    for (let i = iStart; i <= iEnd; i++) {
      const yc = headLocalY - i * rowH;
      const run = this.runs[i];
      const d = run.dt;
      const dateTxt = `${monthNames[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")}`;
      const distTxt = run.dist.toFixed(2).replace(".", decimalSep) + " km";
      const timeTxt = formatDuration(run.sec, false);

      if (useShadow) {
        vctx.shadowColor = "rgba(0, 0, 0, 0.78)";
        vctx.shadowBlur = 10;
        vctx.shadowOffsetY = 3;
      } else {
        vctx.shadowColor = "transparent";
        vctx.shadowBlur = 0;
        vctx.shadowOffsetY = 0;
      }

      vctx.font = `700 42px "Roboto", "Segoe UI", sans-serif`;
      vctx.fillStyle = "rgba(240, 248, 255, 0.96)";
      vctx.fillText(dateTxt, 215, yc);

      vctx.font = `italic 700 46px "Roboto", "Segoe UI", sans-serif`;
      vctx.fillStyle = "#FFFFFF";
      vctx.fillText(distTxt, 540, yc);

      vctx.font = `italic 700 44px "Roboto", "Segoe UI", sans-serif`;
      vctx.fillStyle = "rgba(255, 255, 255, 0.98)";
      vctx.fillText(timeTxt, 865, yc);

      vctx.shadowColor = "transparent";
      vctx.shadowBlur = 0;
      vctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      vctx.lineWidth = 2;
      vctx.beginPath();
      vctx.moveTo(125, yc + rowH / 2 - 2);
      vctx.lineTo(955, yc + rowH / 2 - 2);
      vctx.stroke();
    }
    vctx.restore();

    // Soft top & bottom fade feathering mask
    vctx.save();
    vctx.globalCompositeOperation = "destination-in";
    const grad = vctx.createLinearGradient(0, 0, 0, vpH);
    grad.addColorStop(0.0, "rgba(0, 0, 0, 0)");
    grad.addColorStop(85 / vpH, "rgba(0, 0, 0, 1)");
    grad.addColorStop((vpH - 105) / vpH, "rgba(0, 0, 0, 1)");
    grad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    vctx.fillStyle = grad;
    vctx.fillRect(0, 0, 1080, vpH);
    vctx.restore();
  }
}
