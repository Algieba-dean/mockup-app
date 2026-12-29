import React, { useRef, useState } from 'react';
import { ChevronDown, Sparkles, RotateCcw, Plus, Trash2, Frame, Smartphone, Type } from 'lucide-react';
import marbleBg from '../assets/white_marble_bg.jpg';
import grainBg from '../assets/minimal_grain_bg.jpg';
import type { DeviceInstance } from '../utils/canvasManager';
import { extractPaletteFromImage } from '../utils/canvasManager';
import { getMessages, formatMessage } from '../i18n';

const m = getMessages().rightPanel;
const appMsg = getMessages().app;

const TITLE_BOX_WIDTH = 1082;
const TITLE_MAX_LINES = 3;
const SUBTITLE_BOX_WIDTH = 1002;
const SUBTITLE_MAX_LINES = 4;

const estimateRecommendedMaxChars = (fontSize: number, boxWidth: number, maxLines: number): number => {
  const avgCharWidth = fontSize * 0.6;
  const charsPerLine = Math.max(1, Math.floor(boxWidth / avgCharWidth));
  return charsPerLine * maxLines;
};

const CollapsibleSection: React.FC<{
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="inspector-section">
      <button
        type="button"
        className="inspector-section-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>{title}</span>
        <ChevronDown
          size={14}
          style={{
            transition: 'transform 0.16s ease',
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
          }}
        />
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '12px' }}>
          {children}
        </div>
      )}
    </div>
  );
};

const SliderField: React.FC<{
  id: string;
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  onReset?: () => void;
}> = ({ id, label, value, displayValue, min, max, step = 1, onChange, onReset }) => (
  <div className="ds-input-group">
    <label className="ds-label" htmlFor={id} title={onReset ? m.doubleClickResetHint : undefined}>
      <span>{label}</span>
      <span className="ds-label-value">{displayValue}</span>
    </label>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      onDoubleClick={onReset}
      title={onReset ? m.doubleClickResetHint : undefined}
      style={{ width: '100%' }}
    />
  </div>
);

const SwitchField: React.FC<{
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ id, label, checked, onChange }) => (
  <label className="ds-switch-row" htmlFor={id}>
    <span className="ds-switch-label">{label}</span>
    <input
      id={id}
      type="checkbox"
      className="ds-switch"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  </label>
);

const ColorPickerRow: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}> = ({ value, onChange, placeholder = '#000000' }) => (
  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
    <input
      type="color"
      value={value.startsWith('#') && value.length === 7 ? value : '#000000'}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: '32px',
        height: '32px',
        padding: 0,
        border: '1px solid var(--border-primary)',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'transparent',
        cursor: 'pointer',
        flexShrink: 0,
      }}
    />
    <input
      type="text"
      className="ds-input"
      style={{ height: '32px', fontVariantNumeric: 'tabular-nums' }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  </div>
);

export type InspectorTab = 'canvas' | 'device' | 'text';

interface PageUpdateFields {
  bgType?: 'solid' | 'gradient' | 'image' | 'panoramic';
  bgColor?: string;
  bgGradient?: string[];
  bgImageSrc?: string;
  bgImageScale?: number;
  bgBlur?: number;
  showFrostedGlass?: boolean;
  devices?: DeviceInstance[];
}

interface RightPropertiesPanelProps {
  activeTool: string;
  inspectorTab?: InspectorTab;
  setInspectorTab?: (tab: InspectorTab) => void;
  updatePageBackground?: (fields: PageUpdateFields, options?: { coalesceKey?: string }) => void;
  bgType: 'solid' | 'gradient' | 'image' | 'panoramic';
  setBgType: (type: 'solid' | 'gradient' | 'image' | 'panoramic') => void;
  bgColor: string;
  setBgColor: (color: string) => void;
  setBgGradient: (grad: string[]) => void;
  bgImageSrc?: string;
  setBgImageSrc: (src: string) => void;
  bgImageScale?: number;
  setBgImageScale?: (scale: number) => void;
  bgBlur: number;
  setBgBlur: (blur: number) => void;
  showFrostedGlass: boolean;
  setShowFrostedGlass: (show: boolean) => void;
  devices: DeviceInstance[];
  setDevices: (devices: DeviceInstance[], options?: { coalesceKey?: string }) => void;
  screenshots: string[];
  activeDeviceIndex?: number;
  setActiveDeviceIndex?: (idx: number) => void;
  titleText: string;
  setTitleText: (text: string) => void;
  subtitleText: string;
  setSubtitleText: (text: string) => void;
  titleFontSize: number;
  setTitleFontSize: (size: number) => void;
  subtitleFontSize: number;
  setSubtitleFontSize: (size: number) => void;
  titleFontFamily: string;
  setTitleFontFamily: (font: string) => void;
  subtitleFontFamily: string;
  setSubtitleFontFamily: (font: string) => void;
  textAlign?: 'left' | 'center' | 'right';
  setTextAlign?: (align: 'left' | 'center' | 'right') => void;
  customTextColor?: string;
  setCustomTextColor?: (color: string | undefined) => void;
  textOnTop?: boolean;
  setTextOnTop?: (onTop: boolean) => void;
  hasTextTransform?: boolean;
  onResetTextTransform?: () => void;
  collapsed?: boolean;
  hasIconImage?: boolean;
  iconSourceDataUrl?: string | null;
  iconPadding?: number;
  setIconPadding?: (v: number) => void;
  iconPaddingY?: number;
  setIconPaddingY?: (v: number) => void;
  iconBgColor?: string;
  setIconBgColor?: (v: string) => void;
  iconHasAlpha?: boolean;
  iconForegroundScale?: number;
  setIconForegroundScale?: (v: number) => void;
  iconLimit?:number;
  iconContentScale?: number;
  setIconContentScale?: (v: number) => void;
  iconBgMode?: 'solid' | 'gradient';
  setIconBgMode?: (v: 'solid' | 'gradient') => void;
  iconBgGradient?: [string, string];
  setIconBgGradient?: (v: [string, string]) => void;
  onSaveIconHistory?: () => void;
  layout?: 'text-top' | 'text-bottom' | 'full-device';
  setLayout?: (layout: 'text-top' | 'text-bottom' | 'full-device') => void;
  showGlassReflection?: boolean;
  setShowGlassReflection?: (show: boolean) => void;
  showStatusBar?: boolean;
  setShowStatusBar?: (show: boolean) => void;
  shadowPreset?: 'none' | 'soft' | 'premium';
  setShadowPreset?: (preset: 'none' | 'soft' | 'premium') => void;
  showToast?: (msg: string, action?: { label: string; onClick: () => void }) => void;
  onUndoLastAction?: () => void;
}

