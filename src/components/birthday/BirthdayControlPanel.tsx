import React, { useState } from 'react';
import {
  BookmarkPlus,
  Download,
  Film,
  FolderOpen,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX
} from 'lucide-react';
import { SFX_PRESET_LIST } from '../../core/audioSynth.ts';
import { BIRTHDAY_COLOR_THEMES } from '../../core/birthday/birthdayRenderer.ts';
import type {
  BirthdayDateFormat,
  BirthdayDisplayMode,
  BirthdayPreset,
  BirthdayStyleConfig
} from '../../core/birthday/birthdayTypes.ts';
import type { ExportProgress, ExportResult } from '../../core/exporter.ts';
import { FONT_OPTIONS } from '../../core/renderer.ts';
import { formatTimecode } from '../../core/sequenceDsl.ts';
import type { ExportFormat, SfxConfig, SfxPresetId } from '../../core/types.ts';
import type { ExportFileEntry, StudioTab } from '../ControlPanel.tsx';

interface BirthdayControlPanelProps {
  activeTab: Exclude<StudioTab, 'sequence'>;
  styleConfig: BirthdayStyleConfig;
  sfxConfig: SfxConfig;
  totalDuration: number;
  isPreviewCollapsed: boolean;
  exportFormat: ExportFormat;
  exportFilename: string;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
  lastExportResult: ExportResult | null;
  exportError: string | null;
  recentExports: ExportFileEntry[];
  serverOnline: boolean;
  presets: BirthdayPreset[];
  onStyleChange: (patch: Partial<BirthdayStyleConfig>) => void;
  onResetStyle: () => void;
  onToggleCollapsePreview: () => void;
  onSfxChange: (patch: Partial<SfxConfig>) => void;
  onAuditionSfx: (presetId: SfxPresetId) => void;
  onApplyPreset: (preset: BirthdayPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onExportFormatChange: (fmt: ExportFormat) => void;
  onExportFilenameChange: (name: string) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onOpenOutputFolder: () => void;
}

const DISPLAY_MODE_LIST: Array<{ id: BirthdayDisplayMode; label: string }> = [
  { id: 'ymd', label: '年月日模式' },
  { id: 'md', label: '月日模式' },
  { id: 'ym', label: '年月模式' }
];

const DATE_FORMAT_LIST: Array<{ id: BirthdayDateFormat; label: string }> = [
  { id: 'en', label: '英文 (JAN 9 2020)' },
  { id: 'num', label: '数字 (2020 01 09)' }
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const BirthdayControlPanel: React.FC<BirthdayControlPanelProps> = ({
  activeTab,
  styleConfig,
  sfxConfig,
  totalDuration,
  isPreviewCollapsed,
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
  onToggleCollapsePreview,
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
          <span style={{ fontWeight: 700, fontSize: 13 }}>动效预览与外观</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-cyan" onClick={onToggleCollapsePreview}>
              <Play size={12} /> {isPreviewCollapsed ? '展开恢复' : '试看 OK 收起'}
            </button>
            <button type="button" className="btn btn-sm" onClick={onResetStyle}>
              <RotateCcw size={12} /> 重置
            </button>
          </div>
        </div>

        <div className="card-block">
          <div className="card-block-header">
            <span>展示模式与格式</span>
          </div>
          <div className="grid-3">
            {DISPLAY_MODE_LIST.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`compact-card compact-card-minimal ${styleConfig.displayMode === m.id ? 'active' : ''}`}
                onClick={() => onStyleChange({ displayMode: m.id })}
              >
                <div className="compact-card-title">{m.label}</div>
              </button>
            ))}
          </div>

