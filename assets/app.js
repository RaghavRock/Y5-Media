const DEFAULT_CHROMA_KEY_COLOR = "#00FF00";
const CHROMA_KEY_THRESHOLD = 110;
const SHORTS_PREVIEW_DEFAULT_WIDTH = 1080;
const SHORTS_PREVIEW_DEFAULT_HEIGHT = 1920;
const VIDEO_PREVIEW_DEFAULT_WIDTH = 1920;
const VIDEO_PREVIEW_DEFAULT_HEIGHT = 1080;
const JOB_POLL_INTERVAL_MS = 1200;

const segmentButtons = Array.from(document.querySelectorAll("[data-segment]"));
const videosSegment = document.getElementById("videosSegment");
const shortsSegment = document.getElementById("shortsSegment");

const videoInput = document.getElementById("videoInput");
const videoPreview = document.getElementById("videoPreview");
const fileName = document.getElementById("fileName");
const durationText = document.getElementById("durationText");
const folderText = document.getElementById("folderText");
const sourceStatusText = document.getElementById("sourceStatusText");

const videoClipCount = document.getElementById("videoClipCount");
const videoClipList = document.getElementById("videoClipList");
const addVideoClipBtn = document.getElementById("addVideoClipBtn");
const splitBtn = document.getElementById("splitBtn");
const clearVideoClipsBtn = document.getElementById("clearVideoClipsBtn");
const videoStatusText = document.getElementById("videoStatusText");
const videoFramePreviewCanvas = document.getElementById("videoFramePreviewCanvas");
const videoFrameInput = document.getElementById("videoFrameInput");
const videoFrameName = document.getElementById("videoFrameName");
const videoFrameSize = document.getElementById("videoFrameSize");
const videoChromaKey = document.getElementById("videoChromaKey");
const videoPreviewNote = document.getElementById("videoPreviewNote");
const videoChromaToggle = document.getElementById("videoChromaToggle");
const videoChromaColor = document.getElementById("videoChromaColor");
const videoXRange = document.getElementById("videoXRange");
const videoXInput = document.getElementById("videoXInput");
const videoYRange = document.getElementById("videoYRange");
const videoYInput = document.getElementById("videoYInput");
const videoScaleRange = document.getElementById("videoScaleRange");
const videoScaleInput = document.getElementById("videoScaleInput");
const videoPlacementText = document.getElementById("videoPlacementText");
const resetVideoFrameBtn = document.getElementById("resetVideoFrameBtn");
const clearVideoFrameBtn = document.getElementById("clearVideoFrameBtn");

const shortsReadyPill = document.getElementById("shortsReadyPill");
const shortsPreviewCanvas = document.getElementById("shortsPreviewCanvas");
const shortsFrameInput = document.getElementById("shortsFrameInput");
const shortsFrameName = document.getElementById("shortsFrameName");
const shortsFrameSize = document.getElementById("shortsFrameSize");
const shortsChromaKey = document.getElementById("shortsChromaKey");
const shortsPreviewNote = document.getElementById("shortsPreviewNote");
const shortsClipCount = document.getElementById("shortsClipCount");
const shortsXRange = document.getElementById("shortsXRange");
const shortsXInput = document.getElementById("shortsXInput");
const shortsYRange = document.getElementById("shortsYRange");
const shortsYInput = document.getElementById("shortsYInput");
const shortsScaleRange = document.getElementById("shortsScaleRange");
const shortsScaleInput = document.getElementById("shortsScaleInput");
const shortsPlacementText = document.getElementById("shortsPlacementText");
const shortsChromaToggle = document.getElementById("shortsChromaToggle");
const shortsChromaColor = document.getElementById("shortsChromaColor");
const addShortsClipBtn = document.getElementById("addShortsClipBtn");
const renderShortsBtn = document.getElementById("renderShortsBtn");
const resetShortsBtn = document.getElementById("resetShortsBtn");
const clearShortsClipsBtn = document.getElementById("clearShortsClipsBtn");
const shortsClipList = document.getElementById("shortsClipList");
const shortsStatusText = document.getElementById("shortsStatusText");

const clipDialog = document.getElementById("clipDialog");
const clipForm = document.getElementById("clipForm");
const clipDialogTitle = document.getElementById("clipDialogTitle");
const clipDialogCopy = document.getElementById("clipDialogCopy");
const startTimeInput = document.getElementById("startTime");
const endTimeInput = document.getElementById("endTime");
const cancelDialogBtn = document.getElementById("cancelDialogBtn");

let selectedVideo = null;
let selectedVideoUrl = "";
let videoDuration = 0;
let videoClips = [];
let shortsClips = [];
let activeClipTarget = "videos";

const jobs = {
  videos: { jobId: "", inProgress: false, pollTimerId: 0 },
  shorts: { jobId: "", inProgress: false, pollTimerId: 0 },
};

function createEmptyFrameState(defaultWidth, defaultHeight) {
  return {
    rawFile: null,
    exportFile: null,
    image: null,
    isPreprocessed: false,
    width: defaultWidth,
    height: defaultHeight,
  };
}

