import { useEffect, useState, useRef } from 'react';
import { FocusTrap } from '../../components/FocusTrap';
import { loadMasterDraft, loadToolkitState, missingFields } from './compliance';
import { preferences } from './preferences';
import { scope } from '../../core/storage/scope';
import { downloadZip } from '../../utils/downloadZip';
import { Batch } from './Batch';
import {
  createProject,
  listing,
  listProjects,
  saveDetails,
  visit,
  type Artwork,
  type Backup,
} from './projects';
import { graphic, pack, filename, iconTile } from './materials';
import { issues } from '../screenshots/issues';
import type { MockupPage } from '../screenshots/model';

interface Props extends Artwork {
  active: MockupPage;
  apply: (pages: MockupPage[]) => void;
  close: (tool?: string) => void;
  upload: (files: File[]) => void;
  canLeave: boolean;
}
function validUrl(url: string) {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}
export default function Workbench({
  pages,
  active,
  apply,
  close,
  upload,
  icon,
  screenshots,
  history,
  canLeave,
}: Props) {
  const [draft, setDraft] = useState(loadMasterDraft);
  const [settings] = useState(preferences);
  const [tools] = useState(loadToolkitState);
  const [info, setInfo] = useState(() => listing());
  const initial = useRef({ draft, info });
  const [projects] = useState(listProjects);
  const [tab, show] = useState('上架清单');
  const [storage, setStorage] = useState('');
  const [busy, setBusy] = useState('');
  const [error, warn] = useState('');
  const [badge, setBadge] = useState('');
  useEffect(() => {
    let active = true;
    if (icon.sourceDataUrl)
      iconTile(icon, draft.platform === 'ios').then(
        (tile) => {
          if (active) setBadge(tile.toDataURL());
        },
        () => {
          if (active) setBadge('');
        },
      );
    return () => {
      active = false;
    };
  }, [icon, draft.platform]);
  const [banner, setBanner] = useState('');
  const data: Backup = {
    format: 'mockup-1',
    settings,
    pages,
    screenshots,
    icon,
    history,
    tools,
    draft,
    info,
  };
  const web = draft.platform === 'web';
  const android = draft.platform === 'android' || draft.platform === 'both';
  const shortLimit = draft.platform === 'android' ? 80 : 30;
  const count = (s: string) => Array.from(s).length;
  const flags = [
    [!!draft.appName.trim() && count(draft.appName) <= 30, '应用名', '上架清单'],
    ...(web ? [] : [[pages.every((p) => !issues(p)), '商店截图', 'screenshots'],
    [!!icon.sourceDataUrl, '应用图标', 'icons']]),
    [
      !!info.description.trim() &&
        count(info.description) <= 4000 &&
        !!info.short.trim() &&
        count(info.short) <= shortLimit,
      '商店文案',
      '文案与宣传图',
    ],
    [!missingFields(draft) && tools.checked.privacy, '隐私问卷', 'privacy'],
    [validUrl(info.policy), '隐私政策网址', '文案与宣传图'],
    ...(draft.hasUserAccounts ? [[validUrl(info.deletion), '注销网址', '文案与宣传图']] : []),
    ...(android ? [[!!(info.headline || info.short) && !!draft.appName, '宣传图文案', '文案与宣传图']] : []),
  ] as [boolean, string, string][];
  useEffect(() => {
    navigator.storage
      ?.estimate()
      .then(({ usage, quota }) =>
        setStorage([usage, quota].map((n) => Math.round((n || 0) / 1048576) + ' MB').join(' / ')),
      )
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (tab !== '文案与宣传图' || !android) return;
    let alive = true;
    graphic({ info, draft, icon }).then(
      (src) => {
        if (alive) setBanner(src);
      },
      () => {
        if (alive) setBanner('');
      },
    );
    return () => {
      alive = false;
    };
  }, [info, draft, icon, tab, android]);
  function save() {
    try {
      saveDetails(info, draft, initial.current);
      initial.current = { draft, info };
      return true;
    } catch (e) {
      warn(
        e instanceof Error && e.message === 'conflict'
          ? '其他标签页已修改项目，请备份后刷新'
          : '本地保存失败，请先导出备份',
      );
      return false;
    }
  }
  function finish(tool?: string) {
    if (!busy && save()) close(tool);
  }
  async function run(action: () => Promise<void>) {
    warn('');
    setBusy('正在处理…');
    try {
      await action();
    } catch (e) {
      warn(e instanceof Error ? e.message : '操作失败，请检查项目文件和存储空间');
    } finally {
      setBusy('');
    }
  }
  function backup() {
    downloadZip(
      new Blob([JSON.stringify(data)], { type: 'application/json' }),
      filename(data) + '.mockup.json',
    );
  }
  const textFields = [
    ['short', '副标题 / 简短说明', shortLimit],
    ['description', '应用描述', 4000],
    ['notes', '更新日志', android ? 500 : 4000],
    ['policy', '公开隐私政策网址', 0],
    ['deletion', '账号注销网址', 0],
    ['headline', '宣传图标语', 0],
  ] as const;
  return (
    <div className="release-overlay" role="dialog" aria-modal="true" aria-label="项目工作台">
      <FocusTrap onEscape={() => finish()}>
        <div className="desk">
          <header>
            <h2>项目工作台</h2>
            <button className="ds-btn" disabled={!!busy} onClick={() => finish()}>
              保存并关闭
            </button>
          </header>
          {error && (
            <p role="alert">
              {error}{' '}
              <button className="ds-btn" onClick={backup}>
                导出备份
              </button>
              <button className="ds-btn" onClick={() => close()}>
                放弃修改
              </button>
            </p>
          )}
          {busy && <p role="status">{busy}</p>}
          <fieldset disabled={!!busy}>
            <nav className="line">
              {['上架清单', '批量设计', '文案与宣传图', '我的项目'].map((t) => (
                <button
                  key={t}
                  className={'ds-btn ' + (tab === t ? 'ds-btn-primary' : '')}
                  onClick={() => show(t)}
                >
                  {t}
                </button>
              ))}
            </nav>
            {tab === '上架清单' && (
              <>
                <div className="line">
                  <label>
                    应用名称{' '}
                    <input
                      value={draft.appName}
                      onChange={(e) => setDraft({ ...draft, appName: e.target.value })}
                    />{' '}
                    {count(draft.appName)}/30
                  </label>
                  <select
                    aria-label="目标平台"
                    value={draft.platform}
                    onChange={(e) =>
                      setDraft({ ...draft, platform: e.target.value as typeof draft.platform })
                    }
                  >
                    <option value="both">双平台</option>
                    <option value="ios">App Store</option>
                    <option value="android">Google Play</option>
                    {draft.platform === 'web' && <option value="web">Web</option>}
                  </select>
                </div>
                <div className="line">
                  <label>
                    语言{' '}
                    <input
                      value={info.locale}
                      onChange={(e) => setInfo({ ...info, locale: e.target.value })}
                    />
                  </label>
                  <label>
                    版本{' '}
                    <input
                      value={info.version}
                      onChange={(e) => setInfo({ ...info, version: e.target.value })}
                    />
                  </label>
                </div>
                <div className="line">
                  <label>
                    品牌色{' '}
                    <input
                      type="color"
                      value={info.brand}
                      onChange={(e) => setInfo({ ...info, brand: e.target.value })}
                    />
                  </label>
                  {icon.sourceDataUrl && (
                    <button className="ds-btn" onClick={() => setInfo({ ...info, brand: icon.bgColor })}>
                      沿用图标背景色
                    </button>
                  )}
                  <label className="ds-btn">
                    批量导入截图
                    <input
                      type="file"
                      hidden
                      multiple
                      accept="image/*"
                      onChange={(e) => {
                        if (e.target.files?.length && save()) {
                          upload(Array.from(e.target.files));
                          close('screenshots');
                        }
                      }}
                    />
                  </label>
                </div>
                <h3>
                  准备进度　{flags.filter(([ok]) => ok).length} / {flags.length}
                </h3>
                <div className="checks">
                  {flags.map(([ok, label, target]) => (
                    <button
                      className="ds-btn"
                      key={label}
                      onClick={() =>
                        ['privacy', 'icons', 'screenshots'].includes(target) ? finish(target) : show(target)
                      }
                    >
                      {ok ? '✓' : '○'}　{label}
                    </button>
                  ))}
                </div>
                <p>
                  仅检查填写情况，请人工复核。
                  {web ? '网页项目仅打包文案和已选且资料完整的文档。' : <>整包包含当前语言的商店文案、已有图标、已选且资料完整的文档
                  {android ? (draft.appName.trim() ? '、宣传图' : '（未填应用名，跳过宣传图）') : ''}
                  和已绑定截图的画幅。</>}
                  {!web && pages.map(
                    (p, i) =>
                      issues(p) &&
                      ` 第 ${i + 1} 页${issues(p)}${p.devices.some((d) => !d.screenshotSrc) ? '（跳过）' : ''}`,
                  )}
                  {missingFields(draft) && ' 文档暂缺，需补全或核对' + missingFields(draft)}
                </p>
                <button className="ds-btn ds-btn-primary" onClick={() => run(() => pack(data, setBusy))}>
                  打包现有上架材料
                </button>
              </>
            )}
            <div hidden={tab !== '批量设计'}>
              <Batch
                badge={badge}
                pages={pages}
                current={active}
                brand={info.brand}
                set={apply}
                apply={() => finish('screenshots')}
              />
            </div>
            {tab === '文案与宣传图' && (
              <>
                {android && !draft.appName.trim() && <p>先在上架清单填写应用名称，即可预览宣传图。</p>}
                <p>参考字符数按目标平台显示，双平台采用较短限制。最终以商店后台为准。</p>
                {textFields.map(([key, label, limit]) => (
                  <label className="field" key={key}>
                    {label}　
                    {limit > 0 && (
                      <span className={count(info[key]) > limit ? 'over' : ''}>
                        {count(info[key])}/{limit} {count(info[key]) > limit && '超出限制'}
                      </span>
                    )}
                    <textarea
                      rows={key === 'description' ? 5 : 2}
                      value={info[key]}
                      onChange={(e) => setInfo({ ...info, [key]: e.target.value })}
                    />
                  </label>
                ))}
                <details>
                  <summary>如何发布隐私政策与注销页</summary>
                  <p>
                    在隐私与条款中勾选对应文档并下载 HTML。审核后将 privacy-policy.html、account-deletion.html
                    上传到自己的 HTTPS 静态站点或 GitHub Pages
                    发布目录。用无痕窗口确认无需登录即可打开，再把完整网址填到上方。请勿公开项目备份。
                  </p>
                </details>
                {android && draft.appName.trim() && banner && (
                  <>
                    <img width="100%" src={banner} alt="Google Play 宣传图" />
                    <a className="ds-btn" download="feature-1024x500.png" href={banner}>
                      下载 1024 × 500 PNG
                    </a>
                  </>
                )}
              </>
            )}
            {tab === '我的项目' && (
              <>
                <p>
                  仅保存在本浏览器。站点用量 / 配额 {storage || '未知'}
                  。清理数据或更换设备前请备份。备份包含原图、历史及联系信息，请妥善保管。
                </p>
                <button className="ds-btn" onClick={backup}>
                  导出可编辑备份
                </button>
                {!canLeave && <p>保存尚未完成或存在冲突，请先备份。</p>}
                <fieldset disabled={!canLeave}>
                  <div className="line">
                    <button className="ds-btn" onClick={() => save() && run(() => createProject())}>
                      新建项目
                    </button>
                    <button
                      className="ds-btn"
                      onClick={() =>
                        save() &&
                        run(() =>
                          createProject({ ...data, info: { ...info, version: info.version + ' 副本' } }),
                        )
                      }
                    >
                      复制项目
                    </button>
                    <button
                      className="ds-btn"
                      onClick={() => {
                        const locale = prompt('复制当前项目为独立语言版本，请输入语言代码', 'en-US');
                        if (locale?.trim() && save())
                          run(() => createProject({ ...data, info: { ...info, locale: locale.trim() } }));
                      }}
                    >
                      添加语言版本
                    </button>
                    <label className="ds-btn">
                      导入为新项目
                      <input
                        type="file"
                        hidden
                        accept=".json"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file && save()) run(async () => createProject(JSON.parse(await file.text())));
                        }}
                      />
                    </label>
                  </div>
                  <p>各语言版独立编辑，需自行翻译文案。合规文档以中文生成。</p>
                  {projects.map(({ id, label }) => (
                    <button
                      key={id}
                      className="ds-btn"
                      disabled={id === scope}
                      onClick={() => save() && visit(id)}
                    >
                      {id === scope ? '当前 · ' : ''}
                      {label}
                    </button>
                  ))}
                </fieldset>
              </>
            )}
          </fieldset>
        </div>
      </FocusTrap>
    </div>
  );
}
