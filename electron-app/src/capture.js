const { desktopCapturer, systemPreferences, screen } = require('electron');

// Lazy load sharp to handle native module loading in packaged apps
let sharp;
try {
  sharp = require('sharp');
} catch (e) {
  console.error('[Capture] Sharp not available:', e.message);
}

let captureInterval = null;
let currentFps = 0;
let permissionWarned = false;

// Check if screen recording permission is granted (macOS only)
function hasScreenPermission() {
  if (process.platform !== 'darwin') return true;
  return systemPreferences.getMediaAccessStatus('screen') === 'granted';
}

// Check if a captured frame is blank (all black = no permission)
function isBlankFrame(pngBuffer) {
  // Quick check: if the buffer is very small or all zeros after header, it's blank
  // PNG has ~60 byte header, then pixel data
  if (pngBuffer.length < 200) return true;

  // Sample some pixels from the middle of the buffer
  const sampleStart = Math.floor(pngBuffer.length * 0.3);
  const sampleEnd = Math.min(sampleStart + 500, pngBuffer.length);
  let nonZero = 0;
  for (let i = sampleStart; i < sampleEnd; i++) {
    if (pngBuffer[i] !== 0) nonZero++;
  }
  // If almost all bytes are zero, it's likely a blank frame
  return nonZero < 10;
}

// Urutkan layar sesuai posisi fisiknya (kiri → kanan, atas → bawah) supaya
// gabungan gambar sama dengan susunan monitor karyawan.
function sortByPhysicalLayout(sources) {
  let displays = [];
  try { displays = screen.getAllDisplays(); } catch { /* app belum ready */ }
  const pos = new Map(displays.map(d => [String(d.id), d.bounds]));
  return [...sources].sort((a, b) => {
    const pa = pos.get(String(a.display_id));
    const pb = pos.get(String(b.display_id));
    if (!pa || !pb) return 0;
    return pa.x - pb.x || pa.y - pb.y;
  });
}

// Setiap monitor ditangkap selebar `width` lalu dijajarkan berdampingan,
// jadi monitor kedua dan seterusnya ikut terlihat oleh admin.
async function composeSideBySide(thumbnails, width, quality) {
  const parts = await Promise.all(thumbnails.map(t =>
    sharp(t.toPNG()).resize({ width, withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true })
  ));
  const height = Math.max(...parts.map(p => p.info.height));
  let left = 0;
  const layers = parts.map(p => {
    const layer = { input: p.data, left, top: 0 };
    left += p.info.width;
    return layer;
  });
  return sharp({ create: { width: left, height, channels: 3, background: '#000000' } })
    .composite(layers)
    .jpeg({ quality })
    .toBuffer();
}

async function captureScreen(quality = 60, width = 1280) {
  try {
    // thumbnailSize adalah PLAFON resolusi capture (bukan cuma resize akhir) —
    // kalau ini tidak ikut naik, permintaan width lebih tinggi dari server
    // tidak akan berpengaruh, tetap mentok di sini.
    const height = Math.round(width * 9 / 16);
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height }
    });

    const screens = sortByPhysicalLayout(sources).filter(s => !s.thumbnail.isEmpty());

    // Semua thumbnail kosong = izin rekam layar belum diberikan
    if (screens.length === 0) {
      if (!permissionWarned) {
        permissionWarned = true;
        console.error('[Capture] Screen recording permission not granted - frame is empty');
      }
      return null;
    }

    if (screens.length > 1 && sharp) {
      return await composeSideBySide(screens.map(s => s.thumbnail), width, quality);
    }

    const thumbnail = screens[0].thumbnail;

    // Convert NativeImage to buffer
    const pngBuffer = thumbnail.toPNG();

    // Detect blank frame (permission denied gives black frame on macOS)
    if (!permissionWarned && isBlankFrame(pngBuffer)) {
      permissionWarned = true;
      console.error('[Capture] Screen recording permission likely not granted - frame is blank/black');
    }

    // Saat karyawan idle server mengirim quality/width lebih rendah — hemat bandwidth
    if (sharp) {
      const jpegBuffer = await sharp(pngBuffer)
        .resize({ width, withoutEnlargement: true })
        .jpeg({ quality })
        .toBuffer();
      return jpegBuffer;
    }

    // Fallback: use NativeImage resize + JPEG
    const resized = thumbnail.resize({ width });
    return resized.toJPEG(quality);
  } catch (err) {
    console.error('[Capture] Error:', err.message);
    return null;
  }
}

function startCapture(fps, onFrame, quality = 60, width = 1280) {
  stopCapture();
  if (fps <= 0) return;

  currentFps = fps;
  const intervalMs = Math.round(1000 / fps);

  let frameCount = 0;
  console.log(`[Capture] Starting at ${fps} FPS, quality ${quality}, width ${width} (interval: ${intervalMs}ms)`);

  captureInterval = setInterval(async () => {
    const frame = await captureScreen(quality, width);
    if (frame) {
      frameCount++;
      if (frameCount <= 3 || frameCount % 10 === 0) {
        console.log(`[Capture] Frame #${frameCount} size: ${(frame.length / 1024).toFixed(1)}KB`);
      }
      onFrame(frame);
    }
  }, intervalMs);
}

function stopCapture() {
  if (captureInterval) {
    clearInterval(captureInterval);
    captureInterval = null;
    currentFps = 0;
    console.log('[Capture] Stopped');
  }
}

function isCapturing() {
  return captureInterval !== null;
}

function getCurrentFps() {
  return currentFps;
}

module.exports = {
  captureScreen,
  startCapture,
  stopCapture,
  isCapturing,
  getCurrentFps
};
