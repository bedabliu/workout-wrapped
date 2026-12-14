import { Muxer, ArrayBufferTarget } from "./vendor/mp4-muxer.mjs?v=4";
import {
  parseActivitiesFromCsvTexts,
  filterActivities,
  formatDuration,
} from "./csv-parser.js?v=4";
import { WorkoutVideoRenderer } from "./renderer.js?v=4";

const I18N = {
  en: {
    pageTitle: "Workout Video Overlay",
    appTitle: "Workout Video Overlay",
    step1Title: "CSV File",
    step1Sub: "Garmin Connect or Strava (you can select multiple files).",
    uploadBtn: "Select CSV file",
    uploadHint: "or drag and drop your files here",
    lblRuns: "Runs",
    lblDistance: "Distance",
    lblTime: "Time",
    lblPeriod: "Period",
    btnClear: "Clear",
    lblDateFrom: "Start date",
    lblDateTo: "End date",
    chkOnlyRuns: "Runs only",
    chkDedup: "Ignore duplicate workouts at the same time",
    step2Title: "Duration",
    step2Sub: "Adjust how fast the workouts fall before zooming into the totals.",
    lblScrollDur: "List duration",
    step3Title: "Background & download",
    step3Sub: "Export an MP4 ready for DaVinci Resolve or CapCut.",
    bgBlack: "Black screen",
    bgGreen: "Green screen",
    bgVideo: "With my video",
    hintBlack: "In DaVinci Resolve or CapCut, place above your video and set Composite / Blend Mode to Screen.",
    hintGreen: "Key out the green background using 3D / Delta Keyer (DaVinci) or Chroma Key (CapCut).",
    btnPickVideo: "Choose video (.mp4 / .mov)",
    noVideoSelected: "No video selected",
    lblDim: "Darken background video",
    btnDownload: "Download MP4 (1080×1920 • 60 fps)",
    previewLabel: "Preview",
    noFilterMatch: "None in range",
    filesCombined: (n) => `${n} CSV files combined`,
    errInvalidCsv: "Could not find Date, Distance, and Time columns in this CSV. Make sure it was exported from Garmin Connect or Strava.",
    errNeedCsv: "Please select a CSV file first.",
    errNoWebCodecs: "Your browser does not support WebCodecs MP4 export (please use an up-to-date Chrome or Edge).",
    errNoH264: "H.264 1080×1920 60fps encoder is unavailable in this browser.",
    statusInit: "Starting MP4 encoder...",
    statusFrame: (cur, tot) => `Rendering frame ${cur} of ${tot}...`,
    statusFinalize: "Finalizing MP4 file...",
    statusDone: "Download complete!",
    filePrefix: "workouts",
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    decimal: ".",
  },
  pt: {
    pageTitle: "Treinos em Vídeo",
    appTitle: "Treinos em Vídeo",
    step1Title: "Arquivo CSV",
    step1Sub: "Garmin Connect ou Strava (pode selecionar mais de um).",
    uploadBtn: "Selecionar arquivo CSV",
    uploadHint: "ou arraste seus arquivos aqui",
    lblRuns: "Treinos",
    lblDistance: "Distância",
    lblTime: "Tempo",
    lblPeriod: "Período",
    btnClear: "Limpar",
    lblDateFrom: "Data inicial",
    lblDateTo: "Data final",
    chkOnlyRuns: "Apenas corridas",
    chkDedup: "Ignorar treinos duplicados no mesmo horário",
    step2Title: "Duração",
    step2Sub: "Ajuste a velocidade da lista descendo antes do zoom nos totais.",
    lblScrollDur: "Duração da lista",
    step3Title: "Fundo e download",
    step3Sub: "Exporte em MP4 pronto para DaVinci Resolve ou CapCut.",
    bgBlack: "Fundo preto",
    bgGreen: "Chroma verde",
    bgVideo: "Com meu vídeo",
    hintBlack: "No DaVinci Resolve ou CapCut, coloque acima do seu vídeo e mude a mistura para Screen / Tela.",
    hintGreen: "Remova o verde usando 3D Keyer / Delta Keyer (DaVinci) ou Chroma Key (CapCut).",
    btnPickVideo: "Escolher vídeo (.mp4 / .mov)",
    noVideoSelected: "Nenhum vídeo selecionado",
    lblDim: "Escurecer vídeo de fundo",
    btnDownload: "Baixar MP4 (1080×1920 • 60 fps)",
    previewLabel: "Pré-visualização",
    noFilterMatch: "Nenhum no filtro",
    filesCombined: (n) => `${n} arquivos CSV combinados`,
    errInvalidCsv: "Não foi possível ler Data, Distância e Tempo neste CSV. Verifique se o arquivo veio do Garmin Connect ou Strava.",
    errNeedCsv: "Selecione um arquivo CSV primeiro.",
    errNoWebCodecs: "Seu navegador não suporta exportação MP4 via WebCodecs (use Chrome ou Edge atualizado).",
    errNoH264: "Codificador H.264 1080×1920 60fps indisponível neste navegador.",
    statusInit: "Iniciando codificador MP4...",
    statusFrame: (cur, tot) => `Renderizando quadro ${cur} de ${tot}...`,
    statusFinalize: "Finalizando arquivo MP4...",
    statusDone: "Download concluído!",
    filePrefix: "treinos",
    months: ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"],
    decimal: ",",
  },
};

