import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Context } from '@deepseek-ai/cordis';
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry';
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway';
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const installRoot = path.join(root, '.tmp-install');
const extractDir = path.join(installRoot, 'package');

let fiber: { dispose?: () => Promise<void> | void } | undefined;
let ctx: Context;
let gateway: TypertGatewayService;
let tarball: string;

beforeAll(async () => {
  tarball = process.env.DSH_SIDE_QUESTION_TARBALL ?? packTarball();
  expect(fs.existsSync(tarball), `tarball must exist: ${tarball}`).toBe(true);
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  extractTarball(tarball);

  const pluginPath = path.join(extractDir, 'package', 'dist', 'host', 'index.js');
  expect(fs.existsSync(pluginPath), 'packed host entry must exist').toBe(true);
  const plugin = await import(pathToFileURL(pluginPath).href);

  ctx = new Context();
  new TypertRegistry(ctx);
  (ctx as unknown as { provide(name: string, value: unknown): void }).provide('remoteAccess', {
    decide: () => ({ allowed: true }),
  });
  gateway = new TypertGatewayService(ctx, {
    websocketHeartbeatIntervalMs: 2000,
    streamInboxBytes: 262144,
    websocketCompression: 'deflate',
  });
  (ctx as unknown as { provide(name: string, value: unknown): void }).provide('agentDefaultModel', {
    currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
  });
  (ctx as unknown as { provide(name: string, value: unknown): void }).provide('llm', {
    async *stream(_options: GenerateOptions): AsyncIterable<StreamChunk> {
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'text-delta', index: 0, text: 'Concise side answer.' };
      yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Concise side answer.' } };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  });

  fiber = ctx.plugin(plugin);
  await fiber;
}, 120000);

afterAll(async () => {
  try {
    await fiber?.dispose?.();
  } catch {
    // Already disposed.
  }
  fs.rmSync(installRoot, { recursive: true, force: true });
});

describe('packed dsh-side-question in a minimal dsh context', () => {
  test('the tarball carries every runtime, locale, and plugin-detail file', () => {
    for (const relative of [
      'dist/host/index.js',
      'dist/client.js',
      'cordis.patch.yml',
      'icon.svg',
      'locale/zh.json',
      'locale/en.json',
      'docs/DETAIL.zh.md',
      'docs/DETAIL.md',
      'docs/preview.zh.svg',
      'docs/preview.svg',
    ]) {
      expect(
        fs.existsSync(path.join(extractDir, 'package', relative)),
        `packed tarball missing ${relative}`,
      ).toBe(true);
    }
  });

  test('activates dshSideQuestion RPC endpoints and streams through TypertGatewayService', async () => {
    expect((fiber as { state?: number } | undefined)?.state).toBe(2);
    expect((ctx as unknown as { get(name: string): unknown }).get('dshSideQuestion')).toBeTruthy();
    const claims = (endpoint: string) =>
      (gateway as unknown as { claimsEndpoint(endpoint: string): boolean }).claimsEndpoint(endpoint);
    for (const endpoint of ['call', 'start', 'poll', 'cancel']) {
      expect(claims(`dshSideQuestion/${endpoint}`), `dshSideQuestion/${endpoint} must be claimed`).toBe(true);
    }

    const abort = new AbortController();
    const ownerPeer = {
      id: 'peer-owner',
      principal: { kind: 'owner' },
      interactions: 'answer',
      signal: abort.signal,
    };
    const startRes = await (gateway as unknown as {
      invoke(request: { namespace: string; method: string; args: unknown; peer: unknown }): Promise<{ requestId: string; model: string }>;
    }).invoke({
      namespace: 'dshSideQuestion',
      method: 'call',
      args: { endpoint: 'start', payload: { sessionId: 's-ctx', question: 'What is this?', quote: 'React' } },
      peer: ownerPeer,
    });

    const requestId = startRes?.requestId ?? '';
    expect(requestId).toBeTruthy();

    let answer = '';
    let offset = 0;
    let done = false;
    for (let i = 0; i < 10 && !done; i++) {
      const pollRes = await (gateway as unknown as {
        invoke(request: { namespace: string; method: string; args: unknown; peer: unknown }): Promise<{ delta: string; offset: number; done: boolean }>;
      }).invoke({
        namespace: 'dshSideQuestion',
        method: 'call',
        args: { endpoint: 'poll', payload: { requestId, offset } },
        peer: ownerPeer,
      });
      answer += pollRes?.delta ?? '';
      offset = pollRes?.offset ?? offset;
      done = Boolean(pollRes?.done);
    }

    expect(done).toBe(true);
    expect(answer).toBe('Concise side answer.');
  });
});

function packTarball(): string {
  const destination = path.join(installRoot, 'pack');
  fs.rmSync(destination, { recursive: true, force: true });
  fs.mkdirSync(destination, { recursive: true });
  const result = spawnSync(`npm pack --json --pack-destination "${destination.replaceAll('\\', '/')}"`, {
    cwd: root,
    shell: true,
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`npm pack failed:\n${result.stderr || result.stdout || ''}`);
  const start = result.stdout.indexOf('[');
  const end = result.stdout.lastIndexOf(']');
  const parsed = JSON.parse(result.stdout.slice(start, end + 1)) as Array<{ filename: string }>;
  const filename = parsed[0]?.filename;
  if (!filename) throw new Error(`npm pack returned no filename:\n${result.stdout}`);
  return path.isAbsolute(filename) ? filename : path.join(destination, filename);
}

function extractTarball(archive: string): void {
  const result = spawnSync('tar', ['-xzf', archive, '-C', extractDir], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`tar extract failed:\n${result.stderr || result.stdout || ''}`);
}