          <div className="card-block-header" style={{ marginTop: 4 }}>
            <span>文字格式</span>
          </div>
          <div className="grid-2">
            {DATE_FORMAT_LIST.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`compact-card compact-card-minimal ${styleConfig.dateFormat === f.id ? 'active' : ''}`}
                onClick={() => onStyleChange({ dateFormat: f.id })}
              >
                <div className="compact-card-title">{f.label}</div>
              </button>
            ))}
          </div>

          <div className="pill-toggle-row">
            <label className={`pill-toggle ${styleConfig.showOkButton ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.showOkButton}
                onChange={(e) => onStyleChange({ showOkButton: e.target.checked })}
              />
              <span>显示 OK 按钮</span>
            </label>
            <label className={`pill-toggle ${styleConfig.entranceFade ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.entranceFade}
                onChange={(e) => onStyleChange({ entranceFade: e.target.checked })}
              />
              <span>头尾淡入</span>
            </label>
          </div>
        </div>

        <div className="card-block">
          <div className="card-block-header">
            <span>配色主题</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: 'var(--text-secondary)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>主色</span>
                <input
                  type="color"
                  value={styleConfig.accentColor}
                  onChange={(e) => onStyleChange({ accentColor: e.target.value, colorThemeId: 'custom' })}
                  style={{ width: 22, height: 20, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>底色</span>
                <input
                  type="color"
                  value={styleConfig.barBgColor}
                  onChange={(e) => onStyleChange({ barBgColor: e.target.value, colorThemeId: 'custom' })}
                  style={{ width: 22, height: 20, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>文字</span>
                <input
                  type="color"
                  value={styleConfig.textColor}
                  onChange={(e) => onStyleChange({ textColor: e.target.value, colorThemeId: 'custom' })}
                  style={{ width: 22, height: 20, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </label>
            </div>
          </div>

          <div className="grid-3">
            {BIRTHDAY_COLOR_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`compact-card compact-card-minimal ${styleConfig.colorThemeId === t.id ? 'active' : ''}`}
                onClick={() =>
                  onStyleChange({
                    colorThemeId: t.id,
                    accentColor: t.accentColor,
                    barBgColor: t.barBgColor,
                    textColor: t.textColor,
                    symbolColor: t.symbolColor
                  })
                }
              >
                <div className="compact-card-title">
                  <span
                    className="color-dot"
                    style={{
                      background:
                        t.id === 'christmas-classic'
                          ? 'linear-gradient(135deg, #c82333 50%, #15803d 50%)'
                          : t.accentColor
                    }}
                  />
                  <span>{t.name}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="grid-2" style={{ marginTop: 4 }}>
            <div className="slider-row">
              <div className="slider-label-row">
                <span>输入框位置 Y</span>
                <span className="slider-value">{Math.round(styleConfig.pickerYRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.12}
                max={0.85}
                step={0.005}
                value={styleConfig.pickerYRatio}
                onChange={(e) => onStyleChange({ pickerYRatio: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>OK 按钮位置 Y</span>
                <span className="slider-value">
                  {styleConfig.showOkButton ? `${Math.round(styleConfig.okYRatio * 100)}%` : '已隐藏'}
                </span>
              </div>
              <input
                type="range"
                min={0.18}
                max={0.90}
                step={0.005}
                disabled={!styleConfig.showOkButton}
                value={styleConfig.okYRatio}
                onChange={(e) => onStyleChange({ okYRatio: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>整体缩放</span>
                <span className="slider-value">{Math.round(styleConfig.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.15}
                step={0.01}
                value={styleConfig.scale}
                onChange={(e) => onStyleChange({ scale: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>圆角大小</span>
                <span className="slider-value">{styleConfig.cornerRadius}px</span>
              </div>
              <input
                type="range"
                min={24}
                max={88}
                step={2}
                value={styleConfig.cornerRadius}
                onChange={(e) => onStyleChange({ cornerRadius: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>收起耗时</span>
                <span className="slider-value">{styleConfig.collapseDuration.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1.2}
                step={0.05}
                value={styleConfig.collapseDuration}
                onChange={(e) => onStyleChange({ collapseDuration: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>字体</span>
              </div>
              <select
                className="field-select"
                value={styleConfig.fontFamily}
                onChange={(e) => onStyleChange({ fontFamily: e.target.value })}
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.label} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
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

          <div className="grid-3">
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
            <span>生日预设</span>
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

  // Export tab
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
            placeholder="抖音生日选择素材"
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