export const RightPropertiesPanel: React.FC<RightPropertiesPanelProps> = ({
  activeTool,
  inspectorTab: controlledTab,
  setInspectorTab: setControlledTab,
  updatePageBackground,
  bgType,
  setBgType,
  bgColor,
  setBgColor,
  setBgGradient,
  bgImageSrc,
  setBgImageSrc,
  bgImageScale = 1,
  setBgImageScale,
  bgBlur,
  setBgBlur,
  showFrostedGlass,
  setShowFrostedGlass,
  devices = [],
  setDevices,
  screenshots = [],
  activeDeviceIndex: controlledDeviceIndex,
  setActiveDeviceIndex: setControlledDeviceIndex,
  titleText,
  setTitleText,
  subtitleText,
  setSubtitleText,
  titleFontSize,
  setTitleFontSize,
  subtitleFontSize,
  setSubtitleFontSize,
  titleFontFamily,
  setTitleFontFamily,
  subtitleFontFamily,
  setSubtitleFontFamily,
  textAlign = 'center',
  setTextAlign,
  customTextColor,
  setCustomTextColor,
  textOnTop = true,
  setTextOnTop,
  hasTextTransform = false,
  onResetTextTransform,
  collapsed = false,
  hasIconImage = false,
  iconSourceDataUrl = null,
  iconPadding = 0.12,
  setIconPadding,
  iconPaddingY = 0.12,
  setIconPaddingY,
  iconBgColor = '#f5f5f4',
  setIconBgColor,
  iconHasAlpha = false,
  iconForegroundScale = 0.8,
  setIconForegroundScale,
  iconLimit=2, iconContentScale = 1,
  setIconContentScale,
  iconBgMode = 'solid',
  setIconBgMode,
  iconBgGradient = ['#f5f5f4', '#e5e5e4'],
  setIconBgGradient,
  onSaveIconHistory,
  layout = 'text-top',
  setLayout,
  showGlassReflection = true,
  setShowGlassReflection,
  showStatusBar = true,
  setShowStatusBar,
  shadowPreset = 'premium',
  setShadowPreset,
  showToast,
  onUndoLastAction,
}) => {
  const bgPresets = ['#ffffff', '#f5f5f4', '#e5e5e4', '#cbd5e1', '#64748b', '#27272a', '#18181b', '#0a0a0a'];
  const gradientPresets = [
    { name: m.gradientPresets.charcoal, colors: ['#1f2937', '#0f172a'] },
    { name: m.gradientPresets.sand, colors: ['#f5f5f4', '#e5e5e4'] },
    { name: m.gradientPresets.silk, colors: ['#ffffff', '#dbeafe'] },
    { name: m.gradientPresets.mist, colors: ['#f8fafc', '#e2e8f0'] },
  ];

  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const [internalDeviceIndex, setInternalDeviceIndex] = useState<number>(0);
  const [internalTab, setInternalTab] = useState<InspectorTab>('canvas');

  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = setControlledTab ?? setInternalTab;
  const activeDeviceIndex = controlledDeviceIndex ?? internalDeviceIndex;
  const setActiveDeviceIndex = setControlledDeviceIndex ?? setInternalDeviceIndex;

  const activeDevice = devices[activeDeviceIndex] || devices[0];

  const updateActiveDevice = (fields: Partial<DeviceInstance>, options?: { coalesceKey?: string }) => {
    const idx = devices[activeDeviceIndex] ? activeDeviceIndex : 0;
    setDevices(devices.map((dev, i) => (i === idx ? { ...dev, ...fields } : dev)), options);
  };

  const applyPresetLayout = (presetType: 'single' | 'double' | 'skew') => {
    if (presetType === 'single') {
      setDevices([{
        id: 'dev-1',
        deviceModel: 'iphone_16_pro_light',
        screenshotSrc: devices[0]?.screenshotSrc || screenshots[0],
        angle: 0, skewX: 0, scale: 1.28, offsetX: 0, offsetY: 60, screenshotScale: 1.05, screenshotOffsetY: 25,
      }]);
    } else if (presetType === 'double') {
      setDevices([
        { id: 'dev-1', deviceModel: 'iphone_16_pro', screenshotSrc: devices[0]?.screenshotSrc || screenshots[0], angle: -5, skewX: 0, scale: 0.82, offsetX: -180, offsetY: 150 },
        { id: 'dev-2', deviceModel: 'iphone_16_pro_light', screenshotSrc: devices[1]?.screenshotSrc || screenshots[0], angle: 5, skewX: 0, scale: 0.82, offsetX: 180, offsetY: 150 },
      ]);
    } else {
      setDevices([{
        id: 'dev-1',
        deviceModel: 'iphone_16_pro',
        screenshotSrc: devices[0]?.screenshotSrc || screenshots[0],
        angle: 12, skewX: -5, scale: 0.88, offsetX: 0, offsetY: 120,
      }]);
    }
    setActiveDeviceIndex(0);
  };

  const handleCustomBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result && typeof event.target.result === 'string') {
          if (updatePageBackground) {
            updatePageBackground({ bgImageSrc: event.target.result, bgImageScale: 1 });
          } else {
            setBgImageSrc(event.target.result);
            setBgImageScale?.(1);
          }
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const addDevice = () => {
    const newDev: DeviceInstance = {
      id: `dev-${Date.now()}`,
      deviceModel: 'iphone_16_pro',
      screenshotSrc: screenshots[0],
      angle: 0, skewX: 0, scale: 0.8,
      offsetX: devices.length * 40, offsetY: 100,
      screenshotScale: 1.0, screenshotOffsetY: 0,
    };
    setDevices([...devices, newDev]);
    setActiveDeviceIndex(devices.length);
  };

  const deleteDevice = (index: number) => {
    if (devices.length <= 1) return;
    setDevices(devices.filter((_, i) => i !== index));
    setActiveDeviceIndex(Math.max(0, index - 1));
    showToast?.(`已删除设备 ${index + 1}`, onUndoLastAction ? { label: '撤销', onClick: onUndoLastAction } : undefined);
  };

  const handleSmartColorExtract = async () => {
    const activeScreenshot = activeDevice?.screenshotSrc || devices.find((d) => d.screenshotSrc)?.screenshotSrc || screenshots[0];
    if (!activeScreenshot) {
      showToast?.('请先上传或绑定内屏截图');
      return;
    }
    try {
      const [c1, c2] = await extractPaletteFromImage(activeScreenshot);
      if (updatePageBackground) {
        updatePageBackground({ bgType: 'gradient', bgGradient: [c1, c2] });
      } else {
        setBgType('gradient');
        setBgGradient([c1, c2]);
      }
      showToast?.('已自动提取主色并应用渐变背景');
    } catch {
      showToast?.('色彩提取失败，请重试');
    }
  };

  const handleIconSmartColorExtract = async () => {
    const source = iconSourceDataUrl || devices.find((d) => d.screenshotSrc)?.screenshotSrc || screenshots[0];
    if (!source) {
      showToast?.('请先上传图标原图');
      return;
    }
    try {
      const [c1, c2] = await extractPaletteFromImage(source);
      setIconBgMode?.('gradient');
      setIconBgGradient?.([c1, c2]);
      showToast?.('已自动提取主色并应用渐变背景');
    } catch {
      showToast?.('色彩提取失败，请重试');
    }
  };

  const titleOverLimit = titleText.length > estimateRecommendedMaxChars(titleFontSize, TITLE_BOX_WIDTH, TITLE_MAX_LINES);
  const subtitleOverLimit = subtitleText.length > estimateRecommendedMaxChars(subtitleFontSize, SUBTITLE_BOX_WIDTH, SUBTITLE_MAX_LINES);

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {activeTool === 'screenshots' ? (
        <>
          {/* Context-aware sticky inspector tabs */}
          <div className="sidebar-sticky-tabs">
            <div className="ds-segmented" role="tablist" aria-label="属性面板">
              <button
                role="tab"
                aria-selected={activeTab === 'canvas'}
                className={`ds-segmented-item ${activeTab === 'canvas' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('canvas')}
              >
                <Frame size={13} />
                <span>画布</span>
              </button>
              <button
                role="tab"
                aria-selected={activeTab === 'device'}
                className={`ds-segmented-item ${activeTab === 'device' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('device')}
              >
                <Smartphone size={13} />
                <span>设备</span>
              </button>
              <button
                role="tab"
                aria-selected={activeTab === 'text'}
                className={`ds-segmented-item ${activeTab === 'text' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('text')}
              >
                <Type size={13} />
                <span>文字</span>
              </button>
            </div>
          </div>

          <div className="sidebar-content" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* TAB 1: CANVAS */}
            {activeTab === 'canvas' && (
              <>
                <div className="ds-input-group">
                  <label className="ds-label">{m.templateLayout}</label>
                  <div className="ds-segmented">
                    <button
                      type="button"
                      className={`ds-segmented-item ${layout === 'text-top' ? 'is-active' : ''}`}
                      onClick={() => setLayout?.('text-top')}
                    >
                      {m.textTop}
                    </button>
                    <button
                      type="button"
                      className={`ds-segmented-item ${layout === 'text-bottom' ? 'is-active' : ''}`}
                      onClick={() => setLayout?.('text-bottom')}
                    >
                      {m.textBottom}
                    </button>
                    <button
                      type="button"
                      className={`ds-segmented-item ${layout === 'full-device' ? 'is-active' : ''}`}
                      onClick={() => setLayout?.('full-device')}
                    >
                      {m.fullDevice}
                    </button>
                  </div>
                </div>

                <div className="ds-input-group">
                  <div className="ds-label">
                    <span>背景填充</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (updatePageBackground) {
                          updatePageBackground({
                            bgType: 'solid',
                            bgColor: '#f5f5f4',
                            bgBlur: 0,
                            showFrostedGlass: false,
                            bgImageScale: 1,
                          });
                        } else {
                          setBgType('solid');
                          setBgColor('#f5f5f4');
                          setBgBlur(0);
                          setShowFrostedGlass(false);
                          setBgImageScale?.(1);
                        }
                        showToast?.('已恢复默认背景');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--ink-tertiary)',
                        fontSize: '11px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        padding: 0,
                      }}
                    >
                      <RotateCcw size={11} />
                      <span>重置</span>
                    </button>
                  </div>
                  <div className="ds-segmented">
                    <button type="button" className={`ds-segmented-item ${bgType === 'solid' ? 'is-active' : ''}`} onClick={() => setBgType('solid')}>纯色</button>
                    <button type="button" className={`ds-segmented-item ${bgType === 'gradient' ? 'is-active' : ''}`} onClick={() => setBgType('gradient')}>渐变</button>
                    <button
                      type="button"
                      className={`ds-segmented-item ${bgType === 'image' ? 'is-active' : ''}`}
                      onClick={() => {
                        const needsDefaultBg = !bgImageSrc || bgImageSrc.length < 50;
                        if (updatePageBackground) {
                          updatePageBackground(
                            needsDefaultBg
                              ? { bgType: 'image', bgImageSrc: marbleBg }
                              : { bgType: 'image' }
                          );
                        } else {
                          setBgType('image');
                          if (needsDefaultBg) setBgImageSrc(marbleBg);
                        }
                      }}
                    >
                      纹理
                    </button>
                    <button type="button" className={`ds-segmented-item ${bgType === 'panoramic' ? 'is-active' : ''}`} onClick={() => setBgType('panoramic')}>连图</button>
                  </div>
                </div>

                {(screenshots.length > 0 || devices.some((d) => d.screenshotSrc)) && (
                  <button
                    type="button"
                    className="ds-btn"
                    onClick={handleSmartColorExtract}
                    style={{
                      width: '100%',
                      borderColor: 'var(--accent)',
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      fontSize: '12px',
                      marginTop: '-6px',
                    }}
                  >
                    <Sparkles size={13} />
                    <span>智能提取截图配色</span>
                  </button>
                )}

                {bgType === 'solid' && (
                  <div className="ds-input-group" style={{ gap: '10px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                      {bgPresets.map((color) => {
                        const selected = bgColor.toLowerCase() === color.toLowerCase();
                        return (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setBgColor(color)}
                            style={{
                              height: '28px',
                              borderRadius: 'var(--radius-sm)',
                              backgroundColor: color,
                              border: '1px solid',
                              borderColor: selected ? 'var(--accent)' : 'var(--border-primary)',
                              boxShadow: selected ? '0 0 0 2px var(--accent-soft)' : 'none',
                              cursor: 'pointer',
                            }}
                            title={color}
                            aria-label={`背景色 ${color}`}
                          />
                        );
                      })}
                    </div>
                    <ColorPickerRow value={bgColor} onChange={setBgColor} />
                  </div>
                )}

                {bgType === 'gradient' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                    {gradientPresets.map((grad) => (
                      <button
                        key={grad.name}
                        type="button"
                        onClick={() => {
                          if (updatePageBackground) {
                            updatePageBackground({ bgGradient: grad.colors, bgColor: grad.colors[0] });
                          } else {
                            setBgGradient(grad.colors);
                            setBgColor(grad.colors[0]);
                          }
                        }}
                        style={{
                          height: '44px',
                          borderRadius: 'var(--radius-md)',
                          background: `linear-gradient(135deg, ${grad.colors[0]}, ${grad.colors[1]})`,
                          border: '1px solid var(--border-primary)',
                          color: grad.colors[0] === '#1f2937' ? '#ffffff' : '#111827',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer',
                        }}
                      >
                        {grad.name}
                      </button>
                    ))}
                  </div>
                )}

                {(bgType === 'image' || bgType === 'panoramic') && (
                  <div className="ds-input-group" style={{ gap: '10px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                      <button
                        type="button"
                        className={`ds-btn ${bgImageSrc === marbleBg ? 'ds-btn-active' : ''}`}
                        style={{ fontSize: '12px' }}
                        onClick={() => setBgImageSrc(marbleBg)}
                      >
                        白色大理石
                      </button>
                      <button
                        type="button"
                        className={`ds-btn ${bgImageSrc === grainBg ? 'ds-btn-active' : ''}`}
                        style={{ fontSize: '12px' }}
                        onClick={() => setBgImageSrc(grainBg)}
                      >
                        细腻纸纹
                      </button>
                    </div>
                    <input type="file" ref={imageFileInputRef} style={{ display: 'none' }} accept="image/*" onChange={handleCustomBgUpload} />
                    <button type="button" className="ds-btn" style={{ width: '100%', borderStyle: 'dashed', fontSize: '12px' }} onClick={() => imageFileInputRef.current?.click()}>
                      {bgType === 'panoramic' ? '上传超宽连图背景' : '上传自定义背景图'}
                    </button>
                    <SliderField
                      id="bg-image-scale"
                      label={m.bgImageScale}
                      value={Math.round(bgImageScale * 100)}
                      displayValue={`${Math.round(bgImageScale * 100)}%`}
                      min={100}
                      max={300}
                      step={5}
                      onChange={(v) => setBgImageScale?.(v / 100)}
                      onReset={() => setBgImageScale?.(1)}
                    />
                  </div>
                )}

                <CollapsibleSection title="外观特效">
                  {(bgType === 'image' || bgType === 'panoramic') && (
                    <SliderField
                      id="bg-blur"
                      label={m.bgGaussianBlur}
                      value={bgBlur}
                      displayValue={`${bgBlur}px`}
                      min={0}
                      max={30}
                      onChange={(v) => setBgBlur(v)}
                      onReset={() => setBgBlur(0)}
                    />
                  )}
                  <SwitchField id="text-on-top-toggle" label={m.textOnTop} checked={textOnTop} onChange={(v) => setTextOnTop?.(v)} />
                  <SwitchField id="frosted-glass-toggle" label={m.frostedGlassBacking} checked={showFrostedGlass} onChange={setShowFrostedGlass} />
                  <SwitchField id="glass-reflection-toggle" label={m.screenGlassReflection} checked={showGlassReflection} onChange={(v) => setShowGlassReflection?.(v)} />
                  <SwitchField id="status-bar-toggle" label={m.smartStatusBar} checked={showStatusBar} onChange={(v) => setShowStatusBar?.(v)} />
                  <div className="ds-input-group">
                    <label className="ds-label">{m.deviceShadow}</label>
                    <div className="ds-segmented">
                      <button type="button" className={`ds-segmented-item ${shadowPreset === 'none' ? 'is-active' : ''}`} onClick={() => setShadowPreset?.('none')}>{m.shadowNone}</button>
                      <button type="button" className={`ds-segmented-item ${shadowPreset === 'soft' ? 'is-active' : ''}`} onClick={() => setShadowPreset?.('soft')}>{m.shadowSoft}</button>
                      <button type="button" className={`ds-segmented-item ${shadowPreset === 'premium' ? 'is-active' : ''}`} onClick={() => setShadowPreset?.('premium')}>{m.shadowPremium}</button>
                    </div>
                  </div>
                </CollapsibleSection>
              </>
            )}

            {/* TAB 2: DEVICE */}
            {activeTab === 'device' && (
              <>
                <div className="ds-input-group">
                  <label className="ds-label">{m.quickLayout}</label>
                  <div className="ds-segmented">
                    <button type="button" className="ds-segmented-item" onClick={() => applyPresetLayout('single')}>{m.layoutSingle}</button>
                    <button type="button" className="ds-segmented-item" onClick={() => applyPresetLayout('double')}>{m.layoutDouble}</button>
                    <button type="button" className="ds-segmented-item" onClick={() => applyPresetLayout('skew')}>{m.layoutSkew}</button>
                  </div>
                </div>

                <div className="ds-input-group">
                  <div className="ds-label">
                    <span>当前设备</span>
                    {activeDevice && (
                      <button
                        type="button"
                        onClick={() => {
                          updateActiveDevice({ angle: 0, skewX: 0, scale: 1, offsetX: 0, offsetY: 100, screenshotScale: 1, screenshotOffsetY: 0 });
                          showToast?.(appMsg.toasts.resetDeviceDone);
                        }}
                        style={{
                          background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-tertiary)',
                          fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '3px', padding: 0,
                        }}
                      >
                        <RotateCcw size={11} />
                        <span>重置</span>
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
                    {devices.map((dev, idx) => (
                      <button
                        key={dev.id}
                        type="button"
                        className={`ds-btn ${activeDeviceIndex === idx ? 'ds-btn-active' : ''}`}
                        style={{ padding: '5px 10px', fontSize: '12px', flexShrink: 0 }}
                        onClick={() => setActiveDeviceIndex(idx)}
                      >
                        {formatMessage(m.deviceTab, { n: idx + 1 })}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="ds-btn ds-btn-ghost"
                      style={{ padding: '5px 10px', fontSize: '12px', flexShrink: 0 }}
                      onClick={addDevice}
                    >
                      <Plus size={13} />
                      <span>新增</span>
                    </button>
                  </div>
                </div>

                {activeDevice && (
                  <>
                    <div className="ds-input-group">
                      <label className="ds-label" htmlFor="device-model">{m.deviceModel}</label>
                      <select
                        id="device-model"
                        className="ds-select"
                        value={activeDevice.deviceModel}
                        onChange={(e) => updateActiveDevice({ deviceModel: e.target.value })}
                      >
                        <optgroup label={m.realFrameGroup}>
                          <option value="iphone_17_pro_max_silver">苹果 17 旗舰版 (银色)</option>
                          <option value="iphone_17_pro_max_deep_blue">苹果 17 旗舰版 (深蓝色)</option>
                          <option value="iphone_17_pro_max_cosmic_orange">苹果 17 旗舰版 (熔岩橙)</option>
                          <option value="iphone_17_pro_silver">苹果 17 专业版 (银色)</option>
                          <option value="iphone_17_pro_deep_blue">苹果 17 专业版 (深蓝色)</option>
                          <option value="iphone_16_pro_max_black_titanium">苹果 16 旗舰版 (黑色钛金属)</option>
                          <option value="iphone_16_pro_max_natural_titanium">苹果 16 旗舰版 (原色钛金属)</option>
                          <option value="iphone_16_pro_max_white_titanium">苹果 16 旗舰版 (白色钛金属)</option>
                          <option value="iphone_16_black">苹果 16 标准版 (黑色)</option>
                          <option value="iphone_16_white">苹果 16 标准版 (白色)</option>
                          <option value="iphone_16_ultramarine">苹果 16 标准版 (群青蓝)</option>
                          <option value="ipad_pro_12_9_space_gray">苹果专业平板 12.9 寸 (深空灰)</option>
                          <option value="ipad_pro_12_9_silver">苹果专业平板 12.9 寸 (银色)</option>
                          <option value="galaxy_s21_ultra_black">三星旗舰手机 (幻影黑)</option>
                          <option value="galaxy_s21_ultra_silver">三星旗舰手机 (幻影银)</option>
                          <option value="pixel_5_black">谷歌原生旗舰手机 (纯黑)</option>
                          <option value="pixel_5_sage">谷歌原生旗舰手机 (鼠尾草绿)</option>
                        </optgroup>
                        <optgroup label={m.vectorFrameGroup}>
                          <option value="iphone_16_pro">经典矢量手机 (深空黑)</option>
                          <option value="iphone_16_pro_light">经典矢量手机 (典雅银)</option>
                          <option value="iphone_16_pro_gold">经典矢量手机 (香槟金)</option>
                          <option value="iphone_16_pro_rose_gold">经典矢量手机 (玫瑰金)</option>
                          <option value="ipad_pro">经典矢量平板 (典雅银)</option>
                          <option value="ipad_pro_dark">经典矢量平板 (深空黑)</option>
                          <option value="google_pixel">经典安卓挖孔屏 (深空黑)</option>
                          <option value="google_pixel_light">经典安卓挖孔屏 (典雅银)</option>
                        </optgroup>
                      </select>
                    </div>

                    <div className="ds-input-group">
                      <label className="ds-label">{m.bindScreenshot}</label>
                      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', padding: '2px 0' }}>
                        <button
                          type="button"
                          className={`ds-btn ${!activeDevice.screenshotSrc ? 'ds-btn-active' : ''}`}
                          style={{ padding: '4px 10px', fontSize: '11px', flexShrink: 0, height: '48px' }}
                          onClick={() => updateActiveDevice({ screenshotSrc: undefined })}
                        >
                          {m.noScreenshot}
                        </button>
                        {screenshots.map((src, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => updateActiveDevice({ screenshotSrc: src })}
                            style={{
                              width: '32px',
                              height: '48px',
                              border: '1px solid',
                              borderRadius: 'var(--radius-sm)',
                              borderColor: activeDevice.screenshotSrc === src ? 'var(--accent)' : 'var(--border-primary)',
                              boxShadow: activeDevice.screenshotSrc === src ? '0 0 0 2px var(--accent-soft)' : 'none',
                              overflow: 'hidden',
                              padding: 0,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <img src={src} alt={`截图 ${sIdx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <SliderField
                      id="dev-scale"
                      label={m.scaleSize}
                      value={Math.round((activeDevice.scale || 1) * 100)}
                      displayValue={`${Math.round((activeDevice.scale || 1) * 100)}%`}
                      min={40}
                      max={150}
                      onChange={(v) => updateActiveDevice({ scale: v / 100 }, { coalesceKey: `device:${activeDevice.id}:scale` })}
                      onReset={() => updateActiveDevice({ scale: 1 })}
                    />

                    <SliderField
                      id="dev-angle"
                      label={m.rotationAngle}
                      value={activeDevice.angle || 0}
                      displayValue={`${activeDevice.angle || 0}°`}
                      min={-45}
                      max={45}
                      onChange={(v) => updateActiveDevice({ angle: v }, { coalesceKey: `device:${activeDevice.id}:angle` })}
                      onReset={() => updateActiveDevice({ angle: 0 })}
                    />

                    <CollapsibleSection title="精细变换">
                      <SliderField
                        id="dev-skew"
                        label={m.perspectiveSkew}
                        value={activeDevice.skewX || 0}
                        displayValue={`${activeDevice.skewX || 0}°`}
                        min={-20}
                        max={20}
                        onChange={(v) => updateActiveDevice({ skewX: v }, { coalesceKey: `device:${activeDevice.id}:skewX` })}
                        onReset={() => updateActiveDevice({ skewX: 0 })}
                      />
                      <SliderField
                        id="dev-offset-x"
                        label={m.offsetX}
                        value={activeDevice.offsetX || 0}
                        displayValue={`${activeDevice.offsetX || 0}px`}
                        min={-500}
                        max={500}
                        onChange={(v) => updateActiveDevice({ offsetX: v }, { coalesceKey: `device:${activeDevice.id}:offsetX` })}
                        onReset={() => updateActiveDevice({ offsetX: 0 })}
                      />
                      <SliderField
                        id="dev-offset-y"
                        label={m.offsetY}
                        value={activeDevice.offsetY || 0}
                        displayValue={`${activeDevice.offsetY || 0}px`}
                        min={-200}
                        max={600}
                        onChange={(v) => updateActiveDevice({ offsetY: v }, { coalesceKey: `device:${activeDevice.id}:offsetY` })}
                        onReset={() => updateActiveDevice({ offsetY: 0 })}
                      />
                      <SliderField
                        id="dev-ss-scale"
                        label={m.screenshotScale}
                        value={Math.round((activeDevice.screenshotScale || 1.0) * 100)}
                        displayValue={`${Math.round((activeDevice.screenshotScale || 1.0) * 100)}%`}
                        min={80}
                        max={150}
                        onChange={(v) => updateActiveDevice({ screenshotScale: v / 100 }, { coalesceKey: `device:${activeDevice.id}:screenshotScale` })}
                        onReset={() => updateActiveDevice({ screenshotScale: 1.0 })}
                      />
                      <SliderField
                        id="dev-ss-offset-y"
                        label={m.screenshotOffsetY}
                        value={activeDevice.screenshotOffsetY || 0}
                        displayValue={`${activeDevice.screenshotOffsetY || 0}px`}
                        min={-100}
                        max={100}
                        onChange={(v) => updateActiveDevice({ screenshotOffsetY: v }, { coalesceKey: `device:${activeDevice.id}:screenshotOffsetY` })}
                        onReset={() => updateActiveDevice({ screenshotOffsetY: 0 })}
                      />
                    </CollapsibleSection>

                    {devices.length > 1 && (
                      <button
                        type="button"
                        className="ds-btn ds-btn-danger-ghost"
                        style={{ width: '100%', fontSize: '12px' }}
                        onClick={() => deleteDevice(activeDeviceIndex)}
                      >
                        <Trash2 size={13} />
                        <span>删除当前设备</span>
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {/* TAB 3: TEXT */}
            {activeTab === 'text' && (
              <>
                <div className="ds-input-group">
                  <div className="ds-label">
                    <label htmlFor="title-text">{m.titleContent}</label>
                    {hasTextTransform && onResetTextTransform && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetTextTransform();
                          showToast?.(appMsg.toasts.resetTextDone);
                        }}
                        style={{
                          background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-tertiary)',
                          fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '3px', padding: 0,
                        }}
                      >
                        <RotateCcw size={11} />
                        <span>重置位置</span>
                      </button>
                    )}
                  </div>
                  <input
                    id="title-text"
                    type="text"
                    className="ds-input"
                    value={titleText}
                    onChange={(e) => setTitleText(e.target.value)}
                    placeholder={m.titlePlaceholder}
                  />
                  {titleOverLimit && (
                    <p role="status" style={{ fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                      {formatMessage(m.overLimitHint, { count: titleText.length })}
                    </p>
                  )}
                </div>

                <SliderField
                  id="title-size"
                  label={m.titleSize}
                  value={titleFontSize}
                  displayValue={`${titleFontSize}px`}
                  min={24}
                  max={320}
                  onChange={(v) => setTitleFontSize(v)}
                  onReset={() => setTitleFontSize(92)}
                />

                <div className="ds-input-group">
                  <label className="ds-label" htmlFor="subtitle-text">{m.subtitleContent}</label>
                  <input
                    id="subtitle-text"
                    type="text"
                    className="ds-input"
                    value={subtitleText}
                    onChange={(e) => setSubtitleText(e.target.value)}
                    placeholder={m.subtitlePlaceholder}
                  />
                  {subtitleOverLimit && (
                    <p role="status" style={{ fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                      {formatMessage(m.overLimitHint, { count: subtitleText.length })}
                    </p>
                  )}
                </div>

                <SliderField
                  id="subtitle-size"
                  label={m.subtitleSize}
                  value={subtitleFontSize}
                  displayValue={`${subtitleFontSize}px`}
                  min={14}
                  max={144}
                  onChange={(v) => setSubtitleFontSize(v)}
                  onReset={() => setSubtitleFontSize(44)}
                />

                <div className="ds-input-group">
                  <label className="ds-label">{m.textAlign}</label>
                  <div className="ds-segmented">
                    <button type="button" className={`ds-segmented-item ${textAlign === 'left' ? 'is-active' : ''}`} onClick={() => setTextAlign?.('left')}>{m.alignLeft}</button>
                    <button type="button" className={`ds-segmented-item ${textAlign === 'center' ? 'is-active' : ''}`} onClick={() => setTextAlign?.('center')}>{m.alignCenter}</button>
                    <button type="button" className={`ds-segmented-item ${textAlign === 'right' ? 'is-active' : ''}`} onClick={() => setTextAlign?.('right')}>{m.alignRight}</button>
                  </div>
                </div>

                <div className="ds-input-group" style={{ gap: '8px' }}>
                  <label className="ds-label">{m.textColor}</label>
                  <div className="ds-segmented">
                    <button type="button" className={`ds-segmented-item ${!customTextColor ? 'is-active' : ''}`} onClick={() => setCustomTextColor?.(undefined)}>{m.textColorAuto}</button>
                    <button type="button" className={`ds-segmented-item ${customTextColor ? 'is-active' : ''}`} onClick={() => setCustomTextColor?.(customTextColor || '#121212')}>{m.textColorCustom}</button>
                  </div>
                  {customTextColor && (
                    <ColorPickerRow value={customTextColor} onChange={(v) => setCustomTextColor?.(v)} placeholder="#121212" />
                  )}
                </div>

                <CollapsibleSection title="字体设置">
                  <div className="ds-input-group">
                    <label className="ds-label" htmlFor="title-font">{m.titleFont}</label>
                    <select
                      id="title-font"
                      className="ds-select"
                      style={{ fontFamily: `"${titleFontFamily}", var(--font-sans)` }}
                      value={titleFontFamily}
                      onChange={(e) => setTitleFontFamily(e.target.value)}
                    >
                      <option value="Geist">{m.fonts.geist}</option>
                      <option value="Playfair Display">{m.fonts.playfair}</option>
                      <option value="Lora">{m.fonts.lora}</option>
                      <option value="Cormorant Garamond">{m.fonts.cormorant}</option>
                      <option value="Inter">{m.fonts.inter}</option>
                      <option value="Outfit">{m.fonts.outfit}</option>
                    </select>
                  </div>
                  <div className="ds-input-group">
                    <label className="ds-label" htmlFor="subtitle-font">{m.subtitleFont}</label>
                    <select
                      id="subtitle-font"
                      className="ds-select"
                      style={{ fontFamily: `"${subtitleFontFamily}", var(--font-sans)` }}
                      value={subtitleFontFamily}
                      onChange={(e) => setSubtitleFontFamily(e.target.value)}
                    >
                      <option value="Geist">{m.fonts.geist}</option>
                      <option value="Inter">{m.fonts.inter}</option>
                      <option value="Playfair Display">{m.fonts.playfair}</option>
                      <option value="Outfit">{m.fonts.outfit}</option>
                    </select>
                  </div>
                </CollapsibleSection>
              </>
            )}
          </div>
        </>
      ) : activeTool === 'icons' ? (
        hasIconImage ? (
          <>
            <div className="sidebar-title">图标属性</div>
            <div className="sidebar-content" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {onSaveIconHistory && (
                <button type="button" className="ds-btn" onClick={onSaveIconHistory} style={{ width: '100%' }}>
                  保存当前方案到历史
                </button>
              )}

              <SliderField
                id="icon-content-scale"
                label="内容缩放"
                value={Math.round(iconContentScale * 100)}
                displayValue={`${Math.round(iconContentScale * 100)}%`}
                min={50}
                max={Math.ceil(iconLimit*100)}
                onChange={(v) => setIconContentScale?.(v / 100)}
                onReset={() => setIconContentScale?.(1)}
              />
              <SliderField
                id="icon-padding"
                label="水平内边距"
                value={Math.round(iconPadding * 100)}
                displayValue={`${Math.round(iconPadding * 100)}%`}
                min={0}
                max={40}
                onChange={(v) => setIconPadding?.(v / 100)}
                onReset={() => setIconPadding?.(0.12)}
              />
              <SliderField
                id="icon-padding-y"
                label="垂直内边距"
                value={Math.round(iconPaddingY * 100)}
                displayValue={`${Math.round(iconPaddingY * 100)}%`}
                min={0}
                max={40}
                onChange={(v) => setIconPaddingY?.(v / 100)}
                onReset={() => setIconPaddingY?.(0.12)}
              />

              <div className="ds-input-group">
                <label className="ds-label">背景填充</label>
                <div className="ds-segmented">
                  <button type="button" className={`ds-segmented-item ${iconBgMode === 'solid' ? 'is-active' : ''}`} onClick={() => setIconBgMode?.('solid')}>纯色</button>
                  <button type="button" className={`ds-segmented-item ${iconBgMode === 'gradient' ? 'is-active' : ''}`} onClick={() => setIconBgMode?.('gradient')}>135°渐变</button>
                </div>
              </div>

              <button
                type="button"
                className="ds-btn"
                onClick={handleIconSmartColorExtract}
                style={{
                  width: '100%',
                  borderColor: 'var(--accent)',
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  fontSize: '12px',
                  marginTop: '-6px',
                }}
              >
                <Sparkles size={13} />
                <span>智能提取渐变配色</span>
              </button>

              {iconBgMode === 'solid' ? (
                <div className="ds-input-group" style={{ gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                    {bgPresets.map((color) => {
                      const selected = iconBgColor.toLowerCase() === color.toLowerCase();
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setIconBgColor?.(color)}
                          style={{
                            height: '28px',
                            borderRadius: 'var(--radius-sm)',
                            backgroundColor: color,
                            border: '1px solid',
                            borderColor: selected ? 'var(--accent)' : 'var(--border-primary)',
                            boxShadow: selected ? '0 0 0 2px var(--accent-soft)' : 'none',
                            cursor: 'pointer',
                          }}
                          title={color}
                        />
                      );
                    })}
                  </div>
                  <ColorPickerRow value={iconBgColor} onChange={(v) => setIconBgColor?.(v)} placeholder="#f5f5f4" />
                  {iconHasAlpha && (
                    <span style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                      检测到透明背景，已自动提取边缘色作为建议填充色。
                    </span>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="ds-input-group">
                    <label className="ds-label">起始颜色</label>
                    <ColorPickerRow value={iconBgGradient[0]} onChange={(v) => setIconBgGradient?.([v, iconBgGradient[1]])} />
                  </div>
                  <div className="ds-input-group">
                    <label className="ds-label">结束颜色</label>
                    <ColorPickerRow value={iconBgGradient[1]} onChange={(v) => setIconBgGradient?.([iconBgGradient[0], v])} />
                  </div>
                </div>
              )}

              <SliderField
                  id="icon-fg-scale"
                  label={m.androidFgScale}
                  value={Math.round(iconForegroundScale * 100)}
                  displayValue={`${Math.round(iconForegroundScale * 100)}%`}
                  min={50}
                  max={100}
                  onChange={(v) => setIconForegroundScale?.(v / 100)}
                  onReset={() => setIconForegroundScale?.(0.8)}
                />
            </div>
          </>
        ) : (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--ink-tertiary)', fontSize: '13px' }}>
            上传图标原图后可在此调整内边距与背景填充
          </div>
        )
      ) : (
        <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--ink-tertiary)', fontSize: '13px' }}>
          本模块功能正在研发中
        </div>
      )}
    </aside>
  );
};