// DOM References
const canvas = document.getElementById("previewCanvas");
const hiddenBgVideo = document.getElementById("hiddenBgVideo");
const csvFileInput = document.getElementById("csvFileInput");
const csvDropZone = document.getElementById("csvDropZone");
const datasetSummary = document.getElementById("datasetSummary");
const statRuns = document.getElementById("statRuns");
const statKm = document.getElementById("statKm");
const statTime = document.getElementById("statTime");
const statRange = document.getElementById("statRange");
const loadedFilesLabel = document.getElementById("loadedFilesLabel");
const btnClearCsv = document.getElementById("btnClearCsv");

const dateFromInput = document.getElementById("dateFrom");
const dateToInput = document.getElementById("dateTo");
const chkOnlyRuns = document.getElementById("chkOnlyRuns");
const chkDedup = document.getElementById("chkDedup");

const rangeScrollDur = document.getElementById("rangeScrollDur");
const lblScrollDurVal = document.getElementById("lblScrollDurVal");

const bgHintBlack = document.getElementById("bgHintBlack");
const bgHintGreen = document.getElementById("bgHintGreen");
const bgVideoControls = document.getElementById("bgVideoControls");
const bgVideoInput = document.getElementById("bgVideoInput");
const bgVideoName = document.getElementById("bgVideoName");
const rangeDim = document.getElementById("rangeDim");
const lblDimVal = document.getElementById("lblDimVal");

const btnExportMp4 = document.getElementById("btnExportMp4");
const exportProgressBox = document.getElementById("exportProgressBox");
const exportStatusText = document.getElementById("exportStatusText");
const exportPctText = document.getElementById("exportPctText");
const exportProgressBar = document.getElementById("exportProgressBar");

const btnPlayPause = document.getElementById("btnPlayPause");
const iconPlayPause = document.getElementById("iconPlayPause");
const btnReplay = document.getElementById("btnReplay");
const timelineScrubber = document.getElementById("timelineScrubber");
const lblTimecode = document.getElementById("lblTimecode");

// App State
const renderer = new WorkoutVideoRenderer(canvas);
let allParsedItems = [];
let uploadedFileNames = [];
let hasBgVideo = false;
let bgVideoUrl = null;
let bgVideoFileName = "";

const config = {
  lang: "en",
  scrollDuration: 20,
  bgMode: "black",
  videoDim: 28,
};

let isPlaying = false;
let isExporting = false;
let currentTime = 0;
let lastRafTs = null;

function tDict() {
  return I18N[config.lang] || I18N.en;
}

function fmtShortClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function fmtShortDate(dt) {
  const d = tDict();
  return `${String(dt.getDate()).padStart(2, "0")} ${d.months[dt.getMonth()]} ${dt.getFullYear()}`;
}