const videoFrameState = createEmptyFrameState(VIDEO_PREVIEW_DEFAULT_WIDTH, VIDEO_PREVIEW_DEFAULT_HEIGHT);
const shortsFrameState = createEmptyFrameState(SHORTS_PREVIEW_DEFAULT_WIDTH, SHORTS_PREVIEW_DEFAULT_HEIGHT);

const overlayConfigs = {
  videos: {
    state: videoFrameState,
    segment: videosSegment,
    previewCanvas: videoFramePreviewCanvas,
    frameInput: videoFrameInput,
    frameName: videoFrameName,
    frameSize: videoFrameSize,
    chromaReadout: videoChromaKey,
    chromaToggle: videoChromaToggle,
    chromaColorInput: videoChromaColor,
    previewNote: videoPreviewNote,
    statusText: videoStatusText,
    xRange: videoXRange,
    xInput: videoXInput,
    yRange: videoYRange,
    yInput: videoYInput,
    scaleRange: videoScaleRange,
    scaleInput: videoScaleInput,
    placementText: videoPlacementText,
    defaultWidth: VIDEO_PREVIEW_DEFAULT_WIDTH,
    defaultHeight: VIDEO_PREVIEW_DEFAULT_HEIGHT,
    expectedWidth: VIDEO_PREVIEW_DEFAULT_WIDTH,
    expectedHeight: VIDEO_PREVIEW_DEFAULT_HEIGHT,
    animationId: 0,
  },
  shorts: {
    state: shortsFrameState,
    segment: shortsSegment,
    previewCanvas: shortsPreviewCanvas,
    frameInput: shortsFrameInput,
    frameName: shortsFrameName,
    frameSize: shortsFrameSize,
    chromaReadout: shortsChromaKey,
    chromaToggle: shortsChromaToggle,
    chromaColorInput: shortsChromaColor,
    previewNote: shortsPreviewNote,
    statusText: shortsStatusText,
    xRange: shortsXRange,
    xInput: shortsXInput,
    yRange: shortsYRange,
    yInput: shortsYInput,
    scaleRange: shortsScaleRange,
    scaleInput: shortsScaleInput,
    placementText: shortsPlacementText,
    defaultWidth: SHORTS_PREVIEW_DEFAULT_WIDTH,
    defaultHeight: SHORTS_PREVIEW_DEFAULT_HEIGHT,
    expectedWidth: null,
    expectedHeight: null,
    animationId: 0,
  },
};

folderText.textContent = "Downloads / today's date";

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setStatus(element, message, isSuccess = false) {
  element.textContent = message;
  element.classList.toggle("is-success", isSuccess);
}

function showSegment(name) {
  const showVideos = name === "videos";
  videosSegment.hidden = !showVideos;
  shortsSegment.hidden = showVideos;

  segmentButtons.forEach((button) => {
    const isActive = button.getAttribute("data-segment") === name;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-selected", String(isActive));
  });

  requestPreviewFrame("videos");
  requestPreviewFrame("shorts");
}

function formatSeconds(totalSeconds) {
  const safeValue = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeValue / 3600);
  const minutes = Math.floor((safeValue % 3600) / 60);
  const seconds = safeValue % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function parseTimeInput(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) {
    throw new Error("Time value cannot be empty.");
  }

  const parts = value.split(":");
  if (parts.length !== 2 && parts.length !== 3) {
    throw new Error("Use mm:ss or hh:mm:ss format.");
  }

  const numbers = parts.map((part) => {
    if (!/^\d+$/.test(part.trim())) {
      throw new Error("Time must contain only numbers and colons.");
    }
    return Number(part);
  });

  if (parts.length === 2) {
    if (numbers[1] > 59) {
      throw new Error("Seconds must be between 00 and 59.");
    }
    return (numbers[0] * 60) + numbers[1];
  }

  if (numbers[1] > 59 || numbers[2] > 59) {
    throw new Error("Minutes and seconds must be between 00 and 59.");
  }

  return (numbers[0] * 3600) + (numbers[1] * 60) + numbers[2];
}

function resetDialog() {
  startTimeInput.value = "";
  endTimeInput.value = "";
}

function anyExportInProgress() {
  return jobs.videos.inProgress || jobs.shorts.inProgress;
}

function updateSourceInputState() {
  videoInput.disabled = anyExportInProgress();
}

function createClipRecord(startValue, endValue) {
  const startSeconds = parseTimeInput(startValue);
  const endSeconds = parseTimeInput(endValue);

  if (endSeconds <= startSeconds) {
    throw new Error("End time must be greater than start time.");
  }
  if (videoDuration && endSeconds > videoDuration) {
    throw new Error("End time is longer than the uploaded video duration.");
  }

  return {
    start: startValue.trim(),
    end: endValue.trim(),
    startSeconds,
    endSeconds,
    startLabel: formatSeconds(startSeconds),
    endLabel: formatSeconds(endSeconds),
    durationLabel: formatSeconds(endSeconds - startSeconds),
    exportStatus: "ready",
    exportStatusText: "Ready to export with current settings.",
    outputFile: "",
  };
}

function resetClipExportState(clips, message = "Ready to export with current settings.") {
  clips.forEach((clip) => {
    clip.exportStatus = "ready";
    clip.exportStatusText = message;
    clip.outputFile = "";
  });
}

