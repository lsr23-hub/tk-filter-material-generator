import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import ffmpegPath from 'ffmpeg-static';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUTPUT_DIR = path.join(ROOT_DIR, 'output');
const PORT = Number.parseInt(process.env.PORT || '3456', 10);

await fsp.mkdir(OUTPUT_DIR, { recursive: true });

if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
  console.error('[Server] 未找到 ffmpeg-static 可执行文件:', ffmpegPath);
}

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: Boolean(ffmpegPath && fs.existsSync(ffmpegPath)),
    ffmpegPath: ffmpegPath ?? null,
    outputDir: OUTPUT_DIR,
    version: '1.0.0'
  });
});

app.get('/api/exports', async (_req, res) => {
  try {
    const entries = await fsp.readdir(OUTPUT_DIR, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!/\.(mov|mp4)$/i.test(entry.name)) continue;
      const fullPath = path.join(OUTPUT_DIR, entry.name);
      const stat = await fsp.stat(fullPath);
      files.push({
        filename: entry.name,
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs
      });
    }
    files.sort((a, b) => b.mtimeMs - a.mtimeMs);
    res.json({ outputDir: OUTPUT_DIR, files });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/exports/:filename', async (req, res) => {
  const safeName = path.basename(req.params.filename || '');
  if (!safeName || !/\.(mov|mp4)$/i.test(safeName)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const fullPath = path.join(OUTPUT_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.download(fullPath, safeName);
});

app.post('/api/open-output', (_req, res) => {
  if (process.platform === 'win32') {
    execFile('explorer.exe', [OUTPUT_DIR], () => {
      // explorer.exe often exits with 1 even when opening the folder successfully
    });
  } else if (process.platform === 'darwin') {
    execFile('open', [OUTPUT_DIR], () => {});
  } else {
    execFile('xdg-open', [OUTPUT_DIR], () => {});
  }
  res.json({ ok: true, outputDir: OUTPUT_DIR });
});

// Serve built frontend in production / launcher mode
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws/export',
  maxPayload: 32 * 1024 * 1024
});

function sanitizeBaseName(rawName) {
  const cleaned = String(rawName || 'tiktok-keyboard')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.(mov|mp4)$/i, '')
    .trim();
  return cleaned || 'tiktok-keyboard';
}

function uniqueOutputPath(baseName, ext) {
  let candidate = path.join(OUTPUT_DIR, `${baseName}.${ext}`);
  if (!fs.existsSync(candidate)) return candidate;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  candidate = path.join(OUTPUT_DIR, `${baseName}-${stamp}.${ext}`);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(OUTPUT_DIR, `${baseName}-${stamp}-${n}.${ext}`);
    n += 1;
  }
  return candidate;
}

function buildFfmpegArgs({ width, height, fps, format, wavPath, outPath }) {
  const args = [
    '-y',
    '-f', 'rawvideo',
    '-pixel_format', 'rgba',
    '-video_size', `${width}x${height}`,
    '-framerate', String(fps),
    '-i', 'pipe:0'
  ];

  if (wavPath) {
    args.push('-i', wavPath);
  }

  args.push('-map', '0:v:0');
  if (wavPath) {
    args.push('-map', '1:a:0');
  }

  if (format === 'mov-alpha') {
    args.push(
      '-vf', 'premultiply=inplace=1',
      '-c:v', 'prores_ks',
      '-profile:v', '4444',
      '-pix_fmt', 'yuva444p10le',
      '-alpha_bits', '16',
      '-vendor', 'apl0'
    );
    if (wavPath) {
      args.push('-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2');
    }
  } else {
    // mp4-green or mp4-black
    args.push(
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart'
    );
    if (wavPath) {
      args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2');
    }
  }

  args.push('-shortest', outPath);
  return args;
}