function applySiteLanguage(lang) {
  config.lang = lang === "pt" ? "pt" : "en";
  document.documentElement.lang = config.lang === "pt" ? "pt-BR" : "en";
  const d = tDict();
  document.title = d.pageTitle;

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (typeof d[key] === "string") {
      el.textContent = d[key];
    }
  });

  document.querySelectorAll("[data-site-lang]").forEach((b) => {
    b.classList.toggle("is-active", b.getAttribute("data-site-lang") === config.lang);
  });

  if (hasBgVideo && bgVideoFileName) {
    bgVideoName.textContent = bgVideoFileName;
  } else {
    bgVideoName.textContent = d.noVideoSelected;
  }

  refreshFilteredRuns();
}

// Site Language Segmented Toggle (EN | PT)
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-site-lang]");
  if (!btn) return;
  applySiteLanguage(btn.getAttribute("data-site-lang"));
});

function refreshFilteredRuns() {
  const d = tDict();
  const filtered = filterActivities(allParsedItems, {
    onlyRuns: chkOnlyRuns.checked,
    dedupSimultaneous: chkDedup.checked,
    dateFrom: dateFromInput.value,
    dateTo: dateToInput.value,
  });

  renderer.setRuns(filtered);

  if (allParsedItems.length === 0) {
    datasetSummary.hidden = true;
  } else {
    datasetSummary.hidden = false;
    const totKm = filtered.reduce((acc, r) => acc + r.dist, 0);
    const totSec = filtered.reduce((acc, r) => acc + r.sec, 0);
    statRuns.textContent = String(filtered.length);
    statKm.textContent = totKm.toFixed(1).replace(".", d.decimal) + " km";
    statTime.textContent = formatDuration(totSec, true);
    if (filtered.length > 0) {
      statRange.textContent = `${fmtShortDate(filtered[0].dt)} – ${fmtShortDate(filtered[filtered.length - 1].dt)}`;
    } else {
      statRange.textContent = d.noFilterMatch;
    }
    loadedFilesLabel.textContent =
      uploadedFileNames.length === 1 ? uploadedFileNames[0] : d.filesCombined(uploadedFileNames.length);
  }

  const totalDur = renderer.getTotalDuration(config);
  if (currentTime > totalDur) currentTime = 0;
  drawCurrentPreview();
}

async function handleCsvFiles(fileList) {
  if (!fileList || fileList.length === 0) return;
  const d = tDict();
  const files = Array.from(fileList);
  const texts = await Promise.all(files.map((f) => f.text()));
  const items = parseActivitiesFromCsvTexts(texts);
  if (items.length === 0) {
    alert(d.errInvalidCsv);
    return;
  }
  allParsedItems = items;
  uploadedFileNames = files.map((f) => f.name);
  dateFromInput.value = "";
  dateToInput.value = "";
  currentTime = 0;
  isPlaying = true;
  lastRafTs = null;
  updatePlayIcon();
  refreshFilteredRuns();
}

// File upload & Drag-and-drop
csvFileInput.addEventListener("change", (e) => {
  handleCsvFiles(e.target.files);
  csvFileInput.value = "";
});

csvDropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  csvDropZone.classList.add("is-dragover");
});

csvDropZone.addEventListener("dragleave", () => {
  csvDropZone.classList.remove("is-dragover");
});

csvDropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  csvDropZone.classList.remove("is-dragover");
  if (e.dataTransfer?.files?.length) {
    handleCsvFiles(e.dataTransfer.files);
  }
});

btnClearCsv.addEventListener("click", () => {
  allParsedItems = [];
  uploadedFileNames = [];
  dateFromInput.value = "";
  dateToInput.value = "";
  isPlaying = false;
  currentTime = 0;
  updatePlayIcon();
  refreshFilteredRuns();
});

[dateFromInput, dateToInput, chkOnlyRuns, chkDedup].forEach((el) => {
  el.addEventListener("change", refreshFilteredRuns);
});

// Duration Slider (sole Step 2 option)
rangeScrollDur.addEventListener("input", () => {
  config.scrollDuration = Number(rangeScrollDur.value);
  lblScrollDurVal.textContent = `${config.scrollDuration} s`;
  drawCurrentPreview();
});