function renderClipQueue(container, countElement, clips, prefix, removeType, emptyMessage, isBusy) {
  countElement.textContent = `${clips.length} ${clips.length === 1 ? "clip" : "clips"}`;

  if (!clips.length) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(emptyMessage)}</div>`;
    return;
  }

  container.innerHTML = clips.map((clip, index) => `
    <div class="clip-item">
      <div class="clip-index">${index + 1}</div>
      <div class="clip-main">
        <p class="clip-name">${escapeHtml(`${prefix}_${index + 1}`)}</p>
        <p class="clip-range">${escapeHtml(`${clip.startLabel} to ${clip.endLabel} | Duration ${clip.durationLabel}`)}</p>
        <p class="clip-status is-${escapeHtml(clip.exportStatus || "ready")}">${escapeHtml(clip.exportStatusText || "Ready to export with current settings.")}</p>
      </div>
      <button class="danger-btn" type="button" data-remove-type="${removeType}" data-remove-index="${index}" ${isBusy ? "disabled" : ""}>Remove</button>
    </div>
  `).join("");
}

function renderVideoClips() {
  renderClipQueue(
    videoClipList,
    videoClipCount,
    videoClips,
    "video",
    "videos",
    "Upload a source video, then add the ranges you want to export.",
    jobs.videos.inProgress
  );
  updateVideoButtons();
}

function renderShortsClips() {
  renderClipQueue(
    shortsClipList,
    shortsClipCount,
    shortsClips,
    "shorts",
    "shorts",
    "Add one or more time ranges to render framed shorts from the shared source.",
    jobs.shorts.inProgress
  );
  updateShortsButtons();
}

function clampValue(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getOverlayConfig(kind) {
  return overlayConfigs[kind];
}

function syncChromaReadout(kind) {
  const config = getOverlayConfig(kind);
  config.chromaReadout.textContent = config.chromaToggle.checked
    ? String(config.chromaColorInput.value || DEFAULT_CHROMA_KEY_COLOR).toUpperCase()
    : "Off";
}

function resizeOverlayCanvas(kind, width, height) {
  const config = getOverlayConfig(kind);
  const safeWidth = width || config.defaultWidth;
  const safeHeight = height || config.defaultHeight;
  config.state.width = safeWidth;
  config.state.height = safeHeight;
  config.previewCanvas.width = safeWidth;
  config.previewCanvas.height = safeHeight;
  config.frameSize.textContent = `${safeWidth} x ${safeHeight}`;
  updateOverlayRanges(kind);
  updatePlacementText(kind);
  requestPreviewFrame(kind);
}

function updateOverlayRanges(kind) {
  const config = getOverlayConfig(kind);
  const maxX = Math.max(config.state.width, config.defaultWidth);
  const maxY = Math.max(config.state.height, config.defaultHeight);

  config.xRange.min = String(-maxX);
  config.xRange.max = String(maxX);
  config.xInput.min = String(-maxX);
  config.xInput.max = String(maxX);
  config.yRange.min = String(-maxY);
  config.yRange.max = String(maxY);
  config.yInput.min = String(-maxY);
  config.yInput.max = String(maxY);
}

function updatePlacementText(kind) {
  const config = getOverlayConfig(kind);
  config.placementText.textContent =
    `X: ${config.xRange.value} px\n` +
    `Y: ${config.yRange.value} px\n` +
    `Scale: ${Number(config.scaleRange.value).toFixed(2)}x`;
}

function updateOverlayControlAvailability(kind) {
  const config = getOverlayConfig(kind);
  const hasFrame = Boolean(config.state.rawFile);
  const isBusy = jobs[kind].inProgress;
  const controls = [
    config.xRange,
    config.xInput,
    config.yRange,
    config.yInput,
    config.scaleRange,
    config.scaleInput,
  ];

  controls.forEach((element) => {
    element.disabled = !hasFrame || isBusy;
  });

  config.chromaToggle.disabled = !hasFrame || isBusy;
  config.chromaColorInput.disabled = !hasFrame || !config.chromaToggle.checked || isBusy;

  if (kind === "videos") {
    clearVideoFrameBtn.disabled = !hasFrame || isBusy;
    resetVideoFrameBtn.disabled = isBusy;
  } else {
    resetShortsBtn.disabled = isBusy;
  }
}

function getIdleVideoStatusMessage() {
  if (!selectedVideo) {
    return "Waiting for a source video.";
  }
  if (!videoClips.length) {
    return videoFrameState.rawFile
      ? "Frame ready. Add video ranges and export when ready."
      : "Add video ranges to export. Leave the frame empty for the fastest clip copy.";
  }
  return videoFrameState.rawFile
    ? "Ready to export framed video clips."
    : "Ready to export fast video clips.";
}

function getIdleShortsStatusMessage() {
  if (!shortsFrameState.rawFile) {
    return "Upload a transparent frame and add shorts ranges.";
  }
  if (!selectedVideo) {
    return "Frame ready. Upload a source video next.";
  }
  if (!shortsClips.length) {
    return "Frame ready. Add shorts ranges and render when ready.";
  }
  return "Ready to render shorts.";
}

function updatePreviewNote(kind) {
  const config = getOverlayConfig(kind);
  if (kind === "videos") {
    if (!selectedVideo && !videoFrameState.rawFile) {
      setStatus(config.previewNote, "Upload a source video first. The video frame overlay is optional.");
      return;
    }
    if (!selectedVideo) {
      setStatus(config.previewNote, "Upload a source video to preview it under the 1920 x 1080 frame.");
      return;
    }
    if (!videoFrameState.rawFile) {
      setStatus(config.previewNote, "No video frame selected. Exports will use fast clip copy.");
      return;
    }
    setStatus(config.previewNote, "Use the source preview player above, then fine tune the landscape frame placement here.");
    return;
  }

  if (!selectedVideo && !shortsFrameState.rawFile) {
    setStatus(config.previewNote, "Upload a source video and a transparent shorts frame to preview the composition.");
    return;
  }
  if (!selectedVideo) {
    setStatus(config.previewNote, "Upload a source video to preview it under the shorts frame.");
    return;
  }
  if (!shortsFrameState.rawFile) {
    setStatus(config.previewNote, "Upload a transparent shorts frame and play the shared source video to align it.");
    return;
  }
  setStatus(config.previewNote, "Use the source preview player above, then fine tune X, Y, and scale here.");
}

function markWorkflowConfigDirty(kind) {
  if (jobs[kind].inProgress) {
    return;
  }

  if (kind === "videos") {
    if (videoClips.length) {
      resetClipExportState(videoClips);
      renderVideoClips();
    }
    setStatus(videoStatusText, getIdleVideoStatusMessage());
  } else {
    if (shortsClips.length) {
      resetClipExportState(shortsClips);
      renderShortsClips();
    }
    setStatus(shortsStatusText, getIdleShortsStatusMessage());
  }
}

function setOverlayPosition(kind, axis, rawValue) {
  const config = getOverlayConfig(kind);
  const numericValue = Number(rawValue);
  if (!Number.isFinite(numericValue)) {
    return;
  }

  if (axis === "x") {
    const clamped = Math.round(clampValue(numericValue, Number(config.xRange.min), Number(config.xRange.max)));
    config.xRange.value = String(clamped);
    config.xInput.value = String(clamped);
  } else {
    const clamped = Math.round(clampValue(numericValue, Number(config.yRange.min), Number(config.yRange.max)));
    config.yRange.value = String(clamped);
    config.yInput.value = String(clamped);
  }

  updatePlacementText(kind);
  requestPreviewFrame(kind);
  markWorkflowConfigDirty(kind);
}

function setOverlayScale(kind, rawValue) {
  const config = getOverlayConfig(kind);
  const numericValue = Number(rawValue);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return;
  }

  const clamped = clampValue(numericValue, Number(config.scaleRange.min), Number(config.scaleRange.max));
  const formatted = clamped.toFixed(2);
  config.scaleRange.value = formatted;
  config.scaleInput.value = formatted;
  updatePlacementText(kind);
  requestPreviewFrame(kind);
  markWorkflowConfigDirty(kind);
}

function updateVideoButtons() {
  const hasVideo = Boolean(selectedVideo);
  addVideoClipBtn.disabled = !hasVideo || jobs.videos.inProgress;
  splitBtn.disabled = !hasVideo || !videoClips.length || jobs.videos.inProgress;
  clearVideoClipsBtn.disabled = !videoClips.length || jobs.videos.inProgress;
  updateOverlayControlAvailability("videos");
  updateSourceInputState();
}

function updateShortsButtons() {
  addShortsClipBtn.disabled = !selectedVideo || jobs.shorts.inProgress;
  renderShortsBtn.disabled = !selectedVideo || !shortsFrameState.exportFile || !shortsClips.length || jobs.shorts.inProgress;
  clearShortsClipsBtn.disabled = !shortsClips.length || jobs.shorts.inProgress;
  updateOverlayControlAvailability("shorts");
  updateSourceInputState();

  let readyText = "Video needed";
  let readyClass = false;
  if (selectedVideo && !shortsFrameState.exportFile) {
    readyText = "Frame needed";
  } else if (selectedVideo && shortsFrameState.exportFile && !shortsClips.length) {
    readyText = "Add clips";
  } else if (selectedVideo && shortsFrameState.exportFile && shortsClips.length) {
    readyText = "Ready";
    readyClass = true;
  }

  shortsReadyPill.textContent = readyText;
  shortsReadyPill.classList.toggle("ready", readyClass);
}

function openClipDialog(target) {
  activeClipTarget = target;
  clipDialogTitle.textContent = target === "videos" ? "Add Video Range" : "Add Shorts Range";
  clipDialogCopy.textContent = target === "videos"
    ? "Enter the start and end time for the video output."
    : "Enter the start and end time for the shorts output.";
  resetDialog();

  if (typeof clipDialog.showModal === "function") {
    clipDialog.showModal();
    window.setTimeout(() => startTimeInput.focus(), 30);
    return;
  }

  const startValue = window.prompt("Enter start time (mm:ss or hh:mm:ss)", "00:10");
  if (startValue === null) {
    return;
  }
  const endValue = window.prompt("Enter end time (mm:ss or hh:mm:ss)", "00:40");
  if (endValue === null) {
    return;
  }

  startTimeInput.value = startValue;
  endTimeInput.value = endValue;
  submitClipDialog();
}

function submitClipDialog() {
  try {
    const clip = createClipRecord(startTimeInput.value, endTimeInput.value);

    if (activeClipTarget === "shorts") {
      shortsClips.push(clip);
      resetClipExportState(shortsClips);
      renderShortsClips();
      setStatus(shortsStatusText, getIdleShortsStatusMessage());
    } else {
      videoClips.push(clip);
      resetClipExportState(videoClips);
      renderVideoClips();
      setStatus(videoStatusText, getIdleVideoStatusMessage());
    }

    clipDialog.close();
    resetDialog();
  } catch (error) {
    alert(error.message || "Invalid time range.");
  }
}

function hexToRgb(hexColor) {
  const normalized = String(hexColor || "").trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error("Invalid chroma key color.");
  }

  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(sourceUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load the selected frame image."));
    image.src = sourceUrl;
  });
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    loadImage(objectUrl)
      .then((image) => {
        URL.revokeObjectURL(objectUrl);
        resolve(image);
      })
      .catch((error) => {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      });
  });
}

function canvasToBlob(canvas, type = "image/png") {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not prepare the processed frame image."));
        return;
      }
      resolve(blob);
    }, type);
  });
}

function buildProcessedFrameName(fileName) {
  const baseName = String(fileName || "frame").replace(/\.[^.]+$/, "") || "frame";
  return `${baseName}_transparent.png`;
}

async function prepareFrameAsset(file, options) {
  const sourceUrl = await readFileAsDataUrl(file);
  const sourceImage = await loadImage(sourceUrl);
  const width = sourceImage.naturalWidth || sourceImage.width || options.defaultWidth;
  const height = sourceImage.naturalHeight || sourceImage.height || options.defaultHeight;

  if (options.expectedWidth && width !== options.expectedWidth) {
    throw new Error(`Frame width must be ${options.expectedWidth}px.`);
  }
  if (options.expectedHeight && height !== options.expectedHeight) {
    throw new Error(`Frame height must be ${options.expectedHeight}px.`);
  }

  if (!options.enableChroma) {
    return {
      image: sourceImage,
      width,
      height,
      exportFile: file,
      isPreprocessed: false,
    };
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const keyColor = hexToRgb(options.chromaColor);

  canvas.width = width;
  canvas.height = height;
  context.drawImage(sourceImage, 0, 0);

  const framePixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < framePixels.data.length; index += 4) {
    if (!framePixels.data[index + 3]) {
      continue;
    }

    const distance = Math.sqrt(
      ((framePixels.data[index] - keyColor.r) ** 2) +
      ((framePixels.data[index + 1] - keyColor.g) ** 2) +
      ((framePixels.data[index + 2] - keyColor.b) ** 2)
    );

    if (distance <= CHROMA_KEY_THRESHOLD) {
      framePixels.data[index + 3] = 0;
    }
  }

  context.putImageData(framePixels, 0, 0);
  const processedBlob = await canvasToBlob(canvas, "image/png");
  return {
    image: await loadImageFromBlob(processedBlob),
    width,
    height,
    exportFile: new File(
      [processedBlob],
      buildProcessedFrameName(file.name),
      { type: "image/png", lastModified: Date.now() }
    ),
    isPreprocessed: true,
  };
}

async function refreshFrameAsset(kind) {
  const config = getOverlayConfig(kind);
  const frameState = config.state;

  if (!frameState.rawFile) {
    return;
  }

  config.frameName.textContent = frameState.rawFile.name;
  config.frameSize.textContent = "Processing...";
  syncChromaReadout(kind);

  try {
    const preparedFrame = await prepareFrameAsset(frameState.rawFile, {
      enableChroma: config.chromaToggle.checked,
      chromaColor: config.chromaColorInput.value || DEFAULT_CHROMA_KEY_COLOR,
      defaultWidth: config.defaultWidth,
      defaultHeight: config.defaultHeight,
      expectedWidth: config.expectedWidth,
      expectedHeight: config.expectedHeight,
    });

    frameState.exportFile = preparedFrame.exportFile;
    frameState.image = preparedFrame.image;
    frameState.isPreprocessed = preparedFrame.isPreprocessed;
    config.frameName.textContent = frameState.rawFile.name;
    resizeOverlayCanvas(kind, preparedFrame.width, preparedFrame.height);
    updateOverlayControlAvailability(kind);
    updatePreviewNote(kind);
    markWorkflowConfigDirty(kind);
  } catch (error) {
    clearFrameState(kind, {
      clearInput: true,
      statusMessage: `Frame processing failed: ${error.message || "Unknown error"}`,
    });
  }
}

function clearFrameState(kind, options = {}) {
  const config = getOverlayConfig(kind);
  const frameState = config.state;
  const clearInput = options.clearInput !== false;

  frameState.rawFile = null;
  frameState.exportFile = null;
  frameState.image = null;
  frameState.isPreprocessed = false;

  if (clearInput) {
    config.frameInput.value = "";
  }

  config.frameName.textContent = "No frame selected";
  resizeOverlayCanvas(kind, config.defaultWidth, config.defaultHeight);
  syncChromaReadout(kind);
  updateOverlayControlAvailability(kind);
  updatePreviewNote(kind);
  requestPreviewFrame(kind);

  if (!jobs[kind].inProgress) {
    if (kind === "videos" && videoClips.length) {
      resetClipExportState(videoClips);
      renderVideoClips();
    }
    if (kind === "shorts" && shortsClips.length) {
      resetClipExportState(shortsClips);
      renderShortsClips();
    }
  }

  if (typeof options.statusMessage === "string") {
    setStatus(config.statusText, options.statusMessage);
  } else if (!jobs[kind].inProgress) {
    markWorkflowConfigDirty(kind);
  }
}

function drawPreviewFrame(kind) {
  const config = getOverlayConfig(kind);
  config.animationId = 0;

  const context = config.previewCanvas.getContext("2d");
  context.clearRect(0, 0, config.previewCanvas.width, config.previewCanvas.height);
  context.fillStyle = "#050912";
  context.fillRect(0, 0, config.previewCanvas.width, config.previewCanvas.height);

  if (selectedVideo && videoPreview.readyState >= 2) {
    const scaleValue = Number(config.scaleRange.value);
    const drawWidth = videoPreview.videoWidth * scaleValue;
    const drawHeight = videoPreview.videoHeight * scaleValue;
    context.drawImage(videoPreview, Number(config.xRange.value), Number(config.yRange.value), drawWidth, drawHeight);
  }

  if (config.state.image) {
    context.drawImage(config.state.image, 0, 0, config.previewCanvas.width, config.previewCanvas.height);
  }

  if (!config.segment.hidden && !videoPreview.paused && !videoPreview.ended) {
    config.animationId = window.requestAnimationFrame(() => drawPreviewFrame(kind));
  }
}

function requestPreviewFrame(kind) {
  const config = getOverlayConfig(kind);
  if (!config.animationId) {
    config.animationId = window.requestAnimationFrame(() => drawPreviewFrame(kind));
  }
}

function setWorkflowBusy(kind, isBusy) {
  jobs[kind].inProgress = isBusy;
  renderVideoClips();
  renderShortsClips();
  updateVideoButtons();
  updateShortsButtons();
}

function stopJobPolling(kind) {
  if (jobs[kind].pollTimerId) {
    window.clearTimeout(jobs[kind].pollTimerId);
    jobs[kind].pollTimerId = 0;
  }
}

function applyJobSnapshot(kind, payload) {
  const clips = kind === "videos" ? videoClips : shortsClips;
  payload.clips.forEach((remoteClip, index) => {
    if (!clips[index]) {
      return;
    }
    clips[index].exportStatus = remoteClip.status || "ready";
    clips[index].exportStatusText = remoteClip.status_text || "Ready";
    clips[index].outputFile = remoteClip.file || "";
  });

  if (kind === "videos") {
    renderVideoClips();
  } else {
    renderShortsClips();
  }

  const statusElement = kind === "videos" ? videoStatusText : shortsStatusText;
  const fileLines = Array.isArray(payload.files) && payload.files.length ? `\n${payload.files.join("\n")}` : "";

  if (payload.status === "completed") {
    setStatus(statusElement, `${payload.message}\nFolder: ${payload.output_folder}${fileLines}`, true);
  } else if (payload.status === "failed") {
    setStatus(statusElement, payload.error || payload.message || "Export failed.");
  } else {
    setStatus(statusElement, `${payload.message}\nFolder: ${payload.output_folder}`);
  }
}

async function pollExportJob(kind) {
  const jobId = jobs[kind].jobId;
  if (!jobId) {
    return;
  }

  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "Could not load export progress.");
    }

    applyJobSnapshot(kind, payload);

    if (payload.status === "completed" || payload.status === "failed") {
      jobs[kind].jobId = "";
      setWorkflowBusy(kind, false);
      stopJobPolling(kind);
      return;
    }
  } catch (error) {
    const statusElement = kind === "videos" ? videoStatusText : shortsStatusText;
    setStatus(statusElement, `Could not refresh export status: ${error.message || "Unknown error"}`);
  }

  if (jobs[kind].jobId === jobId) {
    jobs[kind].pollTimerId = window.setTimeout(() => pollExportJob(kind), JOB_POLL_INTERVAL_MS);
  }
}

function queueClipStatuses(clips, message) {
  clips.forEach((clip) => {
    clip.exportStatus = "queued";
    clip.exportStatusText = message;
    clip.outputFile = "";
  });
}

async function startVideoExport() {
  if (!selectedVideo || !videoClips.length) {
    return;
  }

  stopJobPolling("videos");
  setWorkflowBusy("videos", true);
  queueClipStatuses(videoClips, "Queued for export...");
  renderVideoClips();
  setStatus(videoStatusText, "Submitting video export job...");

  try {
    const formData = new FormData();
    formData.append("video", selectedVideo);
    formData.append("clips", JSON.stringify(videoClips.map((clip) => ({ start: clip.start, end: clip.end }))));

    if (videoFrameState.exportFile) {
      formData.append("frame", videoFrameState.exportFile);
      formData.append("frame_preprocessed", videoFrameState.isPreprocessed ? "true" : "false");
      formData.append("enable_chroma_key", videoChromaToggle.checked ? "true" : "false");
      formData.append("chroma_key_color", videoChromaColor.value || DEFAULT_CHROMA_KEY_COLOR);
      formData.append("x_position", videoXRange.value);
      formData.append("y_position", videoYRange.value);
      formData.append("scale", videoScaleRange.value);
    }

    const response = await fetch("/api/split", { method: "POST", body: formData });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "Video export failed.");
    }

    jobs.videos.jobId = payload.job_id || "";
    setStatus(videoStatusText, `Video export queued.\nFolder: ${payload.output_folder}`);
    pollExportJob("videos");
  } catch (error) {
    jobs.videos.jobId = "";
    setWorkflowBusy("videos", false);
    resetClipExportState(videoClips);
    renderVideoClips();
    setStatus(videoStatusText, `Video export failed: ${error.message || "Unknown error"}`);
  }
}

async function renderShortsOutput() {
  if (!selectedVideo || !shortsFrameState.exportFile || !shortsClips.length) {
    return;
  }

  stopJobPolling("shorts");
  setWorkflowBusy("shorts", true);
  queueClipStatuses(shortsClips, "Queued for render...");
  renderShortsClips();
  setStatus(shortsStatusText, "Submitting shorts render job...");

  try {
    const formData = new FormData();
    formData.append("video", selectedVideo);
    formData.append("frame", shortsFrameState.exportFile);
    formData.append("frame_preprocessed", shortsFrameState.isPreprocessed ? "true" : "false");
    formData.append("enable_chroma_key", shortsChromaToggle.checked ? "true" : "false");
    formData.append("chroma_key_color", shortsChromaColor.value || DEFAULT_CHROMA_KEY_COLOR);
    formData.append("x_position", shortsXRange.value);
    formData.append("y_position", shortsYRange.value);
    formData.append("scale", shortsScaleRange.value);
    formData.append("clips", JSON.stringify(shortsClips.map((clip) => ({ start: clip.start, end: clip.end }))));

    const response = await fetch("/api/shorts", { method: "POST", body: formData });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "Shorts render failed.");
    }

    jobs.shorts.jobId = payload.job_id || "";
    setStatus(shortsStatusText, `Shorts render queued.\nFolder: ${payload.output_folder}`);
    pollExportJob("shorts");
  } catch (error) {
    jobs.shorts.jobId = "";
    setWorkflowBusy("shorts", false);
    resetClipExportState(shortsClips);
    renderShortsClips();
    setStatus(shortsStatusText, `Shorts render failed: ${error.message || "Unknown error"}`);
  }
}

async function handleFrameSelection(kind) {
  const config = getOverlayConfig(kind);
  const [file] = config.frameInput.files || [];
  if (!file) {
    clearFrameState(kind, {
      clearInput: false,
      statusMessage: kind === "videos"
        ? "No video frame selected. Exports will use fast clip copy."
        : "Upload a transparent frame and add shorts ranges.",
    });
    return;
  }

  config.state.rawFile = file;
  config.frameName.textContent = file.name;
  config.frameSize.textContent = "Processing...";
  setStatus(
    config.statusText,
    kind === "videos"
      ? "Preparing the video frame overlay..."
      : "Preparing the shorts frame overlay..."
  );
  await refreshFrameAsset(kind);
}

async function handleChromaUpdate(kind) {
  syncChromaReadout(kind);
  updateOverlayControlAvailability(kind);

  const frameState = getOverlayConfig(kind).state;
  if (!frameState.rawFile) {
    markWorkflowConfigDirty(kind);
    return;
  }

  setStatus(
    getOverlayConfig(kind).statusText,
    kind === "videos"
      ? "Updating the video frame preview..."
      : "Updating the shorts frame preview..."
  );
  await refreshFrameAsset(kind);
}

segmentButtons.forEach((button) => {
  button.addEventListener("click", () => {
    showSegment(button.getAttribute("data-segment") || "videos");
  });
});

videoInput.addEventListener("change", () => {
  const [file] = videoInput.files || [];
  selectedVideo = file || null;
  videoClips = [];
  shortsClips = [];
  renderVideoClips();
  renderShortsClips();

  if (selectedVideoUrl) {
    URL.revokeObjectURL(selectedVideoUrl);
    selectedVideoUrl = "";
  }

  if (!selectedVideo) {
    fileName.textContent = "No file selected";
    durationText.textContent = "--:--";
    videoDuration = 0;
    videoPreview.removeAttribute("src");
    videoPreview.load();
    setStatus(sourceStatusText, "Upload a source video to start working.");
    setStatus(videoStatusText, getIdleVideoStatusMessage());
    setStatus(shortsStatusText, getIdleShortsStatusMessage());
    updatePreviewNote("videos");
    updatePreviewNote("shorts");
    requestPreviewFrame("videos");
    requestPreviewFrame("shorts");
    return;
  }

  fileName.textContent = selectedVideo.name;
  durationText.textContent = "Loading...";
  selectedVideoUrl = URL.createObjectURL(selectedVideo);
  videoPreview.src = selectedVideoUrl;
  videoPreview.load();
  setStatus(sourceStatusText, "Source video loaded. Use the tabs below to export videos or build shorts.", true);
  setStatus(videoStatusText, getIdleVideoStatusMessage());
  setStatus(shortsStatusText, getIdleShortsStatusMessage());
  updatePreviewNote("videos");
  updatePreviewNote("shorts");
  requestPreviewFrame("videos");
  requestPreviewFrame("shorts");
});

videoPreview.addEventListener("loadedmetadata", () => {
  videoDuration = Number(videoPreview.duration) || 0;
  durationText.textContent = formatSeconds(videoDuration);
  requestPreviewFrame("videos");
  requestPreviewFrame("shorts");
});

["loadeddata", "play", "pause", "seeked", "ended"].forEach((eventName) => {
  videoPreview.addEventListener(eventName, () => {
    requestPreviewFrame("videos");
    requestPreviewFrame("shorts");
  });
});

addVideoClipBtn.addEventListener("click", () => {
  if (!selectedVideo) {
    alert("Please upload a source video first.");
    return;
  }
  openClipDialog("videos");
});

addShortsClipBtn.addEventListener("click", () => {
  if (!selectedVideo) {
    alert("Please upload a source video first.");
    return;
  }
  openClipDialog("shorts");
});

splitBtn.addEventListener("click", startVideoExport);
renderShortsBtn.addEventListener("click", renderShortsOutput);

clearVideoClipsBtn.addEventListener("click", () => {
  videoClips = [];
  renderVideoClips();
  setStatus(videoStatusText, getIdleVideoStatusMessage());
});

clearShortsClipsBtn.addEventListener("click", () => {
  shortsClips = [];
  renderShortsClips();
  setStatus(shortsStatusText, getIdleShortsStatusMessage());
});

resetVideoFrameBtn.addEventListener("click", () => {
  setOverlayPosition("videos", "x", 0);
  setOverlayPosition("videos", "y", 0);
  setOverlayScale("videos", 1);
  setStatus(videoStatusText, videoFrameState.rawFile ? "Video frame controls reset." : getIdleVideoStatusMessage());
});

clearVideoFrameBtn.addEventListener("click", () => {
  clearFrameState("videos", {
    clearInput: true,
    statusMessage: "Video frame removed. Future video exports will use fast clip copy.",
  });
});

resetShortsBtn.addEventListener("click", () => {
  setOverlayPosition("shorts", "x", 0);
  setOverlayPosition("shorts", "y", 0);
  setOverlayScale("shorts", 1);
  setStatus(shortsStatusText, shortsFrameState.rawFile ? "Shorts controls reset." : getIdleShortsStatusMessage());
});

cancelDialogBtn.addEventListener("click", () => {
  clipDialog.close();
  resetDialog();
});

clipForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitClipDialog();
});

[videoClipList, shortsClipList].forEach((listElement) => {
  listElement.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-type]");
    if (!button) {
      return;
    }

    const index = Number(button.getAttribute("data-remove-index"));
    if (button.getAttribute("data-remove-type") === "shorts") {
      shortsClips.splice(index, 1);
      resetClipExportState(shortsClips);
      renderShortsClips();
      setStatus(shortsStatusText, getIdleShortsStatusMessage());
    } else {
      videoClips.splice(index, 1);
      resetClipExportState(videoClips);
      renderVideoClips();
      setStatus(videoStatusText, getIdleVideoStatusMessage());
    }
  });
});

videoFrameInput.addEventListener("change", () => handleFrameSelection("videos"));
shortsFrameInput.addEventListener("change", () => handleFrameSelection("shorts"));

[videoXRange, videoXInput].forEach((element) => {
  element.addEventListener("input", () => setOverlayPosition("videos", "x", element.value));
});
[videoYRange, videoYInput].forEach((element) => {
  element.addEventListener("input", () => setOverlayPosition("videos", "y", element.value));
});
[videoScaleRange, videoScaleInput].forEach((element) => {
  element.addEventListener("input", () => setOverlayScale("videos", element.value));
});

[shortsXRange, shortsXInput].forEach((element) => {
  element.addEventListener("input", () => setOverlayPosition("shorts", "x", element.value));
});
[shortsYRange, shortsYInput].forEach((element) => {
  element.addEventListener("input", () => setOverlayPosition("shorts", "y", element.value));
});
[shortsScaleRange, shortsScaleInput].forEach((element) => {
  element.addEventListener("input", () => setOverlayScale("shorts", element.value));
});

videoChromaToggle.addEventListener("change", () => handleChromaUpdate("videos"));
shortsChromaToggle.addEventListener("change", () => handleChromaUpdate("shorts"));
videoChromaColor.addEventListener("input", () => handleChromaUpdate("videos"));
shortsChromaColor.addEventListener("input", () => handleChromaUpdate("shorts"));

syncChromaReadout("videos");
syncChromaReadout("shorts");
resizeOverlayCanvas("videos", VIDEO_PREVIEW_DEFAULT_WIDTH, VIDEO_PREVIEW_DEFAULT_HEIGHT);
resizeOverlayCanvas("shorts", SHORTS_PREVIEW_DEFAULT_WIDTH, SHORTS_PREVIEW_DEFAULT_HEIGHT);
updateOverlayControlAvailability("videos");
updateOverlayControlAvailability("shorts");
renderVideoClips();
renderShortsClips();
setStatus(videoStatusText, getIdleVideoStatusMessage());
setStatus(shortsStatusText, getIdleShortsStatusMessage());
updatePreviewNote("videos");
updatePreviewNote("shorts");
showSegment("videos");
requestPreviewFrame("videos");
requestPreviewFrame("shorts");
