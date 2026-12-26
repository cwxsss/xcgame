import childProcess from 'child_process';
import { writeFile } from 'fs/promises';
import { join } from 'path';

export async function writeSshFixture(directory: string, source: string) {
  const file = join(directory, 'ssh');
  process.env.AI_CODEX_SSH_BIN = file;
  if (process.platform !== 'win32') {
    await writeFile(file, `#!${process.execPath}\n${source}`, { mode: 0o700 });
    return;
  }

  // Windows execFile cannot run a shebang. Launch just this fixture through
  // Node, preserving the real child, argument boundaries, stdio and abort signal.
  await writeFile(`${file}.js`, source);
  if (jest.isMockFunction(childProcess.execFile)) return;
  const native = childProcess.execFile;
  jest.spyOn(childProcess, 'execFile').mockImplementation(
    new Proxy(native, {
      apply(target, receiver, args) {
        if (args[0] === file) {
          args[0] = process.execPath;
          args[1] = [`${file}.js`, ...args[1]];
        }
        return Reflect.apply(target, receiver, args);
      },
    }),
  );
}