wss.on('connection', (ws) => {
  let state = 'idle'; // idle -> awaiting_wav -> streaming -> finishing -> closed
  let session = null;

  const sendJson = (obj) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  };

  const cleanupSession = async (deleteOutput) => {
    if (!session) return;
    const s = session;
    session = null;
    try {
      if (s.proc && !s.proc.killed) {
        s.proc.kill('SIGKILL');
      }
    } catch {
      // ignore
    }
    if (s.wavPath) {
      await fsp.unlink(s.wavPath).catch(() => {});
    }
    if (deleteOutput && s.outPath) {
      await fsp.unlink(s.outPath).catch(() => {});
    }
  };

  const spawnFfmpegForSession = () => {
    const args = buildFfmpegArgs({
      width: session.width,
      height: session.height,
      fps: session.fps,
      format: session.format,
      wavPath: session.wavPath,
      outPath: session.outPath
    });

    const proc = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    session.proc = proc;

    proc.stderr.on('data', (chunk) => {
      session.stderrTail = (session.stderrTail + chunk.toString('utf8')).slice(-4000);
    });

    proc.stdin.on('error', () => {
      // handled by proc exit / error
    });

    proc.on('error', async (err) => {
      sendJson({ type: 'error', message: `FFmpeg 启动失败: ${err.message}` });
      await cleanupSession(true);
      state = 'closed';
    });

    proc.on('exit', async (code, signal) => {
      if (!session) return;
      const current = session;
      session = null;
      if (current.wavPath) {
        await fsp.unlink(current.wavPath).catch(() => {});
      }

      if (current.cancelled) {
        await fsp.unlink(current.outPath).catch(() => {});
        sendJson({ type: 'cancelled' });
        state = 'idle';
        return;
      }

      if (code === 0 && fs.existsSync(current.outPath)) {
        const stat = await fsp.stat(current.outPath);
        sendJson({
          type: 'done',
          filename: path.basename(current.outPath),
          outPath: current.outPath,
          sizeBytes: stat.size,
          durationMs: Date.now() - current.startedAt
        });
      } else {
        await fsp.unlink(current.outPath).catch(() => {});
        sendJson({
          type: 'error',
          message: `FFmpeg 编码失败 (code=${code}, signal=${signal ?? 'none'}): ${current.stderrTail.slice(-500)}`
        });
      }
      state = 'idle';
    });
  };

  ws.on('message', async (data, isBinary) => {
    try {
      if (!isBinary) {
        const msg = JSON.parse(data.toString('utf8'));

        if (msg.type === 'cancel') {
          if (session) {
            session.cancelled = true;
            try {
              session.proc?.stdin?.end();
            } catch {
              // ignore
            }
            session.proc?.kill('SIGKILL');
          }
          return;
        }

        if (msg.type === 'start') {
          if (state !== 'idle') {
            sendJson({ type: 'error', message: '导出会话已在进行中' });
            return;
          }
          if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
            sendJson({ type: 'error', message: '未找到内置 FFmpeg 可执行文件，请检查依赖安装' });
            return;
          }

          const width = Number(msg.width) || 1080;
          const height = Number(msg.height) || 1920;
          const fps = Number(msg.fps) || 30;
          const totalFrames = Number(msg.totalFrames) || 1;
          const format = ['mov-alpha', 'mp4-green', 'mp4-black'].includes(msg.format)
            ? msg.format
            : 'mov-alpha';
          const ext = format === 'mov-alpha' ? 'mov' : 'mp4';
          const baseName = sanitizeBaseName(msg.filename);
          const outPath = uniqueOutputPath(baseName, ext);

          session = {
            width,
            height,
            fps,
            totalFrames,
            format,
            hasAudio: Boolean(msg.hasAudio),
            outPath,
            wavPath: null,
            proc: null,
            framesReceived: 0,
            expectedFrameBytes: width * height * 4,
            stderrTail: '',
            cancelled: false,
            startedAt: Date.now()
          };

          if (session.hasAudio) {
            state = 'awaiting_wav';
            sendJson({ type: 'ready_for_wav' });
          } else {
            spawnFfmpegForSession();
            state = 'streaming';
            sendJson({ type: 'ready' });
          }
          return;
        }

        if (msg.type === 'finish') {
          if (state === 'streaming' && session?.proc?.stdin) {
            state = 'finishing';
            session.proc.stdin.end();
          }
          return;
        }
        return;
      }

      // Binary payload
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);

      if (state === 'awaiting_wav' && session) {
        const tmpWav = path.join(
          os.tmpdir(),
          `tk-kbd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`
        );
        await fsp.writeFile(tmpWav, buf);
        session.wavPath = tmpWav;
        spawnFfmpegForSession();
        state = 'streaming';
        sendJson({ type: 'ready' });
        return;
      }

      if (state === 'streaming' && session?.proc?.stdin) {
        if (buf.byteLength !== session.expectedFrameBytes) {
          sendJson({
            type: 'error',
            message: `帧字节大小异常: 收到 ${buf.byteLength}, 期望 ${session.expectedFrameBytes}`
          });
          await cleanupSession(true);
          state = 'closed';
          return;
        }

        const frameIdx = session.framesReceived;
        session.framesReceived += 1;

        const canWrite = session.proc.stdin.write(buf);
        if (canWrite) {
          sendJson({ type: 'ack', frame: frameIdx });
        } else {
          session.proc.stdin.once('drain', () => {
            sendJson({ type: 'ack', frame: frameIdx });
          });
        }
      }
    } catch (err) {
      sendJson({ type: 'error', message: String(err) });
      await cleanupSession(true);
      state = 'closed';
    }
  });

  ws.on('close', () => {
    void cleanupSession(state !== 'finishing');
    state = 'closed';
  });
});

const SHOULD_OPEN = process.argv.includes('--open');

function openBrowser(url) {
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '', url], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  } else if (process.platform === 'darwin') {
    const child = spawn('open', [url], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  } else {
    const child = spawn('xdg-open', [url], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  }
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    const url = `http://localhost:${PORT}`;
    console.log(`[TikTok Keyboard Studio] 服务已在运行中: ${url}`);
    if (SHOULD_OPEN) {
      openBrowser(url);
    }
    process.exit(0);
  }
  console.error('[TikTok Keyboard Studio] 服务启动失败:', err);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`[TikTok Keyboard Studio] 服务已启动: ${url}`);
  console.log(`[TikTok Keyboard Studio] 导出输出目录: ${OUTPUT_DIR}`);
  if (SHOULD_OPEN) {
    openBrowser(url);
  }
});