// Background Mode
document.querySelectorAll("[data-bg]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-bg]").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    config.bgMode = btn.dataset.bg;

    bgHintBlack.hidden = config.bgMode !== "black";
    bgHintGreen.hidden = config.bgMode !== "green";
    bgVideoControls.hidden = config.bgMode !== "video";

    syncBgVideoPlayback();
    drawCurrentPreview();
  });
});

bgVideoInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (bgVideoUrl) URL.revokeObjectURL(bgVideoUrl);
  bgVideoUrl = URL.createObjectURL(file);
  hiddenBgVideo.src = bgVideoUrl;
  hiddenBgVideo.loop = true;
  hiddenBgVideo.load();
  hasBgVideo = true;
  bgVideoFileName = file.name;
  bgVideoName.textContent = file.name;
  hiddenBgVideo.onloadeddata = () => {
    syncBgVideoPlayback();
    drawCurrentPreview();
  };
});

rangeDim.addEventListener("input", () => {
  config.videoDim = Number(rangeDim.value);
  lblDimVal.textContent = `${config.videoDim}%`;
  drawCurrentPreview();
});

function syncBgVideoPlayback() {
  if (config.bgMode === "video" && hasBgVideo && !isExporting && renderer.runs.length > 0) {
    if (isPlaying) {
      hiddenBgVideo.play().catch(() => {});
    } else {
      hiddenBgVideo.pause();
    }
  } else {
    hiddenBgVideo.pause();
  }
}

// Player Bar
function updatePlayIcon() {
  iconPlayPause.textContent = isPlaying ? "pause" : "play_arrow";
  syncBgVideoPlayback();
}

btnPlayPause.addEventListener("click", () => {
  if (isExporting || renderer.runs.length === 0) return;
  const totalDur = renderer.getTotalDuration(config);
  if (!isPlaying && currentTime >= totalDur - 0.05) {
    currentTime = 0;
    if (hasBgVideo) hiddenBgVideo.currentTime = 0;
  }
  isPlaying = !isPlaying;
  lastRafTs = null;
  updatePlayIcon();
});

btnReplay.addEventListener("click", () => {
  if (isExporting || renderer.runs.length === 0) return;
  currentTime = 0;
  if (hasBgVideo) hiddenBgVideo.currentTime = 0;
  isPlaying = true;
  lastRafTs = null;
  updatePlayIcon();
});

timelineScrubber.addEventListener("input", () => {
  if (isExporting || renderer.runs.length === 0) return;
  const totalDur = renderer.getTotalDuration(config);
  currentTime = (Number(timelineScrubber.value) / 1000) * totalDur;
  if (config.bgMode === "video" && hasBgVideo && hiddenBgVideo.duration) {
    hiddenBgVideo.currentTime = currentTime % hiddenBgVideo.duration;
  }
  drawCurrentPreview();
});

function drawCurrentPreview() {
  const isEmpty = renderer.runs.length === 0;
  const totalDur = isEmpty ? 0 : renderer.getTotalDuration(config);
  renderer.renderFrame(currentTime, config, hasBgVideo ? hiddenBgVideo : null, isEmpty);
  timelineScrubber.value = totalDur > 0 ? String(Math.round((currentTime / totalDur) * 1000)) : "0";
  lblTimecode.textContent = `${fmtShortClock(currentTime)} / ${fmtShortClock(totalDur)}`;
}

function previewLoop(ts) {
  if (!isExporting && isPlaying && renderer.runs.length > 0) {
    if (lastRafTs !== null) {
      const dt = Math.min(0.1, (ts - lastRafTs) / 1000);
      const totalDur = renderer.getTotalDuration(config);
      currentTime += dt;
      if (currentTime >= totalDur) {
        currentTime = 0;
        if (config.bgMode === "video" && hasBgVideo) {
          hiddenBgVideo.currentTime = 0;
        }
      }
      drawCurrentPreview();
    }
    lastRafTs = ts;
  } else {
    lastRafTs = null;
  }
  requestAnimationFrame(previewLoop);
}

