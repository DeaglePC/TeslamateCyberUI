import { verifiedFleet } from '@/services/launch';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, BookOpen, Link2, LoaderCircle, LockKeyhole } from 'lucide-react';
import { useSettingsStore } from '@/store/settings';
import { isChineseLanguage } from '@/utils/locale';
import { serverAddress, testConnection, type ConnectionProblem } from '@/services/connection';
import { useCopy } from '@/dashboard/format';
import { Brand, Segment } from '@/dashboard/UI';
import { Vehicle } from '@/vehicle/Vehicle';
import { notifyWatch } from '@/dashboard/bridge';

export interface Candidate {
  address: string;
  key: string;
  problem?: ConnectionProblem;
}
interface ServerFormProps {
  initial?: Candidate;
  onComplete: () => void;
  editing?: boolean;
}

export function SecretField({
  id,
  value,
  onChange,
  placeholder,
  invalid,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const copy = useCopy();
  const [reveal, setReveal] = useState(false);
  return (
    <div className="cfg-input">
      <LockKeyhole size={17} />
      <input
        type={reveal ? 'text' : 'password'}
        id={id}
        value={value}
        disabled={disabled}
        autoComplete="new-password"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid}
        aria-describedby={id + '-hint'}
        placeholder={placeholder}
      />
      <button
        type="button"
        className="cfg-link"
        onClick={() => setReveal(!reveal)}
        aria-pressed={reveal}
        disabled={disabled}
      >
        {reveal ? copy('隐藏', 'Hide') : copy('显示', 'Show')}
      </button>
    </div>
  );
}

