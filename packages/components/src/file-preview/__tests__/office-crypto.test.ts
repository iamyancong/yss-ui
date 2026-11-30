import { decryptWorkbook, encryptWorkbook } from 'ooxml-encryption';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AgileDecryptError,
  decryptAgileStreams,
  extractEncryptionInfo,
  extractOleStreams,
  parseAgileEncryptionXml,
  verifyAgileKey,
} from '../utils/agile-verifier';
import { detectFileType } from '../utils/detect';
import {
  CorruptedEncryptedFileError,
  decryptOoxmlPackage,
  InvalidPasswordError,
  isOfficeFileEncrypted,
  sniffOleEncrypted,
  UnsupportedEncryptionError,
  verifyOfficeFilePassword,
} from '../utils/office-crypto';
import { clearPasswordCache } from '../utils/password-cache';
import { loadFixture, xlsxBuffer } from './helpers';

const encryptedBytes = () => new Uint8Array(loadFixture('xlsx-encrypted.xlsx'));

describe('file-preview office crypto', { timeout: 30_000 }, () => {
  afterEach(() => {
    clearPasswordCache();
  });

  it('sniffOleEncrypted / isOfficeFileEncrypted 识别 OOXML 加密信封', () => {
    expect(sniffOleEncrypted(encryptedBytes())).toBe(true);
    expect(isOfficeFileEncrypted(encryptedBytes())).toBe(true);
    expect(isOfficeFileEncrypted(xlsxBuffer())).toBe(false);
    expect(sniffOleEncrypted(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).toBe(false);
  });

  it('verifyOfficeFilePassword：未加密为 true，正确密码 true，错误密码 false', async () => {
    expect(await verifyOfficeFilePassword(xlsxBuffer(), 'any')).toBe(true);
    expect(await verifyOfficeFilePassword(encryptedBytes(), 'yss-test')).toBe(true);
    expect(await verifyOfficeFilePassword(encryptedBytes(), 'wrong')).toBe(false);
    expect(await verifyOfficeFilePassword(encryptedBytes(), '   ')).toBe(false);
  });

  it('verifyOfficeFilePassword：二次校验同一文件与密码命中内存缓存，毫秒级即返回', async () => {
    const bytes = encryptedBytes();
    // 第一次验证：写入缓存
    expect(await verifyOfficeFilePassword(bytes, 'yss-test')).toBe(true);
    const start = performance.now();
    const res = await verifyOfficeFilePassword(bytes, 'yss-test');
    const elapsed = performance.now() - start;
    expect(res).toBe(true);
    expect(elapsed).toBeLessThan(50); // 缓存命中应在 50ms 内（通常 < 1ms）
  });

  it('parseAgileEncryptionXml 拒绝非 Agile、参数异常或超大 spinCount 的 EncryptionInfo', () => {
    const encInfo = extractEncryptionInfo(encryptedBytes());
    expect(encInfo).not.toBeNull();
    expect(parseAgileEncryptionXml(encInfo!)).not.toBeNull();

    // 伪造旧版 Standard Encryption 3.2 头
    const standard = new Uint8Array(encInfo!);
    standard[0] = 3;
    standard[1] = 0;
    standard[2] = 2;
    standard[3] = 0;
    expect(parseAgileEncryptionXml(standard)).toBeNull();

    // 伪造超大 spinCount（超过 10,000,000 安全上限）防止线程卡死
    const rawEncInfo = encInfo as Uint8Array;
    const xmlStr = new TextDecoder().decode(rawEncInfo.subarray(8));
    const hugeSpinXml = xmlStr.replace(/spinCount="\d+"/, 'spinCount="50000000"');
    const hugeSpinBody = new TextEncoder().encode(hugeSpinXml);
    const hugeSpinInfo = new Uint8Array(8 + hugeSpinBody.length);
    hugeSpinInfo.set(rawEncInfo.subarray(0, 8), 0);
    hugeSpinInfo.set(hugeSpinBody, 8);
    expect(parseAgileEncryptionXml(hugeSpinInfo)).toBeNull();
  });

  it('非安全上下文（HTTP，crypto.subtle 不可用）下自动纯 JS 验密与解密，且结果与 WebCrypto 逐字节一致', async () => {
    const raw = encryptedBytes();
    const expectedPlain = await decryptWorkbook(raw, 'yss-test');
    const encInfo = extractEncryptionInfo(raw)!;
    const agileKey = parseAgileEncryptionXml(encInfo)!;

    const originalCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {});
    try {
      expect(await verifyAgileKey(agileKey, 'yss-test')).toBe(true);
      expect(await verifyAgileKey(agileKey, 'wrong')).toBe(false);

      expect(await verifyOfficeFilePassword(raw, 'wrong')).toBe(false);
      expect(await verifyOfficeFilePassword(raw, 'yss-test')).toBe(true);

      const unlocked = new Uint8Array(await decryptOoxmlPackage(raw, 'yss-test'));
      expect(unlocked).toEqual(expectedPlain);

      await expect(decryptOoxmlPackage(raw, 'wrong')).rejects.toBeInstanceOf(InvalidPasswordError);
    } finally {
      vi.stubGlobal('crypto', originalCrypto);
    }
  });

  it('HTTP 环境下遇到旧版 Standard Encryption 抛出 UnsupportedEncryptionError，不暴露 WebCrypto 错误', async () => {
    const raw = encryptedBytes();
    const encInfo = extractEncryptionInfo(raw)!;
    // 在原始 OLE 字节中定位 EncryptionInfo 流头（04 00 04 00 40 00 00 00）并篡改为 Standard 3.2
    const header = Uint8Array.from([4, 0, 4, 0, 0x40, 0, 0, 0]);
    let offset = -1;
    for (let i = 0; i <= raw.length - header.length; i++) {
      if (header.every((b, idx) => raw[i + idx] === b)) {
        offset = i;
        break;
      }
    }
    expect(offset).toBeGreaterThan(-1);
    expect(encInfo[0]).toBe(4);
    const mutated = new Uint8Array(raw);
    mutated[offset] = 3;
    mutated[offset + 2] = 2;

    const originalCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {});
    try {
      await expect(verifyOfficeFilePassword(mutated, 'yss-test')).rejects.toBeInstanceOf(UnsupportedEncryptionError);
      await expect(decryptOoxmlPackage(mutated, 'yss-test')).rejects.toBeInstanceOf(UnsupportedEncryptionError);
    } finally {
      vi.stubGlobal('crypto', originalCrypto);
    }
  });

  it('EncryptedPackage 正文被篡改或截断时抛出 CorruptedEncryptedFileError（verify 仅校验 Verifier 仍返回 true）', async () => {
    const raw = encryptedBytes();
    const streams = extractOleStreams(raw, ['EncryptionInfo', 'EncryptedPackage']);
    expect(streams).not.toBeNull();
    const encInfo = streams!.get('EncryptionInfo')!;
    const encPkg = streams!.get('EncryptedPackage')!;
    // 在原始字节中定位 EncryptedPackage 前 16 字节并翻转其中一比特
    const needle = encPkg.subarray(8, 24);
    let offset = -1;
    for (let i = 0; i <= raw.length - needle.length; i++) {
      if (needle.every((b, idx) => raw[i + idx] === b)) {
        offset = i;
        break;
      }
    }
    expect(offset).toBeGreaterThan(-1);
    const tampered = new Uint8Array(raw);
    tampered[offset]! ^= 0x01;

    // 快速验密仅校验 Verifier，不校验正文完整性
    expect(await verifyOfficeFilePassword(tampered, 'yss-test')).toBe(true);
    await expect(decryptOoxmlPackage(tampered, 'yss-test')).rejects.toBeInstanceOf(CorruptedEncryptedFileError);

    // 直接校验 AgileDecryptError 语义：篡改 / 过短 / 截断均为 corrupted，错误密码仍为 invalidPassword
    const tamperedStreams = extractOleStreams(tampered, ['EncryptionInfo', 'EncryptedPackage'])!;
    await expect(
      decryptAgileStreams(tamperedStreams.get('EncryptionInfo')!, tamperedStreams.get('EncryptedPackage')!, 'yss-test')
    ).rejects.toMatchObject({ name: 'AgileDecryptError', code: 'corrupted' });

    await expect(decryptAgileStreams(encInfo, encPkg.subarray(0, 4), 'yss-test')).rejects.toMatchObject({
      name: 'AgileDecryptError',
      code: 'corrupted',
    });

    const truncated = new Uint8Array(encPkg.subarray(0, encPkg.length - 16));
    await expect(decryptAgileStreams(encInfo, truncated, 'yss-test')).rejects.toMatchObject({
      name: 'AgileDecryptError',
      code: 'corrupted',
    });

    await expect(decryptAgileStreams(encInfo, encPkg, 'wrong')).rejects.toBeInstanceOf(AgileDecryptError);
    await expect(decryptAgileStreams(encInfo, encPkg, 'wrong')).rejects.toMatchObject({ code: 'invalidPassword' });
  });

  it('ooxml-encryption 兜底路径遇到 invalidPassword 且消息含 corrupt 时映射为 CorruptedEncryptedFileError', async () => {
    vi.resetModules();
    vi.doMock('../utils/agile-verifier', async () => {
      const actual = await vi.importActual<typeof import('../utils/agile-verifier')>('../utils/agile-verifier');
      return {
        ...actual,
        extractOleStreams: () => null,
      };
    });
    vi.doMock('ooxml-encryption', () => ({
      decryptWorkbook: async () => {
        throw Object.assign(new Error('EncryptedPackage is corrupted'), { code: 'invalidPassword' });
      },
    }));

    try {
      const mod = await import('../utils/office-crypto');
      await expect(mod.decryptOoxmlPackage(encryptedBytes(), 'yss-test')).rejects.toBeInstanceOf(
        mod.CorruptedEncryptedFileError
      );
    } finally {
      vi.doUnmock('../utils/agile-verifier');
      vi.doUnmock('ooxml-encryption');
      vi.resetModules();
    }
  });

  it('保留密码首尾空格：verifyOfficeFilePassword 与 decryptOoxmlPackage 行为一致', async () => {
    const plain = await decryptWorkbook(encryptedBytes(), 'yss-test');
    const spacedBytes = await encryptWorkbook(plain, ' yss-test ');

    expect(await verifyOfficeFilePassword(spacedBytes, ' yss-test ')).toBe(true);
    expect(await verifyOfficeFilePassword(spacedBytes, 'yss-test')).toBe(false);
    expect(await verifyOfficeFilePassword(spacedBytes, '   ')).toBe(false);
    expect(await verifyOfficeFilePassword(spacedBytes, '')).toBe(false);

    const unlocked = new Uint8Array(await decryptOoxmlPackage(spacedBytes, ' yss-test '));
    expect(unlocked).toEqual(plain);

    await expect(decryptOoxmlPackage(spacedBytes, 'yss-test')).rejects.toBeInstanceOf(InvalidPasswordError);
    await expect(decryptOoxmlPackage(spacedBytes, '   ')).rejects.toBeInstanceOf(InvalidPasswordError);
  });

  it('OLE 流名大小写不敏感：encryptioninfo / ENCRYPTEDPACKAGE 仍可识别、验密与解密', async () => {
    const encodeUtf16 = (s: string): Uint8Array => {
      const out = new Uint8Array(s.length * 2);
      for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        out[i * 2] = code & 0xff;
        out[i * 2 + 1] = code >> 8;
      }
      return out;
    };
    const replaceUtf16 = (buf: Uint8Array, from: string, to: string) => {
      const needle = encodeUtf16(from);
      const repl = encodeUtf16(to);
      for (let i = 0; i <= buf.length - needle.length; i++) {
        if (needle.every((b, idx) => buf[i + idx] === b)) {
          buf.set(repl, i);
          return true;
        }
      }
      return false;
    };

    const cased = new Uint8Array(encryptedBytes());
    expect(replaceUtf16(cased, 'EncryptionInfo', 'encryptioninfo')).toBe(true);
    expect(replaceUtf16(cased, 'EncryptedPackage', 'ENCRYPTEDPACKAGE')).toBe(true);

    const streams = extractOleStreams(cased, ['EncryptionInfo', 'EncryptedPackage']);
    expect(streams).not.toBeNull();
    expect(Array.from(streams!.keys())).toEqual(['EncryptionInfo', 'EncryptedPackage']);
    expect(sniffOleEncrypted(cased)).toBe(true);
    expect(await verifyOfficeFilePassword(cased, 'yss-test')).toBe(true);

    const unlocked = new Uint8Array(await decryptOoxmlPackage(cased, 'yss-test'));
    expect(unlocked[0]).toBe(0x50);
    expect(unlocked[1]).toBe(0x4b);
  });

  it('加密 xlsx 识别为需要密码，而不是内容不符', () => {
    const result = detectFileType('secret.xlsx', undefined, encryptedBytes());
    expect(result).toMatchObject({
      type: 'xlsx',
      mismatch: false,
      encrypted: true,
      reason: 'PASSWORD_REQUIRED',
    });
  });

  it('普通 OLE xls 不是加密文档', () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...Array(24).fill(0)]);
    const result = detectFileType('legacy.xls', undefined, ole);
    expect(result.encrypted).toBeFalsy();
    expect(result.type).toBe('xls');
  });

  it('正确密码解密后得到 zip 包，且原始加密字节未被破坏', async () => {
    const raw = encryptedBytes();
    const snapshot = new Uint8Array(raw);
    const unlocked = new Uint8Array(await decryptOoxmlPackage(raw, 'yss-test'));
    expect(raw).toEqual(snapshot);
    expect(unlocked[0]).toBe(0x50);
    expect(unlocked[1]).toBe(0x4b);
    const detected = detectFileType('secret.xlsx', undefined, unlocked);
    expect(detected.type).toBe('xlsx');
    expect(detected.mismatch).toBe(false);
    expect(detected.encrypted).toBeFalsy();
  });

  it('错误密码抛出 InvalidPasswordError', async () => {
    await expect(decryptOoxmlPackage(encryptedBytes(), 'wrong-password')).rejects.toBeInstanceOf(InvalidPasswordError);
  });

  it('Worker 静默失联超时时自动终止并回退主线程完成验密', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const terminate = vi.fn();
    const postMessage = vi.fn();
    const fakeWorker = {
      postMessage,
      terminate,
      onmessage: null,
      onerror: null,
      onmessageerror: null,
    } as unknown as Worker;

    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('Worker', vi.fn() as unknown as typeof Worker);
    vi.doMock('../utils/verifier-worker-factory', () => ({
      createOfficeVerifierWorker: () => fakeWorker,
    }));

    try {
      const verifier = await import('../utils/agile-verifier');
      const encInfo = verifier.extractEncryptionInfo(encryptedBytes());
      expect(encInfo).not.toBeNull();
      const key = verifier.parseAgileEncryptionXml(encInfo as Uint8Array);
      expect(key).not.toBeNull();

      const promise = verifier.verifyAgilePasswordWithWorker(key as NonNullable<typeof key>, 'yss-test');
      // 等待动态加载 Worker 并完成 postMessage
      await vi.advanceTimersByTimeAsync(0);
      expect(postMessage).toHaveBeenCalledTimes(1);

      // 模拟 Worker 静默失联超过验密超时阈值（15s），触发超时回退主线程
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(promise).resolves.toBe(true);
      expect(terminate).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      vi.doUnmock('../utils/verifier-worker-factory');
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('验密 15s 超时但存在在途解密任务时，仅超时验密回退主线程，不终止 Worker 打断解密', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const terminate = vi.fn();
    const postMessage = vi.fn();
    const fakeWorker = {
      postMessage,
      terminate,
      onmessage: null as ((event: MessageEvent) => void) | null,
      onerror: null,
      onmessageerror: null,
    } as unknown as Worker;

    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('Worker', vi.fn() as unknown as typeof Worker);
    vi.doMock('../utils/verifier-worker-factory', () => ({
      createOfficeVerifierWorker: () => fakeWorker,
    }));

    try {
      const verifier = await import('../utils/agile-verifier');
      const raw = encryptedBytes();
      const streams = verifier.extractOleStreams(raw, ['EncryptionInfo', 'EncryptedPackage'])!;
      const encInfo = streams.get('EncryptionInfo')!;
      const encPkg = streams.get('EncryptedPackage')!;
      const key = verifier.parseAgileEncryptionXml(encInfo)!;
      const expectedPlain = await verifier.decryptAgileStreams(
        new Uint8Array(encInfo),
        new Uint8Array(encPkg),
        'yss-test'
      );

      const decryptPromise = verifier.decryptAgileWithWorker(raw, encInfo, encPkg, 'yss-test');
      const verifyPromise = verifier.verifyAgilePasswordWithWorker(key, 'yss-test');

      await vi.advanceTimersByTimeAsync(0);
      expect(postMessage).toHaveBeenCalledTimes(2);
      const decryptReq = postMessage.mock.calls[0]![0] as { id: number; type: string };
      const verifyReq = postMessage.mock.calls[1]![0] as { id: number; type: string };
      expect(decryptReq.type).toBe('decrypt');
      expect(verifyReq.type).toBe('verify');

      // 15s 后仅 verify 超时回退主线程，Worker 不被终止，decrypt 仍在等待
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(verifyPromise).resolves.toBe(true);
      expect(terminate).not.toHaveBeenCalled();

      // 迟到的 verify Worker 响应被忽略，不引发异常
      fakeWorker.onmessage?.({ data: { id: verifyReq.id, ok: true, valid: false } } as MessageEvent);

      // decrypt 随后收到 Worker 正常响应，顺利完成
      fakeWorker.onmessage?.({ data: { id: decryptReq.id, ok: true, buffer: expectedPlain } } as MessageEvent);
      const result = await decryptPromise;
      expect(new Uint8Array(result)).toEqual(new Uint8Array(expectedPlain));
      expect(terminate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.doUnmock('../utils/verifier-worker-factory');
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