function seekVideoTo(videoEl, targetSec) {
  return new Promise((resolve) => {
    if (!videoEl.duration || Number.isNaN(videoEl.duration)) {
      resolve();
      return;
    }
    const clamped = targetSec % videoEl.duration;
    if (Math.abs(videoEl.currentTime - clamped) < 0.008) {
      resolve();
      return;
    }
    const onSeeked = () => {
      videoEl.removeEventListener("seeked", onSeeked);
      resolve();
    };
    videoEl.addEventListener("seeked", onSeeked);
    videoEl.currentTime = clamped;
  });
}

async function pickSupportedH264Codec(width, height, fps, bitrate) {
  const candidates = ["avc1.64002a", "avc1.640033", "avc1.4d002a", "avc1.42002a"];
  for (const codec of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (res.supported) return res.config;
    } catch {
      // try next
    }
  }
  return null;
}

async function exportMp4() {
  if (isExporting) return;
  const d = tDict();
  if (renderer.runs.length === 0) {
    alert(d.errNeedCsv);
    return;
  }

  isExporting = true;
  const wasPlaying = isPlaying;
  isPlaying = false;
  updatePlayIcon();

  btnExportMp4.disabled = true;
  exportProgressBox.hidden = false;
  exportProgressBar.style.width = "0%";
  exportPctText.textContent = "0%";
  exportStatusText.textContent = d.statusInit;

  const fps = 60;
  const width = 1080;
  const height = 1920;
  const totalDur = renderer.getTotalDuration(config);
  const totalFrames = Math.round(totalDur * fps);
  const bitrate = config.bgMode === "video" ? 16_000_000 : 10_000_000;

  try {
    if (typeof VideoEncoder === "undefined") {
      throw new Error(d.errNoWebCodecs);
    }

    const encoderConfig = await pickSupportedH264Codec(width, height, fps, bitrate);
    if (!encoderConfig) {
      throw new Error(d.errNoH264);
    }

    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: "avc", width, height },
      fastStart: "in-memory",
    });

    let encoderError = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err;
      },
    });
    encoder.configure(encoderConfig);

    const expCanvas = document.createElement("canvas");
    expCanvas.width = width;
    expCanvas.height = height;
    const expRenderer = new WorkoutVideoRenderer(expCanvas);
    expRenderer.setRuns(renderer.runs);

    const useCustomVid = config.bgMode === "video" && hasBgVideo;

    for (let f = 0; f < totalFrames; f++) {
      if (encoderError) throw encoderError;

      const t = f / fps;
      if (useCustomVid) {
        await seekVideoTo(hiddenBgVideo, t);
      }

      expRenderer.renderFrame(t, config, useCustomVid ? hiddenBgVideo : null, false);

      const frame = new VideoFrame(expCanvas, {
        timestamp: Math.round((f * 1_000_000) / fps),
        duration: Math.round(1_000_000 / fps),
      });
      encoder.encode(frame, { keyFrame: f % 60 === 0 });
      frame.close();

      if (encoder.encodeQueueSize > 10) {
        while (encoder.encodeQueueSize > 6) {
          await new Promise((r) => setTimeout(r, 4));
        }
      }

      if (f % 15 === 0 || f === totalFrames - 1) {
        const pct = Math.round(((f + 1) / totalFrames) * 100);
        exportProgressBar.style.width = `${pct}%`;
        exportPctText.textContent = `${pct}%`;
        exportStatusText.textContent = d.statusFrame(f + 1, totalFrames);
        currentTime = t;
        drawCurrentPreview();
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    exportStatusText.textContent = d.statusFinalize;
    await encoder.flush();
    encoder.close();
    muxer.finalize();

    const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `${d.filePrefix}-${config.lang}-1080x1920-60fps.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);

    exportStatusText.textContent = d.statusDone;
    exportProgressBar.style.width = "100%";
    exportPctText.textContent = "100%";
  } catch (err) {
    console.error(err);
    alert(err.message || String(err));
    exportProgressBox.hidden = true;
  } finally {
    isExporting = false;
    btnExportMp4.disabled = false;
    isPlaying = wasPlaying;
    updatePlayIcon();
  }
}

btnExportMp4.addEventListener("click", exportMp4);

// Clean initial render in English default
applySiteLanguage("en");
requestAnimationFrame(previewLoop);
