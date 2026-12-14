import React, { useState } from 'react';
import {
  BookmarkPlus,
  ChevronRight,
  Download,
  Film,
  FolderOpen,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX
} from 'lucide-react';
import { SFX_PRESET_LIST } from '../core/audioSynth.ts';
import { EFFECT_STYLE_LIST } from '../core/effects.ts';
import type { ExportProgress, ExportResult } from '../core/exporter.ts';
import { FONT_OPTIONS } from '../core/renderer.ts';
import { formatTimecode } from '../core/sequenceDsl.ts';
import { THEME_LIST } from '../core/themes.ts';
import type {
  ExportFormat,
  KeyboardStyleConfig,
  SfxConfig,
  SfxPresetId,
  UserPreset
} from '../core/types.ts';

export interface ExportFileEntry {
  filename: string;
  sizeBytes: number;
  mtimeMs: number;
}

export type StudioTab = 'sequence' | 'style' | 'audio' | 'export';

interface ControlPanelProps {
  activeTab: Exclude<StudioTab, 'sequence'>;
  styleConfig: KeyboardStyleConfig;
  sfxConfig: SfxConfig;
  totalDuration: number;
  exportFormat: ExportFormat;
  exportFilename: string;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
  lastExportResult: ExportResult | null;
  exportError: string | null;
  recentExports: ExportFileEntry[];
  serverOnline: boolean;
  presets: UserPreset[];
  onStyleChange: (patch: Partial<KeyboardStyleConfig>, previewEffect?: boolean) => void;
  onResetStyle: () => void;
  onPreviewEffect: () => void;
  onSfxChange: (patch: Partial<SfxConfig>) => void;
  onAuditionSfx: (presetId: SfxPresetId) => void;
  onApplyPreset: (preset: UserPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onExportFormatChange: (fmt: ExportFormat) => void;
  onExportFilenameChange: (name: string) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onOpenOutputFolder: () => void;
}

const HIGHLIGHT_SWATCHES = ['#FFFDF0', '#FFFFFF', '#25F4EE', '#FE2C55', '#FACC15', '#FF4FD8'];

const THEME_BADGE_COLORS: Record<string, string> = {
  'tiktok-dark-glow': '#181922',
  'frost-glass': '#e2e8f0',
  'neon-cyber': '#6d28d9',
  'christmas-festive': 'linear-gradient(135deg, #dc2626 50%, #15803d 50%)'
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  activeTab,
  styleConfig,
  sfxConfig,
  totalDuration,
  exportFormat,
  exportFilename,
  isExporting,
  exportProgress,
  lastExportResult,
  exportError,
  recentExports,
  serverOnline,
  presets,
  onStyleChange,
  onResetStyle,
  onPreviewEffect,
  onSfxChange,
  onAuditionSfx,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onExportFormatChange,
  onExportFilenameChange,
  onStartExport,
  onCancelExport,
  onOpenOutputFolder
}) => {
  const [presetNameInput, setPresetNameInput] = useState('');

  if (activeTab === 'style') {
    return (
      <div className="tab-pane">
        <div className="style-top-bar">
          <span style={{ fontWeight: 700, fontSize: 13 }}>效果预览</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-cyan" onClick={onPreviewEffect}>
              <Play size={12} /> 试看特效
            </button>
            <button type="button" className="btn btn-sm" onClick={onResetStyle}>
              <RotateCcw size={12} /> 重置
            </button>
          </div>
        </div>

        <div className="card-block">
          <div className="card-block-header">
            <span>皮肤</span>
          </div>
          <div className="grid-2" style={{ gap: 8 }}>
            {THEME_LIST.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`compact-card compact-card-minimal ${styleConfig.themeId === t.id ? 'active' : ''}`}
                onClick={() =>
                  onStyleChange(
                    {
                      themeId: t.id,
                      highlightColor: t.defaultHighlightColor,
                      keyOpacity: t.defaultKeyOpacity
                    },
                    true
                  )
                }
              >
                <div className="compact-card-title">
                  <span
                    className="color-dot"
                    style={{ background: THEME_BADGE_COLORS[t.id] ?? '#222' }}
                  />
                  <span>{t.name}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="card-block-header" style={{ marginTop: 4 }}>
            <span>点击特效</span>
          </div>
          <div className="grid-2" style={{ gap: 8 }}>
            {EFFECT_STYLE_LIST.map((ef) => (
              <button
                key={ef.id}
                type="button"
                className={`compact-card compact-card-minimal ${styleConfig.effectStyleId === ef.id ? 'active' : ''}`}
                onClick={() => onStyleChange({ effectStyleId: ef.id }, true)}
              >
                <div className="compact-card-title">{ef.name}</div>
              </button>
            ))}
          </div>

          <div className="pill-toggle-row">
            <label className={`pill-toggle ${styleConfig.showInputBox ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.showInputBox}
                onChange={(e) => onStyleChange({ showInputBox: e.target.checked }, false)}
              />
              <span>输入框</span>
            </label>
            <label className={`pill-toggle ${styleConfig.pressBounce ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.pressBounce}
                onChange={(e) => onStyleChange({ pressBounce: e.target.checked }, true)}
              />
              <span>弹跳</span>
            </label>
            <label className={`pill-toggle ${styleConfig.pulseRing ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.pulseRing}
                onChange={(e) => onStyleChange({ pulseRing: e.target.checked }, true)}
              />
              <span>脉冲环</span>
            </label>
            <label className={`pill-toggle ${styleConfig.entranceFade ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.entranceFade}
                onChange={(e) => onStyleChange({ entranceFade: e.target.checked }, false)}
              />
              <span>头尾淡入</span>
            </label>
          </div>
        </div>

        <div className="card-block">
          <div className="card-block-header">
            <span>高亮色与调节</span>
            <div className="swatch-row">
              {HIGHLIGHT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`swatch-btn ${styleConfig.highlightColor.toUpperCase() === hex ? 'active' : ''}`}
                  style={{ background: hex }}
                  onClick={() => onStyleChange({ highlightColor: hex }, true)}
                  aria-label={`选择高亮色 ${hex}`}
                />
              ))}
              <input
                type="color"
                value={styleConfig.highlightColor}
                onChange={(e) => onStyleChange({ highlightColor: e.target.value }, true)}
                style={{ width: 24, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                title="自定义颜色"
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="slider-row">
              <div className="slider-label-row">
                <span>位置 Y</span>
                <span className="slider-value">{Math.round(styleConfig.yRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.22}
                max={0.86}
                step={0.005}
                value={styleConfig.yRatio}
                onChange={(e) => onStyleChange({ yRatio: Number(e.target.value) }, false)}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>缩放</span>
                <span className="slider-value">{Math.round(styleConfig.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.1}
                step={0.01}
                value={styleConfig.scale}
                onChange={(e) => onStyleChange({ scale: Number(e.target.value) }, false)}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>发光</span>
                <span className="slider-value">{Math.round(styleConfig.glowIntensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={2.0}
                step={0.05}
                value={styleConfig.glowIntensity}
                onChange={(e) => onStyleChange({ glowIntensity: Number(e.target.value) }, true)}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>边框</span>
                <span className="slider-value">{styleConfig.borderWidth}px</span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                step={0.5}
                value={styleConfig.borderWidth}
                onChange={(e) => onStyleChange({ borderWidth: Number(e.target.value) }, true)}
              />
            </div>
          </div>
        </div>

        <details className="collapsible-box">
          <summary>
            <ChevronRight size={14} className="chevron-icon" />
            <span>更多设置</span>
          </summary>
          <div className="grid-2" style={{ paddingTop: 10 }}>
            <div className="slider-row">
              <div className="slider-label-row">
                <span>透明度</span>
                <span className="slider-value">{Math.round(styleConfig.keyOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.0}
                step={0.02}
                value={styleConfig.keyOpacity}
                onChange={(e) => onStyleChange({ keyOpacity: Number(e.target.value) }, false)}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>圆角</span>
                <span className="slider-value">{styleConfig.cornerRadius}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={30}
                step={1}
                value={styleConfig.cornerRadius}
                onChange={(e) => onStyleChange({ cornerRadius: Number(e.target.value) }, false)}
              />
            </div>

            <div className="slider-row" style={{ gridColumn: '1 / -1' }}>
              <div className="slider-label-row">
                <span>字体</span>
              </div>
              <select
                className="field-select"
                value={styleConfig.fontFamily}
                onChange={(e) => onStyleChange({ fontFamily: e.target.value }, false)}
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.label} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </details>
      </div>
    );
  }

  if (activeTab === 'audio') {
    return (
      <div className="tab-pane">
        <div className="card-block">
          <div className="card-block-header">
            <span>点击音效</span>
            <button
              type="button"
              className={`btn btn-sm ${sfxConfig.enabled ? 'btn-cyan' : ''}`}
              onClick={() => onSfxChange({ enabled: !sfxConfig.enabled })}
            >
              {sfxConfig.enabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              {sfxConfig.enabled ? '开启' : '静音'}
            </button>
          </div>

          <div className="grid-2" style={{ gap: 8 }}>
            {SFX_PRESET_LIST.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`compact-card compact-card-minimal ${sfxConfig.presetId === sp.id ? 'active' : ''}`}
                onClick={() => {
                  onSfxChange({ presetId: sp.id, enabled: true });
                  onAuditionSfx(sp.id);
                }}
              >
                <div className="compact-card-title">{sp.name}</div>
              </button>
            ))}
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>音量</span>
              <span className="slider-value">{Math.round(sfxConfig.volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              disabled={!sfxConfig.enabled}
              value={sfxConfig.volume}
              onChange={(e) => onSfxChange({ volume: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="card-block">
          <div className="card-block-header">
            <span>样式预设</span>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="field-input"
              placeholder="预设名..."
              value={presetNameInput}
              onChange={(e) => setPresetNameInput(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!presetNameInput.trim()}
              onClick={() => {
                onSavePreset(presetNameInput.trim());
                setPresetNameInput('');
              }}
            >
              <BookmarkPlus size={14} /> 保存
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {presets.map((p) => (
              <div key={p.id} className="export-item">
                <div className="export-name">{p.name}</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm btn-cyan" onClick={() => onApplyPreset(p)}>
                    套用
                  </button>
                  {!p.builtIn && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => onDeletePreset(p.id)}
                      title="删除预设"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Export Tab
  return (
    <div className="tab-pane">
      <div className="card-block">
        <div className="card-block-header">
          <span>导出格式</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            1080×1920 · 30fps · {formatTimecode(Math.max(0.5, totalDuration))}
          </span>
        </div>

        <div className="grid-3">
          <button
            type="button"
            className={`compact-card ${exportFormat === 'mov-alpha' ? 'active' : ''}`}
            onClick={() => onExportFormatChange('mov-alpha')}
          >
            <div className="compact-card-title">
              <span>透明 .MOV</span>
            </div>
            <div className="compact-card-desc">推荐 · 免抠</div>
          </button>

          <button
            type="button"
            className={`compact-card ${exportFormat === 'mp4-green' ? 'active' : ''}`}
            onClick={() => onExportFormatChange('mp4-green')}
          >
            <div className="compact-card-title">
              <span>绿幕 .MP4</span>
            </div>
            <div className="compact-card-desc">色度抠图</div>
          </button>

          <button
            type="button"
            className={`compact-card ${exportFormat === 'mp4-black' ? 'active' : ''}`}
            onClick={() => onExportFormatChange('mp4-black')}
          >
            <div className="compact-card-title">
              <span>纯黑 .MP4</span>
            </div>
            <div className="compact-card-desc">黑底叠加</div>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>文件名</span>
          <input
            type="text"
            className="field-input"
            value={exportFilename}
            onChange={(e) => onExportFilenameChange(e.target.value)}
            placeholder="抖音悬浮键盘素材"
          />
        </div>

        {!isExporting ? (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!serverOnline}
            onClick={onStartExport}
          >
            <Film size={16} />
            {serverOnline ? '导出视频' : '服务未连接'}
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span>
                {exportProgress?.phase === 'finalizing'
                  ? '封装中...'
                  : `${exportProgress?.frame ?? 0}/${exportProgress?.totalFrames ?? 0} 帧`}
              </span>
              <span className="slider-value">
                {exportProgress?.percent ?? 0}%
                {exportProgress && exportProgress.etaSec > 0.5 ? ` · ${Math.ceil(exportProgress.etaSec)}s` : ''}
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${exportProgress?.percent ?? 0}%` }} />
            </div>
            <button type="button" className="btn btn-danger" onClick={onCancelExport}>
              取消导出
            </button>
          </div>
        )}

        {exportError && <div className="error-box">{exportError}</div>}

        {lastExportResult && !isExporting && (
          <div className="export-success-box">
            <div style={{ fontWeight: 700, color: '#86efac' }}>
              已导出：{lastExportResult.filename}
            </div>
            <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
              {formatFileSize(lastExportResult.sizeBytes)} · {(lastExportResult.durationMs / 1000).toFixed(1)}s
            </div>
          </div>
        )}
      </div>

      <div className="card-block">
        <div className="card-block-header">
          <span>输出目录</span>
          <button type="button" className="btn btn-sm" onClick={onOpenOutputFolder}>
            <FolderOpen size={12} /> 打开文件夹
          </button>
        </div>

        {recentExports.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>暂无记录</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {recentExports.slice(0, 6).map((item) => (
              <div key={item.filename} className="export-item">
                <div style={{ minWidth: 0 }}>
                  <div className="export-name" title={item.filename}>
                    {item.filename}
                  </div>
                  <div className="export-meta">{formatFileSize(item.sizeBytes)}</div>
                </div>
                <a
                  className="btn btn-sm"
                  href={`/api/exports/${encodeURIComponent(item.filename)}`}
                  download={item.filename}
                  style={{ textDecoration: 'none' }}
                >
                  <Download size={12} /> 下载
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
