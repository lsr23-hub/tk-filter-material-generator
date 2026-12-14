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
import type { ExportProgress, ExportResult } from '../../core/exporter.ts';
import { PROGRESS_SFX_PRESET_LIST } from '../../core/progress/progressAudio.ts';
import {
  PROGRESS_GRADIENT_PRESETS,
  PURE_IMAGE_MAX_SIZE,
  PURE_IMAGE_MIN_SIZE
} from '../../core/progress/progressRenderer.ts';
import type {
  ProgressChristmasVariant,
  ProgressPreset,
  ProgressSfxConfig,
  ProgressSfxPresetId,
  ProgressStyleConfig,
  ProgressTickLabelMode
} from '../../core/progress/progressTypes.ts';
import { FONT_OPTIONS } from '../../core/renderer.ts';
import { formatTimecode } from '../../core/sequenceDsl.ts';
import type { ExportFormat } from '../../core/types.ts';
import type { ExportFileEntry, StudioTab } from '../ControlPanel.tsx';

interface ProgressControlPanelProps {
  activeTab: Exclude<StudioTab, 'sequence'>;
  styleConfig: ProgressStyleConfig;
  sfxConfig: ProgressSfxConfig;
  totalDuration: number;
  exportFormat: ExportFormat;
  exportFilename: string;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
  lastExportResult: ExportResult | null;
  exportError: string | null;
  recentExports: ExportFileEntry[];
  serverOnline: boolean;
  presets: ProgressPreset[];
  onStyleChange: (patch: Partial<ProgressStyleConfig>) => void;
  onResetStyle: () => void;
  onPreviewPlay: () => void;
  onSfxChange: (patch: Partial<ProgressSfxConfig>) => void;
  onAuditionSfx: (presetId: ProgressSfxPresetId) => void;
  onApplyPreset: (preset: ProgressPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onExportFormatChange: (fmt: ExportFormat) => void;
  onExportFilenameChange: (name: string) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onOpenOutputFolder: () => void;
}

const SOLID_COLOR_SWATCHES = ['#FE2C55', '#25F4EE', '#22C55E', '#FACC15', '#8B5CF6', '#FFFFFF'];

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ProgressControlPanel: React.FC<ProgressControlPanelProps> = ({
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
  onPreviewPlay,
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
          <span style={{ fontWeight: 700, fontSize: 13 }}>外观与颜色</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-cyan" onClick={onPreviewPlay}>
              <Play size={12} /> 播放预览
            </button>
            <button type="button" className="btn btn-sm" onClick={onResetStyle}>
              <RotateCcw size={12} /> 重置
            </button>
          </div>
        </div>

        {/* Color & Gradient */}
        <div className="card-block">
          <div className="card-block-header">
            <span>进度条颜色</span>
            <div className="segmented" role="group" aria-label="填充模式">
              <button
                type="button"
                className={styleConfig.fillMode === 'solid' ? 'active' : ''}
                onClick={() => onStyleChange({ fillMode: 'solid' })}
              >
                纯色
              </button>
              <button
                type="button"
                className={styleConfig.fillMode === 'gradient' ? 'active' : ''}
                onClick={() => onStyleChange({ fillMode: 'gradient' })}
              >
                渐变色
              </button>
              <button
                type="button"
                className={styleConfig.fillMode === 'christmas' ? 'active' : ''}
                onClick={() =>
                  onStyleChange({
                    fillMode: 'christmas',
                    christmasVariant: styleConfig.christmasVariant ?? 'candy-cane'
                  })
                }
              >
                圣诞主题
              </button>
            </div>
          </div>

          {styleConfig.fillMode === 'solid' ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>填充色</span>
              <div className="swatch-row">
                {SOLID_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`swatch-btn ${styleConfig.fillColor.toUpperCase() === hex ? 'active' : ''}`}
                    style={{ background: hex }}
                    onClick={() => onStyleChange({ fillColor: hex })}
                    aria-label={`选择颜色 ${hex}`}
                  />
                ))}
                <input
                  type="color"
                  value={styleConfig.fillColor}
                  onChange={(e) => onStyleChange({ fillColor: e.target.value })}
                  style={{ width: 24, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  title="自定义纯色"
                />
              </div>
            </div>
          ) : styleConfig.fillMode === 'christmas' ? (
            <>
              <div className="grid-2">
                {(
                  [
                    {
                      id: 'candy-cane',
                      name: '拐杖糖红白斜纹',
                      bg: 'repeating-linear-gradient(135deg, #dc2626 0px, #dc2626 8px, #fff9f2 8px, #fff9f2 16px)'
                    },
                    {
                      id: 'festive-gradient',
                      name: '松绿暖金圣诞渐变',
                      bg: 'linear-gradient(90deg, #15803d, #facc15, #dc2626)'
                    }
                  ] as Array<{ id: ProgressChristmasVariant; name: string; bg: string }>
                ).map((cv) => (
                  <button
                    key={cv.id}
                    type="button"
                    className={`compact-card ${(styleConfig.christmasVariant ?? 'candy-cane') === cv.id ? 'active' : ''}`}
                    onClick={() => onStyleChange({ christmasVariant: cv.id })}
                  >
                    <div className="compact-card-title">{cv.name}</div>
                    <div className="gradient-swatch-bar" style={{ background: cv.bg }} />
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                已自动启用：管顶积雪帽、圣诞红金挂球指示头、命中刻度雪花星光点缀
              </div>
            </>
          ) : (
            <>
              <div className="tick-mode-bar" style={{ marginBottom: 4 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
              标签模式
            </span>
            <div className="segmented" role="group" aria-label="刻度标签模式">
              {(
                [
                  { id: 'text', label: '纯文字' },
                  { id: 'text-image', label: '文字+图片' },
                  { id: 'image', label: '纯图片' }
                ] as Array<{ id: ProgressTickLabelMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={styleConfig.tickLabelMode === m.id ? 'active' : ''}
                  onClick={() => onStyleChange({ tickLabelMode: m.id })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2">
                {PROGRESS_GRADIENT_PRESETS.map((gp) => {
                  const bg = gp.useMid
                    ? `linear-gradient(90deg, ${gp.startColor}, ${gp.midColor}, ${gp.endColor})`
                    : `linear-gradient(90deg, ${gp.startColor}, ${gp.endColor})`;
                  return (
                    <button
                      key={gp.id}
                      type="button"
                      className={`compact-card ${styleConfig.gradientPresetId === gp.id ? 'active' : ''}`}
                      onClick={() =>
                        onStyleChange({
                          gradientPresetId: gp.id,
                          gradientStartColor: gp.startColor,
                          gradientMidColor: gp.midColor,
                          gradientUseMid: gp.useMid,
                          gradientEndColor: gp.endColor
                        })
                      }
                    >
                      <div className="compact-card-title">{gp.name}</div>
                      <div className="gradient-swatch-bar" style={{ background: bg }} />
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>底部色</span>
                  <input
                    type="color"
                    value={styleConfig.gradientStartColor}
                    onChange={(e) =>
                      onStyleChange({ gradientStartColor: e.target.value, gradientPresetId: 'custom' })
                    }
                    style={{ width: 24, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={styleConfig.gradientUseMid}
                    onChange={(e) =>
                      onStyleChange({ gradientUseMid: e.target.checked, gradientPresetId: 'custom' })
                    }
                    style={{ accentColor: 'var(--cyan)', margin: 0 }}
                  />
                  <span>中间色</span>
                  <input
                    type="color"
                    disabled={!styleConfig.gradientUseMid}
                    value={styleConfig.gradientMidColor}
                    onChange={(e) =>
                      onStyleChange({ gradientMidColor: e.target.value, gradientPresetId: 'custom' })
                    }
                    style={{ width: 24, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>顶部色</span>
                  <input
                    type="color"
                    value={styleConfig.gradientEndColor}
                    onChange={(e) =>
                      onStyleChange({ gradientEndColor: e.target.value, gradientPresetId: 'custom' })
                    }
                    style={{ width: 24, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                </label>
              </div>
            </>
          )}
        </div>

        {/* Toggles */}
        <div className="card-block">
          <div className="card-block-header">
            <span>动态与显示选项</span>
          </div>
          <div className="pill-toggle-row">
            <label className={`pill-toggle ${styleConfig.showBulbHead ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.showBulbHead}
                onChange={(e) => onStyleChange({ showBulbHead: e.target.checked })}
              />
              <span>顶部圆点</span>
            </label>
            <label className={`pill-toggle ${styleConfig.showTicks ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.showTicks}
                onChange={(e) => onStyleChange({ showTicks: e.target.checked })}
              />
              <span>显示刻度</span>
            </label>
            <label className={`pill-toggle ${styleConfig.highlightActiveTick ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.highlightActiveTick}
                onChange={(e) => onStyleChange({ highlightActiveTick: e.target.checked })}
              />
              <span>命中高亮</span>
            </label>
            <label className={`pill-toggle ${styleConfig.endPulse ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.endPulse}
                onChange={(e) => onStyleChange({ endPulse: e.target.checked })}
              />
              <span>终点脉冲</span>
            </label>
            <label className={`pill-toggle ${styleConfig.showPercentReadout ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={styleConfig.showPercentReadout}
                onChange={(e) => onStyleChange({ showPercentReadout: e.target.checked })}
              />
              <span>显示百分比</span>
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

        {/* Geometry & Typography */}
        <div className="card-block">
          <div className="card-block-header">
            <span>尺寸与标签外观</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: 'var(--text-secondary)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>外框</span>
                <input
                  type="color"
                  value={styleConfig.borderColor}
                  onChange={(e) => onStyleChange({ borderColor: e.target.value })}
                  style={{ width: 22, height: 20, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>文字</span>
                <input
                  type="color"
                  value={styleConfig.tickTextColor}
                  onChange={(e) => onStyleChange({ tickTextColor: e.target.value })}
                  style={{ width: 22, height: 20, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </label>
            </div>
          </div>

          <div className="tick-mode-bar" style={{ marginBottom: 4 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
              标签模式
            </span>
            <div className="segmented" role="group" aria-label="刻度标签模式">
              {(
                [
                  { id: 'text', label: '纯文字' },
                  { id: 'text-image', label: '文字+图片' },
                  { id: 'image', label: '纯图片' }
                ] as Array<{ id: ProgressTickLabelMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={styleConfig.tickLabelMode === m.id ? 'active' : ''}
                  onClick={() => onStyleChange({ tickLabelMode: m.id })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2">
            <div className="slider-row">
              <div className="slider-label-row">
                <span>位置 X</span>
                <span className="slider-value">{Math.round(styleConfig.xRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.22}
                max={0.84}
                step={0.005}
                value={styleConfig.xRatio}
                onChange={(e) => onStyleChange({ xRatio: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>位置 Y</span>
                <span className="slider-value">{Math.round(styleConfig.yRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.22}
                max={0.78}
                step={0.005}
                value={styleConfig.yRatio}
                onChange={(e) => onStyleChange({ yRatio: Number(e.target.value) })}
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
                max={1.2}
                step={0.01}
                value={styleConfig.scale}
                onChange={(e) => onStyleChange({ scale: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>进度条高度</span>
                <span className="slider-value">{styleConfig.barHeight}px</span>
              </div>
              <input
                type="range"
                min={520}
                max={1280}
                step={10}
                value={styleConfig.barHeight}
                onChange={(e) => onStyleChange({ barHeight: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>管身宽度</span>
                <span className="slider-value">{styleConfig.tubeWidth}px</span>
              </div>
              <input
                type="range"
                min={44}
                max={110}
                step={2}
                value={styleConfig.tubeWidth}
                onChange={(e) => onStyleChange({ tubeWidth: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>外框粗细</span>
                <span className="slider-value">{styleConfig.borderWidth}px</span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                step={0.5}
                value={styleConfig.borderWidth}
                onChange={(e) => onStyleChange({ borderWidth: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>管底暗度</span>
                <span className="slider-value">{Math.round(styleConfig.tubeBgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.65}
                step={0.02}
                value={styleConfig.tubeBgOpacity}
                onChange={(e) => onStyleChange({ tubeBgOpacity: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>文字字号</span>
                <span className="slider-value">{styleConfig.tickFontSize}px</span>
              </div>
              <input
                type="range"
                min={20}
                max={48}
                step={1}
                value={styleConfig.tickFontSize}
                onChange={(e) => onStyleChange({ tickFontSize: Number(e.target.value) })}
              />
            </div>

            {styleConfig.tickLabelMode === 'image' ? (
              <div className="slider-row">
                <div className="slider-label-row">
                  <span>纯图片大小</span>
                  <span className="slider-value">{styleConfig.tickPureImageSize}px</span>
                </div>
                <input
                  type="range"
                  min={PURE_IMAGE_MIN_SIZE}
                  max={PURE_IMAGE_MAX_SIZE}
                  step={4}
                  value={styleConfig.tickPureImageSize}
                  onChange={(e) => onStyleChange({ tickPureImageSize: Number(e.target.value) })}
                />
              </div>
            ) : styleConfig.tickLabelMode === 'text-image' ? (
              <div className="slider-row">
                <div className="slider-label-row">
                  <span>图片标签大小</span>
                  <span className="slider-value">{styleConfig.tickImageSize}px</span>
                </div>
                <input
                  type="range"
                  min={44}
                  max={140}
                  step={2}
                  value={styleConfig.tickImageSize}
                  onChange={(e) => onStyleChange({ tickImageSize: Number(e.target.value) })}
                />
              </div>
            ) : null}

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
            <span>进度条音效</span>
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
            {PROGRESS_SFX_PRESET_LIST.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`compact-card compact-card-minimal ${sfxConfig.presetId === sp.id ? 'active' : ''}`}
                onClick={() => {
                  onSfxChange({ presetId: sp.id, enabled: true });
                  onAuditionSfx(sp.id);
                }}
                title={sp.description}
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
            <span>进度条预设</span>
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
            placeholder="抖音进度条素材"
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