export function ServerForm({ initial, onComplete, editing = false }: ServerFormProps) {
  const { baseUrl, apiKey, configureServer, language } = useSettingsStore();
  const copy = useCopy();
  const [address, setAddress] = useState(
    initial?.address ?? (editing ? baseUrl : import.meta.env.VITE_API_BASE_URL || '')
  );
  const [secret, setSecret] = useState(initial?.key ?? '');
  const [keep, setKeep] = useState(editing && !!apiKey);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(initial?.problem);
  const [requiredAt, setRequiredAt] = useState(initial?.problem === 'auth' ? serverAddress(address) : '');
  const [confirm, setConfirm] = useState(false);
  const abort = useRef<AbortController>();
  const url = serverAddress(address);
  const retained = keep && url === serverAddress(baseUrl);
  const required = !!url && url === requiredAt;
  const id = problem === 'auth' ? 'serverKey' : 'serverURL';
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (problem) document.getElementById(id)?.focus();
  }, [problem, id]);
  const messages: Record<ConnectionProblem, string> = {
    missing: copy('请填写服务器地址。', 'Enter the server address.'),
    invalid: copy(
      '请输入完整的 HTTP 或 HTTPS 地址，不含账号、参数或片段。',
      'Enter an HTTP or HTTPS URL without credentials, query or fragment.'
    ),
    auth: copy('服务器需要有效的 API Key，请核对后重试。', 'Check the server API key and try again.'),
    timeout: copy('连接超时，请检查服务器地址和端口。', 'Timed out. Check the address and port.'),
    server: copy(
      '无法连接，请检查网络、服务地址与证书。',
      'Connection failed. Check the network, server address and certificate.'
    ),
    wrongServer: copy(
      '该地址未返回预期的认证结果，请检查后端地址。',
      'The server returned an unexpected response. Check the backend URL.'
    ),
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setProblem(undefined);
    setBusy(true);
    const key = retained ? apiKey : secret.trim();
    const result = await testConnection(address, key, controller.signal);
    if (controller.signal.aborted) return;
    setBusy(false);
    if (typeof result === 'string') {
      if (result === 'auth') {
        setRequiredAt(url);
        setKeep(false);
      }
      setProblem(result);
      return;
    }
    if (url !== baseUrl) notifyWatch({ connected: false, language });
    configureServer(url, key);
    if (result.cars) verifiedFleet(url, key, result.cars);
    onComplete();
  }
  if (confirm)
    return (
      <div className="cfg-form">
        <h3>{copy('移除服务器？', 'Remove this server?')}</h3>
        <p>
          {copy(
            '移除地址和服务器密钥，并返回连接页。车辆和历史数据仍保留在服务器上。',
            'This removes the saved address and server key. Vehicle data stays on the server.'
          )}
        </p>
        <button
          className="action danger"
          onClick={() => {
            configureServer('', '');
            onComplete();
          }}
        >
          {copy('确认移除', 'Remove connection')}
        </button>
        <button className="action" onClick={() => setConfirm(false)}>
          {copy('取消', 'Cancel')}
        </button>
      </div>
    );
  return (
    <form className="cfg-form" onSubmit={submit} autoComplete="off" noValidate aria-busy={busy}>
      <div>
        <div className="cfg-heading">
          <label htmlFor="serverURL">{copy('服务器地址', 'Server URL')}</label>
          {!window.cyberNative && (
            <button
              type="button"
              className="cfg-link"
              disabled={busy}
              onClick={() => {
                setAddress(location.origin);
                setProblem(undefined);
                setSecret('');
              }}
            >
              {copy('使用当前站点', 'Use this site')}
            </button>
          )}
        </div>
        <div className="cfg-input">
          <Link2 size={19} />
          <input
            id="serverURL"
            type="url"
            value={address}
            disabled={busy}
            required
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://your-server:8080"
            aria-invalid={!!problem && id === 'serverURL'}
            aria-describedby="serverURL-hint"
            onChange={(e) => {
              if (serverAddress(e.target.value) !== url && url) setSecret('');
              setAddress(e.target.value);
              setProblem(undefined);
            }}
          />
        </div>
        <div className="hint" id="serverURL-hint">
          {problem && id === 'serverURL' ? (
            <span role="alert">{messages[problem]}</span>
          ) : (
            copy('填写后端地址，无需加 /api/v1。', 'Enter the backend URL without /api/v1.')
          )}
        </div>
      </div>
      <div>
        <div className="cfg-heading">
          <label htmlFor="serverKey">
            {copy('服务器 API Key', 'Server API key')}{' '}
            <small>{required ? copy('必填', 'Required') : copy('选填', 'Optional')}</small>
          </label>
        </div>
        {retained ? (
          <div className="cfg-input">
            <LockKeyhole size={17} />
            <span className="grow">{copy('已保存密钥', 'Key saved')}</span>
            <button
              type="button"
              className="cfg-link"
              disabled={busy}
              onClick={() => {
                setKeep(false);
                setProblem(undefined);
              }}
            >
              {copy('更换或移除', 'Edit or clear')}
            </button>
          </div>
        ) : (
          <SecretField
            id="serverKey"
            value={secret}
            disabled={busy}
            invalid={problem === 'auth'}
            placeholder={copy('输入服务器密钥', 'Enter server key')}
            onChange={(v) => {
              setSecret(v);
              setProblem(undefined);
            }}
          />
        )}
        <div id="serverKey-hint" className="hint">
          {problem === 'auth' ? (
            <span role="alert">{messages.auth}</span>
          ) : (
            copy('仅在服务器开启身份验证时填写。', 'Only required if server authentication is enabled.')
          )}
        </div>
      </div>
      <button className="action primary" disabled={busy} type="submit">
        {busy ? (
          <>
            <LoaderCircle className="spinning" size={18} />
            {copy('正在连接…', 'Connecting…')}
          </>
        ) : (
          <>
            {editing ? copy('测试并保存', 'Test and save') : copy('测试并连接', 'Test and connect')}
            <ArrowRight size={17} />
          </>
        )}
      </button>
      {editing ? (
        <button className="danger" type="button" disabled={busy} onClick={() => setConfirm(true)}>
          {copy('移除服务器', 'Remove server')}
        </button>
      ) : (
        <a
          className="setup-docs"
          href="https://github.com/DeaglePC/TeslamateCyberUI#readme"
          target="_blank"
          rel="noreferrer"
        >
          <BookOpen size={15} />
          {copy('查看后端配置说明', 'Backend setup guide')}
        </a>
      )}
    </form>
  );
}

export default function Setup({ initial, onComplete }: ServerFormProps) {
  const copy = useCopy();
  const { language, setLanguage } = useSettingsStore();
  return (
    <main className="onboarding">
      <div className="welcome">
        <div className="welcome-brand between">
          <Brand />
          <Segment
            label="Language"
            choices={[
              ['zh', '中文'],
              ['en', 'EN'],
            ]}
            value={isChineseLanguage(language) ? 'zh' : 'en'}
            onChange={setLanguage}
          />
        </div>
        <Vehicle className="welcome-vehicle" />
        <div className="welcome-copy">
          <h1>{copy('连接服务器', 'Connect to your server')}</h1>
          <p>
            {copy('连接后即可查看车况、行程和充电记录。', 'See your vehicle, trips and charging history.')}
          </p>
        </div>
        <div className="setup-fields">
          <ServerForm initial={initial} onComplete={onComplete} />
        </div>
      </div>
    </main>
  );
}
